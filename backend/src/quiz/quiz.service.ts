import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHmac, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  QUIZ_CATEGORIES,
  RANKED_BANK,
  rankedQuestion,
  type QuizDifficulty,
  type QuizLocale,
  type RankedQuestion,
} from './quiz.bank';
import { RANKED_ID_PREFIX, RANKING_WINDOW_DAYS } from './quiz.constants';

export const QUESTION_COUNT = 20;
/** Une partie commencée reste ouverte deux heures. */
export const RUN_LIFETIME_MS = 2 * 60 * 60 * 1000;
/** Lire une question et quatre réponses prend plus de temps que cela : en dessous, c'est un script. */
export const MIN_ANSWER_MS = 2_000;
/** Parties classées par compte sur 24 heures : on ne récolte pas la banque en la rejouant en boucle. */
export const RUNS_PER_DAY = 10;
const RANKING_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface QuestionView {
  id: string;
  category: string;
  prompt: string;
  options: string[];
}

export interface ReviewedAnswer extends QuestionView {
  /** L'animal en jeu suffit souvent à deviner la réponse : il n'est donné qu'avec la correction. */
  taxon: string;
  selected: number;
  answer: number;
  correct: boolean;
  explanation: string;
}

export interface RunState {
  id: string;
  difficulty: string;
  total: number;
  score: number;
  completed: boolean;
  expiresAt: string;
  minAnswerMs: number;
  answers: ReviewedAnswer[];
  question: QuestionView | null;
}

type StoredRun = Prisma.QuizRunGetPayload<{ include: { answers: true } }>;

function shuffled<T>(values: readonly T[]): T[] {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function rejected(status: HttpStatus, code: string, message: string) {
  return new HttpException({ statusCode: status, code, message }, status);
}

/**
 * Parties classées. Tout ce qui décide du score reste ici : le choix des questions, l'ordre des
 * réponses, la correction et le temps minimal de lecture. Le client ne reçoit qu'une question à la
 * fois, et la bonne réponse seulement après avoir enregistré la sienne.
 */
@Injectable()
export class QuizService {
  constructor(private readonly prisma: PrismaService) {}

  /** Horloge remplaçable dans les tests. */
  now: () => number = Date.now;

  async createRun(
    userId: string,
    difficulty: QuizDifficulty,
    locale: QuizLocale,
  ): Promise<RunState> {
    const createdAt = new Date(this.now());
    const run = await this.prisma.$transaction(async (tx) => {
      // Une création à la fois par compte : la limite quotidienne ne se contourne pas en rafale.
      const account = await tx.$queryRaw<unknown[]>(
        Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`,
      );
      // Compte supprimé depuis un autre appareil entre la vérification du jeton et ici.
      if (!account.length) throw new UnauthorizedException();
      const today = await tx.quizRun.count({
        where: {
          userId,
          createdAt: { gt: new Date(createdAt.getTime() - DAY_MS) },
        },
      });
      if (today >= RUNS_PER_DAY)
        throw rejected(
          HttpStatus.TOO_MANY_REQUESTS,
          'QUIZ_DAILY_LIMIT',
          'Daily limit of ranked games reached.',
        );
      // Commencer une nouvelle partie abandonne la précédente.
      await tx.quizRun.updateMany({
        where: { userId, completedAt: null, expiresAt: { gt: createdAt } },
        data: { expiresAt: createdAt },
      });
      const recent = await tx.quizRun.findMany({
        where: { userId, difficulty },
        orderBy: { createdAt: 'desc' },
        take: 2,
        select: { questionIds: true },
      });
      return tx.quizRun.create({
        data: {
          userId,
          category: 'all',
          difficulty,
          questionIds: this.selectQuestions(
            difficulty,
            new Set(recent.flatMap(({ questionIds }) => questionIds)),
          ),
          createdAt,
          expiresAt: new Date(createdAt.getTime() + RUN_LIFETIME_MS),
        },
        include: { answers: true },
      });
    });
    return this.state(run, locale);
  }

  /**
   * Partie ouverte, ou à défaut la dernière terminée depuis moins de deux heures : son résultat se
   * retrouve après un rechargement, ou quand la dernière réponse est partie sans confirmation.
   */
  async currentRun(
    userId: string,
    locale: QuizLocale,
  ): Promise<{ run: RunState | null; finished: RunState | null }> {
    const now = this.now();
    const latest = async (where: Prisma.QuizRunWhereInput) => {
      const run = await this.prisma.quizRun.findFirst({
        where: { userId, ...where },
        orderBy: { createdAt: 'desc' },
        include: { answers: { orderBy: { position: 'asc' } } },
      });
      // Une partie dont une question a quitté la banque ne se relit pas.
      return run?.questionIds.every((id) => rankedQuestion(id))
        ? this.state(run, locale)
        : null;
    };
    const run = await latest({
      completedAt: null,
      expiresAt: { gt: new Date(now) },
    });
    const finished = run
      ? null
      : await latest({ completedAt: { gt: new Date(now - RUN_LIFETIME_MS) } });
    return { run, finished };
  }

  async submitAnswer(
    userId: string,
    runId: string,
    input: { questionId: string; selected: number; locale: QuizLocale },
  ) {
    const { questionId, selected, locale } = input;
    return this.prisma.$transaction(async (tx) => {
      // Une réponse à la fois par partie : deux envois simultanés ne comptent qu'une fois.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "QuizRun" WHERE "id" = ${runId} AND "userId" = ${userId} FOR UPDATE`,
      );
      const run = await tx.quizRun.findFirst({
        where: { id: runId, userId },
        include: { answers: { orderBy: { position: 'asc' } } },
      });
      if (!run) throw new NotFoundException('Quiz run not found.');
      const question = rankedQuestion(questionId);
      if (!question || !run.questionIds.includes(questionId))
        throw new ConflictException('Question outside of this run.');

      const canonical = this.optionOrder(runId, questionId)[selected];
      const prior = run.answers.find((row) => row.questionId === questionId);
      if (prior) {
        if (prior.selected !== canonical)
          throw new ConflictException('This answer is already recorded.');
        return this.outcome(run, questionId, locale);
      }
      const now = this.now();
      if (run.completedAt)
        throw new ConflictException('This run is completed.');
      if (run.expiresAt.getTime() <= now)
        throw rejected(
          HttpStatus.CONFLICT,
          'QUIZ_RUN_EXPIRED',
          'This run has expired.',
        );
      const position = run.answers.length;
      if (run.questionIds[position] !== questionId)
        throw new ConflictException('Answers must follow the run order.');
      const since = run.answers.at(-1)?.createdAt ?? run.createdAt;
      if (now - since.getTime() < MIN_ANSWER_MS)
        throw rejected(
          HttpStatus.TOO_MANY_REQUESTS,
          'QUIZ_TOO_FAST',
          'Answer submitted too quickly.',
        );

      const correct = canonical === 0;
      await tx.quizRunAnswer.create({
        data: {
          runId,
          questionId,
          position,
          selected: canonical,
          correct,
          createdAt: new Date(now),
        },
      });
      const updated = await tx.quizRun.update({
        where: { id: runId },
        data: {
          score: run.score + (correct ? 1 : 0),
          ...(position + 1 === QUESTION_COUNT
            ? { completedAt: new Date(now) }
            : {}),
        },
        include: { answers: { orderBy: { position: 'asc' } } },
      });
      return this.outcome(updated, questionId, locale);
    });
  }

  async leaderboard(difficulty: QuizDifficulty) {
    const rows = await this.prisma.$queryRaw<
      {
        rank: bigint;
        userId: string;
        score: number;
        totalPlayers: bigint;
      }[]
    >(Prisma.sql`
      ${this.bestRuns(difficulty)}
      SELECT "rank", "userId", "score", COUNT(*) OVER () AS "totalPlayers"
      FROM ranking ORDER BY "rank" ASC, "completedAt" ASC, "id" ASC
      LIMIT ${RANKING_SIZE}
    `);
    return {
      entries: rows.map((row) => ({
        rank: Number(row.rank),
        code: this.playerCode(row.userId),
        // Lu par les versions de l'app antérieures à `code`.
        alias: `Naturalist ${this.playerCode(row.userId)}`,
        score: row.score,
        total: QUESTION_COUNT,
      })),
      totalPlayers: rows.length ? Number(rows[0].totalPlayers) : 0,
    };
  }

  async myRank(userId: string, difficulty: QuizDifficulty) {
    const [row] = await this.prisma.$queryRaw<
      { rank: bigint; score: number }[]
    >(Prisma.sql`
      ${this.bestRuns(difficulty)}
      SELECT "rank", "score" FROM ranking WHERE "userId" = ${userId}
    `);
    return {
      code: this.playerCode(userId),
      best: row
        ? { rank: Number(row.rank), score: row.score, total: QUESTION_COUNT }
        : null,
    };
  }

  /** Meilleure partie de chaque joueur à ce niveau, sur la fenêtre du classement, avec son rang. */
  private bestRuns(difficulty: QuizDifficulty): Prisma.Sql {
    const since = new Date(this.now() - RANKING_WINDOW_DAYS * DAY_MS);
    return Prisma.sql`
      WITH best AS (
        SELECT DISTINCT ON (r."userId") r."id", r."userId", r."score", r."completedAt"
        FROM "QuizRun" r
        WHERE r."category" = 'all'
          AND r."difficulty" = ${difficulty}
          AND r."completedAt" > ${since}
          AND r."questionIds"[1] LIKE ${`${RANKED_ID_PREFIX}%`}
        ORDER BY r."userId", r."score" DESC, r."completedAt" ASC, r."id" ASC
      ), ranking AS (
        SELECT b.*, RANK() OVER (ORDER BY b."score" DESC) AS "rank" FROM best b
      )`;
  }

  /** Les six thèmes à tour de rôle ; ce que le joueur vient de voir passe en dernier. */
  private selectQuestions(
    difficulty: QuizDifficulty,
    seen: ReadonlySet<string>,
  ): string[] {
    const themes = shuffled(QUIZ_CATEGORIES).map((category) =>
      shuffled(
        RANKED_BANK.filter(
          (q) => q.category === category && q.difficulty === difficulty,
        ),
      ).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id))),
    );
    const selected: string[] = [];
    for (let round = 0; selected.length < QUESTION_COUNT; round++) {
      const picks = themes.flatMap((theme) => theme[round] ?? []);
      if (!picks.length) throw new Error('Ranked quiz bank is too small.');
      selected.push(...picks.map(({ id }) => id));
    }
    return shuffled(selected.slice(0, QUESTION_COUNT));
  }

  /** Ordre d'affichage des quatre réponses : stable pour une partie, différent d'une partie à l'autre. */
  private optionOrder(runId: string, questionId: string): number[] {
    const digest = this.hmac(`${runId}:${questionId}`);
    const order = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) {
      const j = digest.readUInt32BE(i * 4) % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  }

  private view(
    runId: string,
    question: RankedQuestion,
    locale: QuizLocale,
  ): QuestionView {
    const text = question.text[locale];
    return {
      id: question.id,
      category: question.category,
      prompt: text.prompt,
      options: this.optionOrder(runId, question.id).map(
        (index) => text.options[index],
      ),
    };
  }

  private reviewed(
    run: StoredRun,
    row: StoredRun['answers'][number],
    locale: QuizLocale,
  ): ReviewedAnswer {
    const question = rankedQuestion(row.questionId)!;
    const order = this.optionOrder(run.id, question.id);
    return {
      ...this.view(run.id, question, locale),
      taxon: question.taxon,
      selected: order.indexOf(row.selected),
      answer: order.indexOf(0),
      correct: row.correct,
      explanation: question.text[locale].explanation,
    };
  }

  private nextQuestion(
    run: StoredRun,
    locale: QuizLocale,
  ): QuestionView | null {
    const id = run.questionIds[run.answers.length];
    return id ? this.view(run.id, rankedQuestion(id)!, locale) : null;
  }

  private state(run: StoredRun, locale: QuizLocale): RunState {
    return {
      id: run.id,
      difficulty: run.difficulty,
      total: QUESTION_COUNT,
      score: run.score,
      completed: run.completedAt !== null,
      expiresAt: run.expiresAt.toISOString(),
      minAnswerMs: MIN_ANSWER_MS,
      answers: run.answers.map((row) => this.reviewed(run, row, locale)),
      question: this.nextQuestion(run, locale),
    };
  }

  private outcome(run: StoredRun, questionId: string, locale: QuizLocale) {
    const row = run.answers.find((answer) => answer.questionId === questionId)!;
    return {
      id: run.id,
      score: run.score,
      total: run.answers.length,
      completed: run.completedAt !== null,
      answer: this.reviewed(run, row, locale),
      question: this.nextQuestion(run, locale),
    };
  }

  /** Repère public d'un joueur : stable, sans lien calculable avec son compte. Le nom affiché en est tiré côté client. */
  private playerCode(userId: string): string {
    return this.hmac(userId).toString('hex').slice(0, 10).toUpperCase();
  }

  private hmac(value: string): Buffer {
    const secret = process.env.QUIZ_ALIAS_SECRET || process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET is required by the quiz ranking.');
    return createHmac('sha256', secret).update(value).digest();
  }
}
