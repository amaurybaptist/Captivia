import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page, Route } from '@playwright/test';

/**
 * API backend simulée pour les tests « smoke » : aucune requête ne quitte la machine.
 * Le bundle navigateur est construit avec NEXT_PUBLIC_API_URL = API_ORIGIN ; chaque appel
 * est intercepté par `page.route` et servi depuis e2e/fixtures/*.json (ou un état en mémoire).
 * Toute requête non prévue répond 404 ET est consignée dans `unmocked` : le fixture de test
 * échoue alors, ce qui évite qu'un appel oublié passe inaperçu.
 */
export const API_ORIGIN = 'http://127.0.0.1:4010';

/** Mot de passe accepté par la connexion et la suppression de compte simulées. */
export const VALID_PASSWORD = 'Password123!';

/** Mode invité simulé : jetons émis par POST /auth/guest et POST /auth/upgrade. */
export const GUEST_TOKEN = 'e2e-guest-token';
export const UPGRADED_TOKEN = 'e2e-upgrade-token';
/** Adresse déjà associée à un compte : POST /auth/upgrade répond 409. */
export const TAKEN_EMAIL = 'pris@captivia.test';

export const GUEST_USER = {
  id: 'guest-e2e-1',
  email: null,
  isGuest: true,
  locale: 'fr',
  isPremium: false,
  emailVerified: false,
};

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');

/** Origine des photos d'espèces des fixtures (species-media.json), servies par `page.route`. */
export const PHOTO_ORIGIN = 'https://inaturalist-open-data.s3.amazonaws.com';
/** Image servie pour toute photo d'espèce simulée (fichier du dépôt, aucune requête externe). */
const SAMPLE_PHOTO = path.join(__dirname, '..', '..', 'public', 'images', 'animals', 'bearded-dragon-480.webp');

export function fixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(path.join(FIXTURES_DIR, `${name}.json`), 'utf8')) as T;
}

export interface MockAnimal {
  id: string;
  name: string;
  speciesId: number;
  [key: string]: unknown;
}

export interface RecordedCall {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
}

/** Soin de l'agenda agrégé (GET /users/me/agenda), cf. src/lib/agenda.ts. */
export interface MockAgendaItem {
  id: string;
  date: string;
  day: string;
  allDay: boolean;
  type: 'routine' | 'medication' | 'vaccination' | 'vet_appointment' | 'reminder';
  kind?: string | null;
  animalId: string | null;
  animalName: string | null;
  title: string;
  detail: string | null;
  status: 'pending' | 'done' | 'skipped' | 'cancelled';
  late?: boolean;
  sourceId: string;
}

/** Repères de santé d'un animal (GET /users/me/agenda/overview). */
export interface MockOverviewAnimal {
  id: string;
  name: string;
  measurements: { id: string; weightKg: number | null; measuredAt: string }[];
  medications: Record<string, unknown>[];
  vaccinations: { id: string; name: string; date: string; nextDueDate: string | null }[];
  nextAppointment: Record<string, unknown> | null;
}

/** Fuseau du compte simulé : celui du navigateur des tests, pour que la page ne propose pas d'en changer. */
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Jour `YYYY-MM-DD` du compte, décalé de `offset` jours. */
export function mockDay(offset = 0): string {
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(day);
}

/** Soin de l'agenda à `time` heures, `offset` jours après aujourd'hui ; identifiant comme ceux de l'API. */
export function mockCare(offset: number, time: string, over: Partial<MockAgendaItem> & { title: string }): MockAgendaItem {
  const day = mockDay(offset);
  const date = new Date(`${day}T${time}:00`).toISOString();
  const type = over.type ?? 'routine';
  const sourceId = over.sourceId ?? over.title;
  return {
    id: `${type}:${sourceId}:${date}`, date, day, allDay: false, type, animalId: 'animal-e2e-1', animalName: 'Kaa',
    detail: null, status: 'pending', sourceId, ...over,
  };
}

/** Projet d'habitat enregistré (GET /users/me/habitats), cf. src/lib/habitat/studio/projects.ts. */
export interface MockHabitatProject {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
  snapshot: unknown;
}

/** Publication de la communauté telle que la renvoie l'API (src/lib/community.ts, `CommunityPost`). */
export interface MockCommunityPost {
  id: string;
  type: 'PHOTO' | 'QUESTION';
  body: string;
  speciesCategory: string | null;
  status: string;
  createdAt: string;
  editedAt?: string | null;
  author: { handle: string | null; avatarUrl: string | null };
  animal: { name: string; species: string; scientificName: string } | null;
  topic?: { speciesId: number; species: string; scientificName: string } | null;
  savedByMe?: boolean;
  mentions?: string[];
  media: { id: string; url: string; width: number; height: number; alt?: string | null }[];
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  isMine: boolean;
  helpfulCommentId: string | null;
}

export interface MockCommunityComment {
  id: string;
  postId: string;
  parentId: string | null;
  body: string;
  status: string;
  createdAt: string;
  editedAt?: string | null;
  author: { handle: string | null; avatarUrl: string | null };
  isMine: boolean;
  isHelpful: boolean;
  replies?: MockCommunityComment[];
}

export interface MockTopic {
  speciesId: number;
  species: string;
  scientificName: string;
  category: string;
}

/** Conversation privée simulée ; messages du plus récent au plus ancien, comme l'API. */
export interface MockConversation {
  handle: string;
  state: 'open' | 'sent' | 'received';
  unread: number;
  items: { id: string; body: string; sentByMe: boolean; createdAt: string }[];
}

/**
 * Communauté simulée (routes `/community/*`). `enabled: false` (défaut) reproduit un serveur avec
 * `COMMUNITY_ENABLED=false` : toutes les routes répondent 404, comme le vrai garde.
 */
export interface MockCommunity {
  enabled: boolean;
  /** Profil de la session (`GET /community/profile`). */
  me: {
    profile: {
      handle: string;
      avatarUrl: string | null;
      rulesVersion: string;
      rulesAcceptedAt: string;
      suspendedUntil: string | null;
      createdAt: string;
      notifyReplies: boolean;
      notifyReactions: boolean;
      notifyPush: boolean;
    } | null;
    currentRulesVersion: string;
    canPublish: boolean;
    reasons: string[];
    ageConfirmationRequired: boolean;
    /** Fin de la suspension portée par le compte, même sans profil. */
    suspendedUntil?: string | null;
  };
  /** Autres membres : ceux que je suis, ceux qui me suivent. */
  members: { handle: string; bio: string | null }[];
  following: string[];
  followers: string[];
  /** Espèces connues du catalogue simulé, et celles que je suis. */
  topics: MockTopic[];
  topicsFollowed: number[];
  conversations: MockConversation[];
  /** `GET /community/me/decisions` et `/community/me/decisions/:id`. */
  decisions: Record<string, unknown>[];
  posts: MockCommunityPost[];
  comments: Record<string, MockCommunityComment[]>;
  blocks: { handle: string; avatarUrl: string | null; blockedAt: string }[];
  /** `GET /community/me/reports` ; null = route absente (API antérieure au contrat F3) → 404. */
  reports: Record<string, unknown>[] | null;
  /** `GET /community/me/notifications` : lignes déjà regroupées, la plus récente d'abord. */
  activity: ({ id: string; read: boolean; post: { id: string } | null } & Record<string, unknown>)[];
}

/** Profil communautaire actif par défaut (compte du fixture, e-mail vérifié). */
export const COMMUNITY_HANDLE = 'kaa_et_moi';
export const COMMUNITY_RULES = '2026-10';
/** Origine (simulée) des images de la communauté : pilote local, servies par l'API. */
export const COMMUNITY_MEDIA_PREFIX = `${API_ORIGIN}/community/media/`;

export function communityPost(overrides: Partial<MockCommunityPost> & { id: string }): MockCommunityPost {
  return {
    type: 'PHOTO',
    body: '',
    speciesCategory: 'REPTILE',
    status: 'VISIBLE',
    createdAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
    author: { handle: 'gecko.lea', avatarUrl: null },
    animal: null,
    media: [],
    likeCount: 0,
    commentCount: 0,
    likedByMe: false,
    isMine: false,
    helpfulCommentId: null,
    ...overrides,
  };
}

export interface MockExpense {
  id: string;
  category: string;
  amountCents: number;
  currency: string;
  /** `YYYY-MM-DD` */
  spentAt: string;
  label: string | null;
  createdAt: string;
  animal: { id: string; name: string } | null;
}

/** GET /users/me/expenses/summary : un bloc par devise, douze mois finissant au mois demandé. */
function expensesSummary(expenses: MockExpense[], query: URLSearchParams) {
  const year = Number(query.get('year'));
  const month = Number(query.get('month'));
  const window = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 7));
  const sum = (list: MockExpense[]) => list.reduce((total, e) => total + e.amountCents, 0);
  return {
    year,
    month,
    years: [...new Set(expenses.map((e) => Number(e.spentAt.slice(0, 4))))],
    currencies: [...new Set(expenses.map((e) => e.currency))].map((currency) => {
      const own = expenses.filter((e) => e.currency === currency);
      const ofYear = own.filter((e) => e.spentAt.startsWith(`${year}-`));
      const categories = [...new Set(ofYear.map((e) => e.category))];
      return {
        currency,
        yearCents: sum(ofYear),
        count: ofYear.length,
        monthCents: sum(own.filter((e) => e.spentAt.startsWith(window[11]))),
        twelveMonthsCents: sum(own.filter((e) => window.includes(e.spentAt.slice(0, 7)))),
        byCategory: categories.map((category) => {
          const list = ofYear.filter((e) => e.category === category);
          return { category, cents: sum(list), count: list.length };
        }),
        months: window.map((key) => ({ month: key, cents: sum(own.filter((e) => e.spentAt.startsWith(key))) })),
      };
    }),
  };
}

export interface MockApi {
  /** Profil du compte connecté (fixture `user` ; modifiable avant la navigation). */
  user: Record<string, unknown>;
  /** Calendrier des soins ; un soin ajouté y apparaît, comme après un vrai enregistrement. */
  /** Projets d'habitat du compte (Premium). */
  habitats: MockHabitatProject[];
  /** Classement du quiz ; null = service indisponible (503). */
  quizLeaderboard: { entries: { rank: number; code: string; score: number; total: number }[]; totalPlayers: number } | null;
  /** Animaux de l'utilisateur (modifiable avant la navigation). */
  animals: MockAnimal[];
  /** Soins renvoyés par l'agenda (vide par défaut ; modifiable avant la navigation). */
  agenda: MockAgendaItem[];
  /** Soins des jours passés restés à faire. */
  missed: MockAgendaItem[];
  /** Repères de santé ; sans entrée, un animal a une pesée du jour et rien d'autre. */
  overview: MockOverviewAnimal[];
  /** Préférences de rappel du compte. */
  preferences: Record<string, unknown>;
  /** Rien n'arrive nulle part : les écrans des soins le signalent. */
  unreachable: boolean;
  /** Sous-collections d'un animal (`measurements`, `vaccinations`…), vides par défaut. */
  collections: Record<string, unknown[]>;
  /** Relevés d'habitat et dépenses, du plus récent au plus ancien ; les ajouts s'y inscrivent. */
  readings: Array<Record<string, unknown>>;
  expenses: MockExpense[];
  /** Toutes les requêtes reçues, dans l'ordre. */
  calls: RecordedCall[];
  /** Requêtes sans route simulée (doit rester vide). */
  unmocked: string[];
  /** Requêtes reçues pour `METHOD /chemin` (le chemin exclut la query string). */
  callsTo: (method: string, pathname: string) => RecordedCall[];
  /** Liens de garde du compte, et ce que voit la personne qui garde (null : lien inconnu). */
  careShares: Array<Record<string, unknown>>;
  sharedView: Record<string, unknown> | null;
  /** Profil de l'invité converti par POST /auth/upgrade (null avant). */
  upgradedUser: Record<string, unknown> | null;
  /** Communauté (désactivée par défaut, comme en production). */
  community: MockCommunity;
  /** Appareils connectés (GET /auth/sessions) ; en déconnecter un le retire. */
  devices: MockDevice[];
  /** Le compte n'a plus de place : POST /auth/claim-guest répond 403 `ANIMAL_LIMIT`. */
  accountFull: boolean;
}

/** Appareil connecté au compte, cf. `DeviceSession` (src/lib/api.ts). */
export interface MockDevice {
  id: string;
  device: { os: string | null; browser: string | null; app: boolean };
  lastActiveAt: string;
  current: boolean;
}

/** Jeton de confirmation accepté par POST /auth/confirm-email-change. */
export const EMAIL_CHANGE_TOKEN = 'e2e-changement-adresse';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
};

function json(route: Route, status: number, body: unknown, extra: Record<string, string> = {}) {
  return route.fulfill({
    status,
    headers: { ...CORS_HEADERS, 'content-type': 'application/json', ...extra },
    body: JSON.stringify(body),
  });
}

/** Sous-ressources d'un animal que l'écran de détail charge : toutes vides dans ces tests. */
const EMPTY_ANIMAL_COLLECTIONS =
  /^\/users\/me\/animals\/[^/]+\/(routines|routine-templates|offspring|medications|vet-appointments|health-records|measurements|vaccinations|breeding|history)$/;

export async function installMockApi(page: Page): Promise<MockApi> {
  const user = fixture<Record<string, unknown>>('user');
  const api: MockApi = {
    user,
    habitats: [],
    quizLeaderboard: { entries: [{ rank: 1, code: '00FA3B12CD', score: 17, total: 20 }], totalPlayers: 1 },
    animals: [],
    agenda: [],
    missed: [],
    overview: [],
    preferences: {
      types: {}, typeSchedules: {}, snooze: 10, deliveryChannel: 'push', emailFallback: true, quietHours: null, medicationsAnytime: true,
      timeZone: TIME_ZONE,
    },
    unreachable: false,
    collections: {},
    readings: [],
    expenses: [],
    calls: [],
    unmocked: [],
    upgradedUser: null,
    careShares: [],
    sharedView: null,
    community: {
      enabled: false,
      me: {
        profile: {
          handle: COMMUNITY_HANDLE,
          avatarUrl: null,
          rulesVersion: COMMUNITY_RULES,
          rulesAcceptedAt: '2026-09-01T10:00:00.000Z',
          suspendedUntil: null,
          createdAt: '2026-09-01T10:00:00.000Z',
          notifyReplies: true,
          notifyReactions: true,
          notifyPush: false,
        },
        currentRulesVersion: COMMUNITY_RULES,
        canPublish: true,
        reasons: [],
        ageConfirmationRequired: false,
        suspendedUntil: null,
      },
      members: [],
      following: [],
      followers: [],
      topics: [],
      topicsFollowed: [],
      conversations: [],
      decisions: [],
      posts: [],
      comments: {},
      blocks: [],
      reports: null,
      activity: [],
    },
    devices: [
      { id: 'session-ici', device: { os: 'windows', browser: 'chrome', app: false }, lastActiveAt: new Date().toISOString(), current: true },
      { id: 'session-tel', device: { os: 'android', browser: null, app: true }, lastActiveAt: '2026-09-02T10:00:00.000Z', current: false },
    ],
    accountFull: false,
    callsTo: (method, pathname) => api.calls.filter((c) => c.method === method && c.path === pathname),
  };

  // Hébergeur des photos d'espèces (URL des médias GBIF simulés) : servi localement, hors réseau.
  await page.route(`${PHOTO_ORIGIN}/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'image/webp', body: readFileSync(SAMPLE_PHOTO) }),
  );

  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: CORS_HEADERS });
    }

    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    api.calls.push({ method, path: pathname, query: url.searchParams, headers: request.headers(), body });

    const authorization = request.headers()['authorization'] ?? '';
    const authorized = authorization.startsWith('Bearer ');
    const bearer = authorization.replace(/^Bearer\s+/, '');
    const unauthorized = () => json(route, 401, { statusCode: 401, message: 'Unauthorized' });
    /** Profil de la session portée par la requête (invité, invité converti, ou compte du fixture). */
    const sessionUser = (): Record<string, unknown> =>
      bearer === GUEST_TOKEN ? GUEST_USER : bearer === UPGRADED_TOKEN && api.upgradedUser ? api.upgradedUser : user;

    // --- Espèces (public) ---
    // L'application vérifie que l'API est réveillée avant d'ouvrir un essai ou de relire après un 503.
    if (method === 'GET' && pathname === '/health') return json(route, 200, { status: 'ok' });
    if (method === 'GET' && pathname === '/species/search') {
      return json(route, 200, fixture('species-search'));
    }
    if (method === 'GET' && pathname === '/species/2435099') return json(route, 200, fixture('species'));
    if (method === 'GET' && pathname === '/species/2435099/health') return json(route, 200, fixture('species-health'));
    if (method === 'GET' && pathname === '/species/2435099/legislation') {
      return json(route, 200, fixture('species-legislation'));
    }
    // Photos (GET /species/:id/media) : 2435099 a une photo NC (refusée) puis une photo CC BY créditée ;
    // 2435100 n'a qu'une photo NC (repli silhouette) ; les autres espèces, aucune.
    if (method === 'GET' && pathname === '/species/2435099/media') return json(route, 200, fixture('species-media'));
    if (method === 'GET' && pathname === '/species/2435100/media') {
      return json(route, 200, fixture<unknown[]>('species-media').slice(0, 1));
    }
    if (method === 'GET' && /^\/species\/\d+\/media$/.test(pathname)) return json(route, 200, []);
    if (method === 'GET' && pathname === '/species/2435099/reproduction') {
      return json(route, 404, { statusCode: 404, message: 'Not found' });
    }
    if (method === 'GET' && /^\/species\/\d+\/(health|legislation|reproduction)$/.test(pathname)) {
      return json(route, 404, { statusCode: 404, message: 'Not found' });
    }
    if (method === 'GET' && /^\/species\/\d+$/.test(pathname)) {
      return json(route, 404, { statusCode: 404, message: 'Species not found' });
    }
    if (method === 'GET' && pathname === '/equipment') return json(route, 200, fixture('equipment'));
    if (method === 'GET' && pathname.startsWith('/food/species/')) return json(route, 200, { products: [] });

    // --- Page publique d'un animal (lien ou QR code partagé) ---
    if (method === 'GET' && pathname.startsWith('/public/animal/')) {
      return json(route, 200, {
        name: 'Kaa',
        species: { commonName: 'Boa constricteur', scientificName: 'Boa constrictor' },
        sex: 'male',
        birthYear: 2023,
        photo: null,
        vaccinations: [{ name: 'Vermifuge', date: '2026-07-07T00:00:00.000Z' }],
      });
    }

    // --- Quiz : classement public (les parties libres se jouent sans l'API) ---
    if (method === 'GET' && pathname === '/quiz/leaderboard') {
      return api.quizLeaderboard ? json(route, 200, api.quizLeaderboard) : json(route, 503, { statusCode: 503, message: 'Service unavailable' });
    }

    // --- Authentification ---
    if (method === 'POST' && pathname === '/auth/register') {
      const { email } = (body ?? {}) as { email?: string };
      return json(route, 201, { accessToken: 'e2e-register-token', user: { ...user, email } });
    }
    if (method === 'POST' && pathname === '/auth/login') {
      const { email, password } = (body ?? {}) as { email?: string; password?: string };
      if (password !== VALID_PASSWORD) {
        return json(route, 401, { statusCode: 401, message: 'Email ou mot de passe incorrect' });
      }
      return json(route, 200, { accessToken: 'e2e-login-token', user: { ...user, email } });
    }
    if (method === 'GET' && pathname === '/auth/me') return authorized ? json(route, 200, sessionUser()) : unauthorized();

    // --- Mode invité ---
    if (method === 'POST' && pathname === '/auth/guest') {
      return json(route, 201, { accessToken: GUEST_TOKEN, refreshToken: 'e2e-guest-refresh', user: GUEST_USER });
    }
    if (method === 'POST' && pathname === '/auth/upgrade') {
      if (bearer !== GUEST_TOKEN) return json(route, 403, { statusCode: 403, code: 'NOT_A_GUEST', message: 'Not a guest' });
      const { email } = (body ?? {}) as { email?: string };
      if (email === TAKEN_EMAIL) {
        return json(route, 409, { statusCode: 409, message: 'Email already registered' });
      }
      api.upgradedUser = { ...GUEST_USER, email: email ?? null, isGuest: false };
      return json(route, 201, { accessToken: UPGRADED_TOKEN, refreshToken: 'e2e-upgrade-refresh', user: api.upgradedUser });
    }

    // --- Communauté (/community/*) : 404 tant que le volet est fermé, comme CommunityEnabledGuard ---
    if (pathname.startsWith('/community/')) {
      const c = api.community;
      const notFound = () => json(route, 404, { statusCode: 404, message: 'Not Found' });
      if (!c.enabled) return notFound();
      // Images (pilote local) : publiques, sans jeton.
      if (method === 'GET' && pathname.startsWith('/community/media/')) {
        return route.fulfill({ status: 200, headers: { ...CORS_HEADERS, 'content-type': 'image/webp' }, body: readFileSync(SAMPLE_PHOTO) });
      }
      if (!authorized) return unauthorized();
      const isGuest = bearer === GUEST_TOKEN;
      const me = isGuest
        ? { profile: null, currentRulesVersion: COMMUNITY_RULES, canPublish: false, reasons: ['GUEST_ACCOUNT', 'COMMUNITY_PROFILE_REQUIRED'], ageConfirmationRequired: false, suspendedUntil: null }
        : c.me;
      const forbiddenGuest = () => json(route, 403, { statusCode: 403, code: 'GUEST_ACCOUNT', message: 'Create an account to publish in the community.' });
      const now = () => new Date().toISOString();

      if (method === 'GET' && pathname === '/community/rules') return json(route, 200, { version: COMMUNITY_RULES });
      if (pathname === '/community/profile') {
        if (method === 'GET') return json(route, 200, me);
        if (isGuest) return forbiddenGuest();
        if (method === 'PATCH' && c.me.profile) {
          Object.assign(c.me.profile, body);
          return json(route, 200, c.me.profile);
        }
        if (method === 'POST') {
          const { handle } = (body ?? {}) as { handle?: string };
          if (handle === 'pris') return json(route, 409, { statusCode: 409, code: 'HANDLE_TAKEN', message: 'taken' });
          c.me = {
            ...c.me,
            profile: {
              handle: handle ?? 'membre',
              avatarUrl: null,
              rulesVersion: COMMUNITY_RULES,
              rulesAcceptedAt: now(),
              suspendedUntil: null,
              createdAt: now(),
              notifyReplies: true,
              notifyReactions: true,
              notifyPush: false,
            },
            canPublish: true,
            reasons: [],
          };
          return json(route, 201, c.me.profile);
        }
      }
      if (method === 'GET' && pathname === '/community/me/decisions') return json(route, 200, { items: c.decisions, nextCursor: null, contactEmail: null });
      const decisionMatch = /^\/community\/me\/decisions\/([^/]+)$/.exec(pathname);
      if (method === 'GET' && decisionMatch) {
        const found = c.decisions.find((d) => d.id === decisionMatch[1]);
        return found ? json(route, 200, { ...found, contactEmail: 'moderation@captivia.example' }) : notFound();
      }
      // Mes signalements (contrat F3) ; absente (null) : l'interface doit tolérer le 404.
      if (method === 'GET' && pathname === '/community/me/reports') {
        return c.reports ? json(route, 200, { items: c.reports, nextCursor: null, contactEmail: null }) : notFound();
      }
      // Activité : la lecture rend le nombre restant, comme l'API.
      if (method === 'GET' && pathname === '/community/me/notifications') return json(route, 200, { items: c.activity, nextCursor: null });
      if (method === 'GET' && pathname === '/community/me/notifications/unread') return json(route, 200, { count: c.activity.filter((a) => !a.read).length });
      if (method === 'POST' && pathname === '/community/me/notifications/read') {
        const { ids, postId } = (body ?? {}) as { ids?: string[]; postId?: string };
        for (const row of c.activity) if (ids ? ids.includes(row.id) : !postId || row.post?.id === postId) row.read = true;
        return json(route, 200, { count: c.activity.filter((a) => !a.read).length });
      }
      if (method === 'GET' && pathname === '/community/blocks') return json(route, 200, { items: c.blocks });

      if (pathname === '/community/media' && method === 'POST') {
        if (isGuest) return forbiddenGuest();
        const n = api.calls.filter((call) => call.method === 'POST' && call.path === '/community/media').length;
        const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
        return json(route, 201, { id, url: `${COMMUNITY_MEDIA_PREFIX}${id}.webp`, width: 480, height: 320, alt: null });
      }

      if (pathname === '/community/posts') {
        if (method === 'GET') {
          const type = url.searchParams.get('type');
          const category = url.searchParams.get('category');
          const q = url.searchParams.get('q')?.toLowerCase();
          const speciesId = Number(url.searchParams.get('speciesId')) || null;
          const mine = url.searchParams.get('scope') === 'following';
          const followed = (p: MockCommunityPost) =>
            p.isMine || c.following.includes(p.author.handle ?? '') || c.topicsFollowed.includes(p.topic?.speciesId ?? -1);
          const items = c.posts.filter(
            (p) => p.status === 'VISIBLE' && (!type || p.type === type) && (!category || p.speciesCategory === category) && (!q || p.body.toLowerCase().includes(q)) && (!speciesId || p.topic?.speciesId === speciesId) && (!mine || followed(p)),
          );
          const start = Number(url.searchParams.get('cursor') ?? 0) || 0;
          const limit = Number(url.searchParams.get('limit') ?? 20) || 20;
          const page = items.slice(start, start + limit);
          return json(route, 200, { items: page, nextCursor: start + limit < items.length ? String(start + limit) : null });
        }
        if (method === 'POST') {
          if (isGuest) return forbiddenGuest();
          const data = (body ?? {}) as { type: 'PHOTO' | 'QUESTION'; body?: string; mediaIds?: string[]; mediaAlts?: string[]; speciesCategory?: string; speciesId?: number };
          const created = communityPost({
            id: `10000000-0000-4000-8000-${String(c.posts.length + 1).padStart(12, '0')}`,
            type: data.type,
            body: data.body ?? '',
            speciesCategory: data.speciesCategory ?? null,
            topic: c.topics.find((topic) => topic.speciesId === data.speciesId) ?? null,
            createdAt: now(),
            author: { handle: c.me.profile?.handle ?? null, avatarUrl: null },
            media: (data.mediaIds ?? []).map((id, i) => ({ id, url: `${COMMUNITY_MEDIA_PREFIX}${id}.webp`, width: 480, height: 320, alt: data.mediaAlts?.[i]?.trim() || null })),
            isMine: true,
          });
          c.posts.unshift(created);
          return json(route, 201, created);
        }
      }
      const postMatch = /^\/community\/posts\/([^/]+)(\/(comments|like|save|report))?$/.exec(pathname);
      if (postMatch) {
        const target = c.posts.find((p) => p.id === postMatch[1]);
        if (!target) return notFound();
        const sub = postMatch[3];
        if (!c.comments[target.id]) c.comments[target.id] = [];
        const comments = c.comments[target.id];
        if (!sub && method === 'GET') return json(route, 200, { ...target, comments: { items: comments, nextCursor: null } });
        if (!sub && method === 'PATCH') {
          const { body: text } = (body ?? {}) as { body?: string };
          Object.assign(target, { body: text ?? target.body, editedAt: now() });
          return json(route, 200, target);
        }
        if (sub === 'comments' && method === 'GET') return json(route, 200, { items: comments, nextCursor: null });
        if (sub === 'comments' && method === 'POST') {
          if (isGuest) return forbiddenGuest();
          const { body: text, parentId } = (body ?? {}) as { body?: string; parentId?: string };
          const created: MockCommunityComment = {
            id: `20000000-0000-4000-8000-${String(comments.length + 1).padStart(12, '0')}`,
            postId: target.id,
            parentId: parentId ?? null,
            body: text ?? '',
            status: 'VISIBLE',
            createdAt: now(),
            author: { handle: c.me.profile?.handle ?? null, avatarUrl: null },
            isMine: true,
            isHelpful: false,
          };
          if (parentId) comments.find((cm) => cm.id === parentId)?.replies?.push(created);
          else comments.push({ ...created, replies: [] });
          target.commentCount += 1;
          return json(route, 201, created);
        }
        if (sub === 'like') {
          if (isGuest && method === 'PUT') return forbiddenGuest();
          target.likedByMe = method === 'PUT';
          target.likeCount = Math.max(0, target.likeCount + (method === 'PUT' ? 1 : -1));
          return json(route, 200, { liked: target.likedByMe, likeCount: target.likeCount });
        }
        if (sub === 'save') {
          target.savedByMe = method === 'PUT';
          return json(route, 200, { saved: target.savedByMe });
        }
        if (sub === 'report' && method === 'POST') {
          if (target.isMine) return json(route, 400, { statusCode: 400, code: 'COMMUNITY_CANNOT_REPORT_OWN', message: 'own' });
          return json(route, 200, { reported: true, alreadyReported: false });
        }
      }
      if (method === 'POST' && /^\/community\/comments\/[^/]+\/report$/.test(pathname)) {
        return json(route, 200, { reported: true, alreadyReported: false });
      }
      if (method === 'POST' && /^\/community\/users\/[^/]+\/report$/.test(pathname)) {
        return json(route, 200, { reported: true, alreadyReported: false });
      }
      // --- Suivi, thèmes, enregistrements, recherche ---
      const memberView = (handle: string) => ({
        handle,
        avatarUrl: null,
        bio: c.members.find((m) => m.handle === handle)?.bio ?? null,
        followedByMe: c.following.includes(handle),
      });
      const topicView = (topic: MockTopic) => ({ ...topic, followedByMe: c.topicsFollowed.includes(topic.speciesId) });
      const toggled = <T,>(list: T[], value: T, on: boolean) => (on ? [...new Set([...list, value])] : list.filter((other) => other !== value));
      const search = url.searchParams.get('q')?.toLowerCase() ?? '';
      if (method === 'GET' && pathname === '/community/suggestions') {
        return json(route, 200, {
          members: c.members.filter((m) => !c.following.includes(m.handle)).map((m) => memberView(m.handle)),
          topics: c.topics.filter((topic) => !c.topicsFollowed.includes(topic.speciesId)).map(topicView),
        });
      }
      if (method === 'GET' && pathname === '/community/search/members') {
        return json(route, 200, { items: c.members.filter((m) => m.handle.toLowerCase().includes(search)).map((m) => memberView(m.handle)), nextCursor: null });
      }
      if (method === 'GET' && pathname === '/community/topics') {
        return json(route, 200, { items: c.topics.filter((topic) => `${topic.species} ${topic.scientificName}`.toLowerCase().includes(search)).map(topicView) });
      }
      if (method === 'GET' && pathname === '/community/me/topics') return json(route, 200, { items: c.topics.filter((topic) => c.topicsFollowed.includes(topic.speciesId)).map(topicView) });
      if (method === 'GET' && pathname === '/community/me/following') return json(route, 200, { items: c.following.map(memberView), nextCursor: null });
      if (method === 'GET' && pathname === '/community/me/followers') return json(route, 200, { items: c.followers.map(memberView), nextCursor: null });
      if (method === 'GET' && pathname === '/community/me/saved') return json(route, 200, { items: c.posts.filter((p) => p.savedByMe), nextCursor: null });
      const topicMatch = /^\/community\/topics\/(\d+)(\/follow)?$/.exec(pathname);
      if (topicMatch) {
        const topic = c.topics.find((other) => other.speciesId === Number(topicMatch[1]));
        if (!topic) return notFound();
        if (topicMatch[2]) {
          c.topicsFollowed = toggled(c.topicsFollowed, topic.speciesId, method === 'PUT');
          return json(route, 200, { following: method === 'PUT' });
        }
        return json(route, 200, {
          ...topicView(topic),
          postCount: c.posts.filter((p) => p.topic?.speciesId === topic.speciesId).length,
          followerCount: c.topicsFollowed.includes(topic.speciesId) ? 1 : 0,
        });
      }
      const followMatch = /^\/community\/users\/([^/]+)\/follow$/.exec(pathname);
      if (followMatch) {
        c.following = toggled(c.following, decodeURIComponent(followMatch[1]), method === 'PUT');
        return json(route, 200, { following: method === 'PUT' });
      }

      // --- Messages privés ---
      const unreadTalks = (state: 'inbox' | 'requests') => c.conversations.filter((talk) => (state === 'requests') === (talk.state === 'received') && talk.unread > 0).length;
      if (method === 'GET' && pathname === '/community/messages/unread') return json(route, 200, { unread: unreadTalks('inbox'), requests: unreadTalks('requests') });
      if (method === 'GET' && pathname === '/community/messages') {
        const requests = url.searchParams.get('box') === 'requests';
        const items = c.conversations
          .filter((talk) => talk.items.length > 0 && (talk.state === 'received') === requests)
          .map((talk) => ({ handle: talk.handle, avatarUrl: null, lastMessageAt: talk.items[0].createdAt, lastMessage: { body: talk.items[0].body, sentByMe: talk.items[0].sentByMe }, unread: talk.unread }));
        return json(route, 200, { items, nextCursor: null });
      }
      const talkMatch = /^\/community\/messages\/with\/([^/]+)(\/(accept|read))?$/.exec(pathname);
      if (talkMatch) {
        const handle = decodeURIComponent(talkMatch[1]);
        if (!c.members.some((m) => m.handle === handle)) return notFound();
        let talk = c.conversations.find((other) => other.handle === handle);
        const direct = c.followers.includes(handle);
        if (method === 'GET') {
          return json(route, 200, {
            member: { handle, avatarUrl: null },
            state: talk?.state ?? 'none',
            canWrite: talk?.state !== 'sent',
            asRequest: !talk && !direct,
            items: talk?.items ?? [],
            nextCursor: null,
          });
        }
        if (method === 'DELETE') {
          c.conversations = c.conversations.filter((other) => other !== talk);
          return json(route, 200, {});
        }
        if (talkMatch[3] === 'read' && talk) talk.unread = 0;
        if (talkMatch[3] === 'accept' && talk) talk.state = 'open';
        if (talkMatch[3]) return json(route, 200, { state: talk?.state ?? 'none' });
        const { body: text } = (body ?? {}) as { body?: string };
        if (!talk) {
          talk = { handle, state: direct ? 'open' : 'sent', unread: 0, items: [] };
          c.conversations.unshift(talk);
        }
        const sent = { id: `40000000-0000-4000-8000-${String(talk.items.length + 1).padStart(12, '0')}`, body: text ?? '', sentByMe: true, createdAt: now() };
        talk.items.unshift(sent);
        return json(route, 201, sent);
      }
      if (method === 'POST' && /^\/community\/messages\/[^/]+\/report$/.test(pathname)) return json(route, 200, { reported: true, alreadyReported: false });

      const userMatch = /^\/community\/users\/([^/]+)(\/posts)?$/.exec(pathname);
      if (userMatch && method === 'GET') {
        const handle = decodeURIComponent(userMatch[1]);
        const posts = c.posts.filter((p) => p.author.handle === handle);
        const known = c.members.some((m) => m.handle === handle);
        if (!posts.length && !known && handle !== c.me.profile?.handle) return notFound();
        if (userMatch[2]) return json(route, 200, { items: posts, nextCursor: null });
        return json(route, 200, {
          handle,
          avatarUrl: null,
          memberSince: '2026-09-01T10:00:00.000Z',
          postCount: posts.length,
          bio: c.members.find((m) => m.handle === handle)?.bio ?? null,
          followerCount: c.following.includes(handle) ? 1 : 0,
          followingCount: c.followers.includes(handle) ? 1 : 0,
          followedByMe: c.following.includes(handle),
          followsMe: c.followers.includes(handle),
          canMessage: known,
          animals: [],
          isMe: handle === c.me.profile?.handle,
        });
      }
      const blockMatch = /^\/community\/blocks\/([^/]+)$/.exec(pathname);
      if (blockMatch && (method === 'PUT' || method === 'DELETE')) {
        const handle = decodeURIComponent(blockMatch[1]);
        if (method === 'PUT' && !c.blocks.some((b) => b.handle === handle)) c.blocks.push({ handle, avatarUrl: null, blockedAt: now() });
        if (method === 'DELETE') c.blocks = c.blocks.filter((b) => b.handle !== handle);
        return json(route, 200, { handle, blocked: method === 'PUT' });
      }
    }

    // --- Animaux de l'utilisateur ---
    if (pathname.startsWith('/users/me') && !authorized) return unauthorized();

    if (pathname === '/users/me/animals') {
      if (method === 'GET') return json(route, 200, api.animals);
      if (method === 'POST') {
        // Limite de l'offre (D-16) : 1 animal pour un invité ou un compte sans Premium.
        const current = sessionUser();
        if (api.animals.length >= 1 && (current.isGuest === true || current.isPremium !== true)) {
          return json(route, 403, { statusCode: 403, code: 'ANIMAL_LIMIT', message: 'Free users can only have 1 animal.' });
        }
        const data = (body ?? {}) as Record<string, unknown>;
        const created = {
          photos: [],
          ...data,
          id: `animal-e2e-${api.animals.length + 1}`,
          speciesName: 'Boa constrictor',
        } as MockAnimal;
        api.animals.push(created);
        return json(route, 201, created);
      }
    }
    const animalMatch = /^\/users\/me\/animals\/([^/]+)$/.exec(pathname);
    if (animalMatch && method === 'GET') {
      const found = api.animals.find((a) => a.id === animalMatch[1]);
      return found ? json(route, 200, found) : json(route, 404, { statusCode: 404, message: 'Animal introuvable' });
    }
    if (method === 'GET' && EMPTY_ANIMAL_COLLECTIONS.test(pathname)) {
      const collection = pathname.split('/').pop() ?? '';
      return json(route, 200, api.collections[collection] ?? []);
    }
    const routineCollection = /^\/users\/me\/animals\/([^/]+)\/routines$/.exec(pathname);
    if (routineCollection && method === 'POST') {
      if (!authorized) return unauthorized();
      const data = (body ?? {}) as Record<string, unknown>;
      const animal = api.animals.find((entry) => entry.id === routineCollection[1]);
      if (!animal) return json(route, 404, { statusCode: 404, message: 'Animal introuvable' });
      const routine = {
        id: `routine-e2e-${(api.collections.routines ?? []).length + 1}`,
        animalId: animal.id,
        name: data.name ?? null,
        type: data.type,
        frequency: data.frequency,
        schedule: data.schedule,
        active: data.active ?? true,
      };
      api.collections.routines = [...(api.collections.routines ?? []), routine];
      const { time } = (data.schedule ?? {}) as { time?: string };
      api.agenda.push(
        mockCare(1, time ?? '08:00', {
          kind: String(data.type), animalId: animal.id, animalName: animal.name, title: String(data.name || 'Soin'), sourceId: routine.id,
        }),
      );
      return json(route, 201, routine);
    }
    // Relevés d'habitat.
    if (/^\/users\/me\/animals\/[^/]+\/readings$/.test(pathname)) {
      if (method === 'GET') return json(route, 200, { items: api.readings, nextCursor: null });
      if (method === 'POST') {
        const fields = ['temperatureC', 'hotspotC', 'humidity', 'ph', 'salinity', 'ammonia', 'nitrite', 'nitrate', 'gh', 'kh', 'waterChangePercent', 'notes'];
        const empty = Object.fromEntries(fields.map((field) => [field, null]));
        const created = { ...empty, id: `reading-e2e-${api.readings.length + 1}`, takenAt: new Date().toISOString(), ...((body ?? {}) as object) };
        api.readings.unshift(created);
        return json(route, 201, created);
      }
    }
    // Dépenses.
    if (pathname === '/users/me/expenses/summary' && method === 'GET') return json(route, 200, expensesSummary(api.expenses, url.searchParams));
    if (pathname === '/users/me/expenses') {
      if (method === 'GET') {
        const year = url.searchParams.get('year') ?? '';
        return json(route, 200, { items: api.expenses.filter((e) => e.spentAt.startsWith(year)), nextCursor: null });
      }
      if (method === 'POST') {
        const { animalId, ...data } = (body ?? {}) as Omit<MockExpense, 'createdAt' | 'animal'> & { animalId: string | null; createdAt?: string };
        const animal = api.animals.find((a) => a.id === animalId);
        const created = { createdAt: new Date().toISOString(), ...data, animal: animal ? { id: animal.id, name: animal.name } : null };
        api.expenses.unshift(created);
        return json(route, 201, created);
      }
    }
    // Lien de garde : côté compte, puis côté personne qui garde (sans session, jeton dans le corps).
    if (method === 'GET' && pathname === '/users/me/care-shares') return json(route, 200, api.careShares);
    if (pathname.startsWith('/public/care-shares/') && method === 'POST') {
      const view = api.sharedView as { cares: Array<Record<string, unknown>>; notes: Array<Record<string, unknown>> } | null;
      if (!view) return json(route, 404, { statusCode: 404, code: 'CARE_SHARE_UNKNOWN', message: 'Not found' });
      const sent = body as { itemId?: string; done?: boolean; note?: string; animalId?: string };
      if (pathname.endsWith('/view')) return json(route, 200, view);
      if (pathname.endsWith('/check')) {
        const care = view.cares.find((item) => item.id === sent.itemId)!;
        Object.assign(care, { status: sent.done ? 'done' : 'pending', mine: sent.done });
        return json(route, 200, { id: care.id, status: care.status, late: false, mine: care.mine });
      }
      if (pathname.endsWith('/notes')) {
        const note = { id: `note-${view.notes.length + 1}`, note: sent.note, animalId: sent.animalId ?? null, createdAt: new Date().toISOString() };
        view.notes.unshift(note);
        return json(route, 200, note);
      }
    }
    // Agenda des soins (« Aujourd'hui » et Agenda) : bornes et animal filtrés comme par l'API.
    if (method === 'GET' && pathname === '/users/me/agenda') {
      const today = mockDay();
      const [from, to, animalId] = ['from', 'to', 'animalId'].map((name) => url.searchParams.get(name));
      const items = api.agenda.filter((item) => (!from || item.day >= from) && (!to || item.day <= to) && (!animalId || item.animalId === animalId));
      return json(route, 200, {
        from: from ?? today, to: to ?? today, today, timeZone: TIME_ZONE, generatedAt: new Date().toISOString(), truncated: false,
        items, missed: api.missed, reminders: [],
      });
    }
    if (method === 'GET' && pathname === '/users/me/agenda/overview') {
      const now = new Date().toISOString();
      const animals = api.animals.map(
        (animal) =>
          api.overview.find((entry) => entry.id === animal.id) ?? {
            id: animal.id, name: animal.name, measurements: [{ id: `m-${animal.id}`, weightKg: 1, measuredAt: now }], medications: [], vaccinations: [], nextAppointment: null,
          },
      );
      return json(route, 200, { generatedAt: now, today: mockDay(), timeZone: TIME_ZONE, animals });
    }
    // Soin coché, passé, reporté ou remis à faire : l'état est gardé, une relecture le montre.
    if (method === 'PUT' && /^\/users\/me\/agenda\/occurrences(\/batch)?$/.test(pathname)) {
      type Sent = { type: string; sourceId: string; scheduledAt: string; status: MockAgendaItem['status']; snoozeMinutes?: number };
      const batch = pathname.endsWith('/batch');
      const sent = batch ? (body as { occurrences: Sent[] }).occurrences : [body as Sent];
      const results = sent.map(({ type, sourceId, scheduledAt, status, snoozeMinutes }) => {
        const id = `${type}:${sourceId}:${scheduledAt}`;
        for (const item of [...api.agenda, ...api.missed]) if (item.id === id) item.status = status;
        if (status !== 'pending') api.missed = api.missed.filter((item) => item.id !== id);
        const snoozedUntil = snoozeMinutes ? new Date(Date.now() + snoozeMinutes * 60_000).toISOString() : null;
        return { id, type, sourceId, scheduledAt, status, eventId: `event-${sourceId}`, snoozedUntil, pointsAwarded: 0 };
      });
      return json(route, 200, batch ? { occurrences: results } : { occurrence: results[0] });
    }
    // Entrée du carnet de santé : ajoutée à la collection, comme l'API.
    const healthRecordsMatch = pathname.match(/^\/users\/me\/animals\/([^/]+)\/health-records$/);
    if (method === 'POST' && healthRecordsMatch) {
      const records = api.collections['health-records'] ?? [];
      const record = { ...(body as Record<string, unknown>), id: `sante-e2e-${records.length + 1}`, animalId: healthRecordsMatch[1] };
      api.collections['health-records'] = [...records, record];
      return json(route, 201, record);
    }
    // Projets d'habitat : réservés à Premium, avec la révision attendue par l'API.
    if (pathname === '/users/me/habitats' || pathname.startsWith('/users/me/habitats/')) {
      if (sessionUser().isPremium !== true) return json(route, 403, { statusCode: 403, code: 'PREMIUM_REQUIRED', message: 'Premium required' });
      const id = pathname.split('/')[4];
      const data = (body ?? {}) as { name?: string; snapshot?: unknown };
      const updatedAt = new Date().toISOString();
      if (!id && method === 'GET') return json(route, 200, api.habitats);
      if (!id && method === 'POST') {
        const created = { id: `habitat-e2e-${api.habitats.length + 1}`, name: data.name ?? '', revision: 1, updatedAt, snapshot: data.snapshot };
        api.habitats.push(created);
        return json(route, 201, created);
      }
      const project = api.habitats.find((entry) => entry.id === id);
      if (!project) return json(route, 404, { statusCode: 404, message: 'Projet introuvable' });
      if (method === 'PATCH') return json(route, 200, Object.assign(project, { ...data, revision: project.revision + 1, updatedAt }));
      if (method === 'DELETE') {
        api.habitats = api.habitats.filter((entry) => entry.id !== id);
        return route.fulfill({ status: 204, headers: CORS_HEADERS });
      }
    }
    // Carnet imprimable : l'export reprend l'animal et ses sous-collections simulées.
    const carnetMatch = /^\/users\/me\/animals\/([^/]+)\/carnet\/export$/.exec(pathname);
    if (method === 'GET' && carnetMatch) {
      const found = api.animals.find((a) => a.id === carnetMatch[1]);
      if (!found) return json(route, 404, { statusCode: 404, message: 'Animal introuvable' });
      return json(route, 200, {
        exportedAt: new Date().toISOString(),
        animal: found,
        sections: {
          healthRecords: api.collections['health-records'] ?? [],
          measurements: api.collections.measurements ?? [],
          vaccinations: api.collections.vaccinations ?? [],
          medications: api.collections.medications ?? [],
          vetAppointments: api.collections['vet-appointments'] ?? [],
        },
      });
    }
    if (method === 'GET' && /^\/users\/me\/animals\/[^/]+\/public-link$/.test(pathname)) {
      return json(route, 200, { enabled: false, showHealth: false, slug: null, url: null });
    }
    // Avis de recherche : aucun avis en cours.
    if (method === 'GET' && /^\/users\/me\/animals\/[^/]+\/lost-notice$/.test(pathname)) {
      return json(route, 200, {
        active: false,
        lapsed: false,
        askStillLost: false,
        onlineUntil: null,
        online: false,
        slug: null,
        url: null,
        since: null,
        place: null,
        message: null,
        contact: null,
        distinctiveMarks: null,
        sterilized: false,
        identified: false,
        relay: true,
        relayOffered: true,
        species: null,
      });
    }

    // --- Outils (agenda, paramètres, abonnement, magasin) : états par défaut d'un compte gratuit ---
    if (method === 'GET' && pathname === '/users/me/agenda/calendar-token') return json(route, 200, { active: false });
    if (method === 'GET' && pathname === '/users/me/subscription') return json(route, 200, { premium: false, isPremium: false });
    if (pathname === '/users/me/notification-preferences') {
      if (method === 'PATCH') api.preferences = { ...api.preferences, ...(body as object) };
      return json(route, 200, api.preferences);
    }
    if (method === 'GET' && pathname === '/users/me/notification-capabilities') {
      return json(route, 200, {
        push: false, nativePush: false, email: true, publicKey: null,
        reachability: {
          reachable: !api.unreachable, channel: 'push', effectiveChannel: api.unreachable ? 'push' : 'email', browsers: 0, phones: 0,
          email: api.unreachable ? 'unverified' : 'verified', emailFallback: true,
        },
      });
    }
    if (method === 'GET' && pathname === '/notifications/vapid-public-key') return json(route, 200, { publicKey: '' });
    if (method === 'GET' && pathname === '/users/me/grade') {
      return json(route, 200, { points: 0, grade: 'bronze', nextGrade: 'silver', pointsInCurrent: 0, pointsNeededForNext: 500, progressPercent: 0 });
    }
    // Aucune boutique partenaire référencée (seed de production vide).
    if (method === 'GET' && pathname === '/affiliate-stores') return json(route, 200, []);

    // --- Compte (RGPD) ---
    if (method === 'GET' && pathname === '/users/me/export') {
      return json(route, 200, fixture('account-export'), {
        'content-disposition': 'attachment; filename="captivia-export.json"',
      });
    }
    if (method === 'DELETE' && pathname === '/users/me') {
      const { password } = (body ?? {}) as { password?: string };
      return password === VALID_PASSWORD
        ? route.fulfill({ status: 204, headers: CORS_HEADERS })
        : json(route, 401, { statusCode: 401, code: 'INVALID_PASSWORD', message: 'Invalid password' });
    }
    if (method === 'PATCH' && pathname === '/users/me') return json(route, 200, Object.assign(user, body));

    // --- Session : appareils, nouvelle adresse, animal suivi sans compte ---
    if (method === 'GET' && pathname === '/auth/sessions') return authorized ? json(route, 200, api.devices) : unauthorized();
    if (method === 'DELETE' && pathname.startsWith('/auth/sessions/')) {
      api.devices = api.devices.filter((d) => d.id !== pathname.split('/').pop());
      return route.fulfill({ status: 204, headers: CORS_HEADERS });
    }
    if (method === 'POST' && pathname === '/auth/logout') return json(route, 200, { message: 'ok' });
    if (method === 'POST' && pathname === '/auth/change-email') {
      const { newEmail, password } = (body ?? {}) as { newEmail?: string; password?: string };
      return password === VALID_PASSWORD
        ? json(route, 200, { pendingEmail: newEmail })
        : json(route, 401, { statusCode: 401, code: 'INVALID_PASSWORD', message: 'Invalid password' });
    }
    if (method === 'POST' && pathname === '/auth/confirm-email-change') {
      return (body as { token?: string } | null)?.token === EMAIL_CHANGE_TOKEN
        ? json(route, 200, { email: 'neuve@captivia.test', alreadyConfirmed: false })
        : json(route, 400, { statusCode: 400, message: 'Invalid or expired token' });
    }
    if (method === 'POST' && pathname === '/auth/claim-guest') {
      return api.accountFull
        ? json(route, 403, { statusCode: 403, code: 'ANIMAL_LIMIT', message: 'Free users can only have 1 animal.' })
        : json(route, 200, { animals: api.animals.map(({ id, name }) => ({ id, name })) });
    }

    api.unmocked.push(`${method} ${pathname}`);
    return json(route, 404, { statusCode: 404, message: `Not mocked: ${method} ${pathname}` });
  });

  return api;
}

/** Date d'expiration lointaine : AuthContext purge les jetons JWT expirés au chargement. */
function fakeJwt(): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none' })}.${encode({ sub: 'user-e2e-1', exp: 4102444800 })}.signature`;
}

/**
 * Ouvre une session : pose `token` + `user` dans localStorage avant le premier script de la page
 * (comme après une connexion). Une seule fois par contexte : une déconnexion ou une suppression
 * de compte ne doit pas être « annulée » par une navigation ultérieure.
 * `profile` : champs du compte à changer (à reporter dans `api.user` si l'API doit les renvoyer).
 */
export async function signIn(page: Page, profile: Record<string, unknown> = {}): Promise<void> {
  const session = { token: fakeJwt(), user: JSON.stringify({ ...fixture<Record<string, unknown>>('user'), ...profile }) };
  await page.addInitScript((s) => {
    try {
      if (localStorage.getItem('__e2e_signed_in')) return;
      localStorage.setItem('__e2e_signed_in', '1');
      localStorage.setItem('token', s.token);
      localStorage.setItem('user', s.user);
    } catch {
      // stockage indisponible : le test échouera de façon explicite
    }
  }, session);
}

/**
 * Ouvre une session INVITÉ (comme après « Essayer sans compte ») : jetons de POST /auth/guest
 * posés avant le premier script de la page, une seule fois par contexte.
 */
export async function signInAsGuest(page: Page): Promise<void> {
  const session = { token: GUEST_TOKEN, refreshToken: 'e2e-guest-refresh', user: JSON.stringify(GUEST_USER) };
  await page.addInitScript((s) => {
    try {
      if (localStorage.getItem('__e2e_signed_in')) return;
      localStorage.setItem('__e2e_signed_in', '1');
      localStorage.setItem('token', s.token);
      localStorage.setItem('refreshToken', s.refreshToken);
      localStorage.setItem('user', s.user);
    } catch {
      // stockage indisponible : le test échouera de façon explicite
    }
  }, session);
}
