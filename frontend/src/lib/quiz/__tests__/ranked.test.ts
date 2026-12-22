import { PLAYER_ANIMALS, loadLeaderboard, playerName, submitRankedAnswer } from '../ranked';

const run = { id: 'partie-1', minAnswerMs: 2_000 };
const input = { questionId: 'ranked-birds-easy-01', selected: 2, locale: 'fr' as const, shownForMs: 5_000 };
const outcome = { score: 1, completed: false, answer: null, question: null };
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

describe('noms de joueur', () => {
  it('se traduisent, avec le même code dans toutes les langues', () => {
    const fr = playerName('00014F2A9B', (animal) => ({ hedgehog: 'Hérisson' })[animal as 'hedgehog'] ?? animal);
    const de = playerName('00014F2A9B', (animal) => ({ hedgehog: 'Igel' })[animal as 'hedgehog'] ?? animal);
    expect([fr, de]).toEqual(['Hérisson 4F2A', 'Igel 4F2A']);
  });

  it('restent stables : la liste des animaux ne change ni d’ordre ni de taille', () => {
    expect(PLAYER_ANIMALS.join()).toBe(
      'otter,hedgehog,owl,fox,badger,squirrel,seahorse,turtle,heron,swallow,beaver,dolphin,hare,kingfisher,ladybird,dragonfly,lizard,frog,crow,deer,salmon,bee,whale,butterfly',
    );
  });
});

describe('réponse d’une partie classée', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('part tout de suite quand la question a eu le temps d’être lue', async () => {
    global.fetch = jest.fn().mockResolvedValue(reply(200, outcome));
    await expect(submitRankedAnswer(run, input, 'jeton')).resolves.toEqual(outcome);
    const [url, init] = jest.mocked(global.fetch).mock.calls[0];
    expect(String(url)).toMatch(/\/quiz\/runs\/partie-1\/answers$/);
    expect(JSON.parse(String(init?.body))).toEqual({ questionId: input.questionId, selected: 2, locale: 'fr' });
  });

  it('attend le délai du serveur plutôt que de montrer un refus', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(reply(429, { code: 'QUIZ_TOO_FAST', message: 'x' })).mockResolvedValue(reply(200, outcome));
    const sent = submitRankedAnswer(run, { ...input, shownForMs: 500 }, 'jeton');
    await jest.advanceTimersByTimeAsync(1_400);
    expect(global.fetch).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(200);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(2_000);
    await expect(sent).resolves.toEqual(outcome);
  });

  it('laisse remonter les autres refus', async () => {
    global.fetch = jest.fn().mockResolvedValue(reply(409, { code: 'QUIZ_RUN_EXPIRED', message: 'x' }));
    await expect(submitRankedAnswer(run, input, 'jeton')).rejects.toMatchObject({ code: 'QUIZ_RUN_EXPIRED' });
  });
});

it('dit le classement indisponible quand l’API ne donne pas encore de code de joueur', async () => {
  const entry = { rank: 1, score: 19, total: 20 };
  global.fetch = jest.fn().mockResolvedValueOnce(reply(200, { entries: [{ ...entry, alias: 'Naturalist 12' }], totalPlayers: 1 }));
  await expect(loadLeaderboard('easy')).rejects.toThrow();
  global.fetch = jest.fn().mockResolvedValueOnce(reply(200, { entries: [{ ...entry, code: '00014F2A9B' }], totalPlayers: 1 }));
  await expect(loadLeaderboard('easy')).resolves.toMatchObject({ totalPlayers: 1 });
});
