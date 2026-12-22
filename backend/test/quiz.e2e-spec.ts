import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../src/prisma/prisma.service';
import { rankedQuestion } from '../src/quiz/quiz.bank';
import {
  MIN_ANSWER_MS,
  QuizService,
  QUESTION_COUNT,
  RUNS_PER_DAY,
  RUN_LIFETIME_MS,
  type QuestionView,
  type ReviewedAnswer,
  type RunState,
} from '../src/quiz/quiz.service';
import { createTestApp } from './utils/create-app';
import { bodyOf, AuthBody } from './utils/http';

jest.setTimeout(60000);

const DAY_MS = 24 * 60 * 60 * 1000;
type Outcome = {
  id: string;
  score: number;
  total: number;
  completed: boolean;
  answer: ReviewedAnswer;
  question: QuestionView | null;
};
type Board = {
  entries: { rank: number; code: string; score: number; total: number }[];
  totalPlayers: number;
};
type Me = {
  code: string;
  best: { rank: number; score: number; total: number } | null;
};

/** Parties classées sur PostgreSQL réel ; seule l'horloge du service est pilotée. */
describe('Quiz — parties classées et classement', () => {
  let app: INestApplication;
  let url: string;
  let prisma: PrismaService;
  let clock: number;
  const users: string[] = [];
  const tag = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  beforeAll(async () => {
    ({ app, url } = await createTestApp());
    prisma = app.get(PrismaService);
    app.get(QuizService).now = () => clock;
    // Base partagée entre fichiers de test : le classement de celui-ci part de zéro.
    await prisma.quizRun.deleteMany({});
  });
  beforeEach(() => {
    clock = Date.now();
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
  });

  async function player(name: string) {
    const res = await request(url)
      .post('/auth/register')
      .send({
        email: `quiz-${name}-${tag}@captivia.local`,
        password: 'QuizTest12345!',
        locale: 'fr',
        acceptTerms: true,
        ageConfirmed: true,
      })
      .expect(201);
    const { accessToken, user } = bodyOf<AuthBody>(res);
    users.push(user.id);
    return { id: user.id, auth: `Bearer ${accessToken}` };
  }
  type Player = Awaited<ReturnType<typeof player>>;
  /** Joueur partagé par les tests qui n'ont pas besoin d'un compte neuf : les inscriptions sont limitées par minute. */
  let shared: Promise<Player> | undefined;
  const anyPlayer = () => (shared ??= player('commun'));

  const start = (who: Player, difficulty = 'easy', locale = 'fr') =>
    request(url)
      .post('/quiz/runs')
      .set('Authorization', who.auth)
      .send({ difficulty, locale });
  const opened = async (who: Player, locale = 'fr') =>
    bodyOf<{ run: RunState | null; finished: RunState | null }>(
      await request(url)
        .get(`/quiz/runs/current?locale=${locale}`)
        .set('Authorization', who.auth)
        .expect(200),
    );
  const current = async (who: Player, locale = 'fr') =>
    (await opened(who, locale)).run;
  const send = (
    who: Player,
    runId: string,
    questionId: string,
    selected: number,
    locale = 'fr',
  ) =>
    request(url)
      .post(`/quiz/runs/${runId}/answers`)
      .set('Authorization', who.auth)
      .send({ questionId, selected, locale });
  /** Rang affiché de la bonne réponse, lu dans la banque du serveur (le client ne peut pas le faire). */
  const goodChoice = (question: QuestionView) =>
    question.options.indexOf(rankedQuestion(question.id)!.text.fr.options[0]);

  async function play(who: Player, difficulty: string, goodAnswers: number) {
    const run = bodyOf<RunState>(await start(who, difficulty).expect(201));
    let question = run.question;
    let last: Outcome | undefined;
    for (let i = 0; question; i++) {
      clock += MIN_ANSWER_MS;
      const good = goodChoice(question);
      last = bodyOf<Outcome>(
        await send(
          who,
          run.id,
          question.id,
          i < goodAnswers ? good : (good + 1) % 4,
        ).expect(200),
      );
      question = last.question;
    }
    return last!;
  }

  it('ne livre qu’une question à la fois, et la bonne réponse seulement après le choix', async () => {
    const who = await anyPlayer();
    const res = await start(who).expect(201);
    const run = bodyOf<RunState>(res);
    expect(run).toMatchObject({
      total: 20,
      score: 0,
      completed: false,
      answers: [],
    });
    const { id } = run.question!;
    const { taxon, text } = rankedQuestion(id)!;
    const { explanation } = text.fr;
    // Ni la correction, ni la liste des questions à venir.
    expect(Object.keys(run.question!).sort()).toEqual([
      'category',
      'id',
      'options',
      'prompt',
    ]);
    expect(res.text).not.toContain(JSON.stringify(explanation));
    expect(res.text).not.toContain(taxon);
    const stored = await prisma.quizRun.findUniqueOrThrow({
      where: { id: run.id },
    });
    expect(stored.questionIds).toHaveLength(20);
    expect(res.text).not.toContain(stored.questionIds[1]);

    clock += MIN_ANSWER_MS;
    const good = goodChoice(run.question!);
    const outcome = bodyOf<Outcome>(
      await send(who, run.id, id, good).expect(200),
    );
    expect(outcome).toMatchObject({ score: 1, total: 1, completed: false });
    expect(outcome.answer).toMatchObject({
      id,
      selected: good,
      answer: good,
      correct: true,
      taxon,
      explanation,
    });
    expect(outcome.question!.id).toBe(stored.questionIds[1]);
  });

  it('mélange les réponses différemment d’une partie à l’autre', () => {
    const service = app.get<{
      optionOrder(run: string, question: string): number[];
    }>(QuizService);
    const places = new Set<number>();
    for (let i = 0; i < 40; i++)
      places.add(service.optionOrder(`partie-${i}`, 'ranked-x').indexOf(0));
    expect(places).toEqual(new Set([0, 1, 2, 3]));
  });

  it('refuse une cadence de script, le désordre et le changement d’avis ; un nouvel envoi identique ne compte pas deux fois', async () => {
    const who = await anyPlayer();
    const run = bodyOf<RunState>(await start(who).expect(201));
    const first = run.question!;
    const fast = await send(who, run.id, first.id, 0).expect(429);
    expect(fast.body).toMatchObject({ code: 'QUIZ_TOO_FAST' });

    clock += MIN_ANSWER_MS;
    const { questionIds } = await prisma.quizRun.findUniqueOrThrow({
      where: { id: run.id },
    });
    await send(who, run.id, questionIds[3], 0).expect(409);
    await send(who, run.id, 'ranked-inconnue', 0).expect(409);

    const good = goodChoice(first);
    const twice = await Promise.all([
      send(who, run.id, first.id, good),
      send(who, run.id, first.id, good),
    ]);
    expect(twice.map(({ status }) => status)).toEqual([200, 200]);
    expect(twice.map((res) => bodyOf<Outcome>(res).score)).toEqual([1, 1]);
    await send(who, run.id, first.id, (good + 1) % 4).expect(409);

    const next = bodyOf<Outcome>(twice[0]).question!;
    const again = await send(who, run.id, next.id, 0).expect(429);
    expect(again.body).toMatchObject({ code: 'QUIZ_TOO_FAST' });
  });

  it('rend la partie en cours, corrigée, dans la langue demandée', async () => {
    const who = await player('reprise');
    expect(await current(who)).toBeNull();
    const run = bodyOf<RunState>(await start(who, 'medium').expect(201));
    clock += MIN_ANSWER_MS;
    const { id } = run.question!;
    const sent = bodyOf<Outcome>(await send(who, run.id, id, 2).expect(200));

    const resumed = (await current(who, 'de'))!;
    expect(resumed).toMatchObject({ id: run.id, difficulty: 'medium' });
    expect(resumed.score).toBe(sent.score);
    expect(resumed.answers[0]).toMatchObject({ id, selected: 2 });
    expect(resumed.answers[0].prompt).toBe(rankedQuestion(id)!.text.de.prompt);
    expect(resumed.question!.id).toBe(sent.question!.id);

    // Une nouvelle partie remplace l'ancienne, qui n'accepte plus de réponse.
    const other = bodyOf<RunState>(await start(who, 'medium').expect(201));
    expect((await current(who))!.id).toBe(other.id);
    clock += MIN_ANSWER_MS;
    const closed = await send(who, run.id, sent.question!.id, 0).expect(409);
    expect(closed.body).toMatchObject({ code: 'QUIZ_RUN_EXPIRED' });

    clock += RUN_LIFETIME_MS;
    expect(await current(who)).toBeNull();
  });

  it('rend pendant deux heures la partie terminée, tant qu’aucune autre n’est ouverte', async () => {
    const who = await anyPlayer();
    const last = await play(who, 'easy', 7);
    const { run, finished } = await opened(who, 'es');
    expect(run).toBeNull();
    expect(finished).toMatchObject({
      id: last.id,
      score: 7,
      completed: true,
      question: null,
    });
    expect(finished!.answers).toHaveLength(QUESTION_COUNT);
    const service = app.get(QuizService);
    expect(await service.currentRun(randomUUID(), 'fr')).toEqual({
      run: null,
      finished: null,
    });

    const next = bodyOf<RunState>(await start(who).expect(201));
    expect(await opened(who)).toMatchObject({
      run: { id: next.id },
      finished: null,
    });
    clock += RUN_LIFETIME_MS;
    expect(await opened(who)).toEqual({ run: null, finished: null });
  });

  it('n’ouvre une partie qu’à son joueur, et aux comptes seulement', async () => {
    const owner = await player('proprietaire');
    const stranger = await player('autre');
    const run = bodyOf<RunState>(await start(owner).expect(201));
    clock += MIN_ANSWER_MS;
    // Même réponse que pour une partie inconnue.
    await send(stranger, run.id, run.question!.id, 0).expect(404);
    await send(owner, randomUUID(), run.question!.id, 0).expect(404);
    expect((await current(owner))!.answers).toEqual([]);
    await request(url)
      .post('/quiz/runs')
      .send({ difficulty: 'easy', locale: 'fr' })
      .expect(401);
    const guest = bodyOf<AuthBody>(
      await request(url).post('/auth/guest').send({ locale: 'fr' }).expect(201),
    );
    users.push(guest.user.id);
    const refused = await start({
      id: guest.user.id,
      auth: `Bearer ${guest.accessToken}`,
    }).expect(403);
    expect(refused.body).toMatchObject({
      code: 'GUEST_ACCOUNT',
      action: 'quiz_ranking',
    });
  });

  it('se joue sur deux appareils : une question ne reçoit qu’une réponse', async () => {
    const who = await anyPlayer();
    const run = bodyOf<RunState>(await start(who).expect(201));
    const first = run.question!;
    clock += MIN_ANSWER_MS;
    const statuses = await Promise.all(
      [0, 1, 2, 3].map((choice) =>
        send(who, run.id, first.id, choice).then(({ status }) => status),
      ),
    );
    expect(statuses.sort()).toEqual([200, 409, 409, 409]);
    const resumed = (await current(who))!;
    expect(resumed.answers).toHaveLength(1);
    expect(resumed.score).toBe(resumed.answers[0].correct ? 1 : 0);
  });

  it('un compte supprimé en cours de partie ne laisse ni partie ni erreur interne', async () => {
    const who = await player('supprime');
    const run = bodyOf<RunState>(await start(who).expect(201));
    clock += MIN_ANSWER_MS;
    const service = app.get(QuizService);
    await prisma.user.delete({ where: { id: who.id } });
    expect(await prisma.quizRun.count({ where: { id: run.id } })).toBe(0);
    // Jeton encore valable, puis suppression survenue juste après sa vérification.
    await send(who, run.id, run.question!.id, 0).expect(401);
    await start(who).expect(401);
    await expect(
      service.submitAnswer(who.id, run.id, {
        questionId: run.question!.id,
        selected: 0,
        locale: 'fr',
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.createRun(who.id, 'easy', 'fr')).rejects.toMatchObject(
      { status: 401 },
    );
  });

  it('sans langue indiquée, répond en français ; une langue inconnue reste refusée', async () => {
    const who = await anyPlayer();
    const post = (path: string, body: object) =>
      request(url).post(path).set('Authorization', who.auth).send(body);
    const run = bodyOf<RunState>(
      await post('/quiz/runs', { difficulty: 'easy' }).expect(201),
    );
    const { id, prompt } = run.question!;
    expect(prompt).toBe(rankedQuestion(id)!.text.fr.prompt);
    clock += MIN_ANSWER_MS;
    const outcome = bodyOf<Outcome>(
      await post(`/quiz/runs/${run.id}/answers`, {
        questionId: id,
        selected: 0,
      }).expect(200),
    );
    expect(outcome.answer.prompt).toBe(prompt);
    await request(url)
      .get('/quiz/runs/current')
      .set('Authorization', who.auth)
      .expect(200);
    for (const locale of ['xx', null, ''])
      await post('/quiz/runs', { difficulty: 'easy', locale }).expect(400);
  });

  it('limite le nombre de parties classées par jour, même lancées ensemble', async () => {
    const who = await player('limite');
    const statuses = await Promise.all(
      Array.from({ length: RUNS_PER_DAY + 3 }, () =>
        start(who).then(({ status }) => status),
      ),
    );
    expect(statuses.filter((status) => status === 201)).toHaveLength(
      RUNS_PER_DAY,
    );
    const refused = await start(who).expect(429);
    expect(refused.body).toMatchObject({ code: 'QUIZ_DAILY_LIMIT' });
    clock += DAY_MS + 1000;
    await start(who).expect(201);
  });

  it('classe le meilleur score de chacun, sans identifiant ni e-mail, et situe le joueur', async () => {
    const [anna, bruno, chloe] = await Promise.all(
      ['anna', 'bruno', 'chloe'].map(player),
    );
    await play(anna, 'hard', 9);
    expect(await play(anna, 'hard', 14)).toMatchObject({
      score: 14,
      completed: true,
      question: null,
    });
    await play(bruno, 'hard', 14);
    await play(chloe, 'hard', 3);
    // Partie d'avant la banque réservée : le client en connaissait les réponses, elle ne compte plus.
    await prisma.quizRun.create({
      data: {
        userId: chloe.id,
        category: 'all',
        difficulty: 'hard',
        questionIds: Array.from({ length: 20 }, (_, i) => `birds-${i}`),
        score: 20,
        createdAt: new Date(clock),
        expiresAt: new Date(clock),
        completedAt: new Date(clock),
      },
    });

    const res = await request(url)
      .get('/quiz/leaderboard?difficulty=hard')
      .expect(200);
    const board = bodyOf<Board>(res);
    expect(board.totalPlayers).toBe(3);
    expect(board.entries.map(({ rank, score }) => [rank, score])).toEqual([
      [1, 14],
      [1, 14],
      [3, 3],
    ]);
    for (const { id } of [anna, bruno, chloe])
      expect(res.text).not.toContain(id);
    expect(res.text).not.toContain('@');

    const me = bodyOf<Me>(
      await request(url)
        .get('/quiz/leaderboard/me?difficulty=hard')
        .set('Authorization', chloe.auth)
        .expect(200),
    );
    expect(me).toEqual({
      code: board.entries[2].code,
      best: { rank: 3, score: 3, total: 20 },
    });
    // Ancien classement par thème : vide plutôt qu'en erreur pour une app non mise à jour.
    expect(
      bodyOf<Board>(
        await request(url)
          .get('/quiz/leaderboard?difficulty=hard&category=birds')
          .expect(200),
      ).entries,
    ).toEqual([]);

    // Douze mois plus tard, le score sort du classement.
    clock += 366 * DAY_MS;
    expect(
      bodyOf<Board>(
        await request(url).get('/quiz/leaderboard?difficulty=hard').expect(200),
      ).entries,
    ).toEqual([]);
  });

  it('figure dans l’export des données du compte', async () => {
    const who = await player('export');
    const { id } = await play(who, 'easy', 20);
    const exported = bodyOf<{
      quizRuns: { id: string; score: number; answers: unknown[] }[];
      habitatProjects: unknown[];
    }>(
      await request(url)
        .get('/users/me/export')
        .set('Authorization', who.auth)
        .expect(200),
    );
    expect(exported.quizRuns).toHaveLength(1);
    expect(exported.quizRuns[0]).toMatchObject({ id, score: 20 });
    expect(exported.quizRuns[0].answers).toHaveLength(20);
    expect(exported.habitatProjects).toEqual([]);
  });
});
