/**
 * Universal Links / App Links (W6-09) : conversion d'une URL du site web en route de l'app.
 *
 * Le site publie ses pages en `localePrefix: 'as-needed'` (`/mes-animaux/<id>`, `/en/species/<id>`) ;
 * l'app exporte des routes à query sous `/<locale>/…/` (`/fr/mes-animaux/detail/?id=<id>`, voir
 * `src/lib/platform.ts` et `docs/MOBILE.md` § 3). Fonctions pures, sans dépendance au navigateur.
 */
import { routing } from '../../i18n/routing';
import { IS_MOBILE_BUILD } from './platform';
import { DEFAULT_SITE_URL, LEGACY_SITE_URL, getSiteUrl } from './site-url';

const LOCALES: readonly string[] = routing.locales;
const DEFAULT_LOCALE: string = routing.defaultLocale;

/** Accueil de l'app (tableau de bord « Aujourd'hui »), cible des chemins inconnus. */
export const APP_HOME_PATH = '/mes-animaux';

/** Pages statiques de l'app ouvertes telles quelles (chemin sans locale). */
const STATIC_ROUTES = new Set([
  '/mes-animaux',
  '/mes-animaux/liste',
  '/mes-animaux/garde',
  '/garde',
  '/vaccination',
  '/agenda',
  '/depenses',
  '/agenda/calendrier',
  '/especes',
  '/habitat',
  '/guide',
  '/dangers',
  '/guides',
  '/jeu',
  '/jeu/habitat',
  '/jeu/dangers',
  '/jeu/qui-suis-je',
  '/magasin',
  '/veterinaires',
  '/parametres',
  '/parametres/compte',
  '/parametres/veterinaires',
  '/parametres/notifications',
  '/parametres/notifications/avance',
  '/parametres/abonnement',
  '/parametres/grade',
  '/parametres/grade/rapports',
  '/login',
  '/register',
  '/forgot-password',
  '/sauvegarder',
  '/communaute',
  '/communaute/abonnements',
  '/communaute/activite',
  '/communaute/enregistrements',
  '/communaute/messages',
  '/communaute/nouvelle',
  '/communaute/profil',
  '/communaute/blocages',
  '/communaute/decisions',
  '/communaute/moderation',
  '/communaute/regles',
]);

/** Paramètres de query conservés, par page (les autres sont ignorés). */
const KEPT_QUERY: Record<string, readonly string[]> = {
  // Sans `action` : un lien ouvert depuis l'extérieur montre un soin, il ne le coche pas.
  '/agenda': ['vue', 'jour', 'animal', 'type', 'periode', 'soin', 'soinType', 'source', 'heure'],
  '/veterinaires': ['q'],
  '/especes': ['q', 'groupe'],
  '/habitat': ['espece', 'l', 'p', 'h', 'v', 'animal'],
  '/depenses': ['animal'],
  '/jeu/habitat': ['partie'],
  '/jeu/qui-suis-je': ['partie'],
  '/dangers': ['fiche', 'q', 'groupe'],
  '/guides': ['category', 'species', 'animal'],
  '/communaute': ['type', 'espece', 'q', 'fil', 'dans'],
  '/communaute/abonnements': ['vue'],
  '/communaute/messages': ['boite'],
  '/communaute/nouvelle': ['type', 'theme'],
  '/communaute/moderation': ['onglet'],
  '/reset-password': ['token'],
  '/verifier-email': ['token'],
  '/confirmer-adresse': ['token'],
};

/** Anciennes adresses → page qui les remplace. */
const MOVED: Record<string, string> = {
  '/agenda/calendrier': '/agenda?vue=mois',
  '/parametres/notifications/avance': '/parametres/notifications',
  '/parametres/grade/rapports': '/parametres/grade',
};

/** Identifiant d'animal, d'espèce ou slug public : caractères d'URL sûrs uniquement. */
const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/;
/** Pseudo de la communauté (lettres, chiffres, « _ » et « . »). */
const SAFE_HANDLE = /^[A-Za-z0-9_.]{1,64}$/;
/** Jeton de réinitialisation / vérification. */
const SAFE_TOKEN = /^[A-Za-z0-9._~-]{1,512}$/;
/** Ancre de section (`#sante`). */
const SAFE_HASH = /^#[A-Za-z0-9_-]{1,64}$/;

const enc = encodeURIComponent;

export interface DeepLinkOptions {
  /** Locale courante de l'app : utilisée quand l'URL n'en porte pas (site : français sans préfixe). */
  locale?: string;
  /** Hôtes acceptés (défaut : hôte de `NEXT_PUBLIC_SITE_URL`, domaine officiel, ancienne adresse, et leurs variantes `www.`). */
  allowedHosts?: readonly string[];
}

/** Hôtes associés à l'app : site public (`NEXT_PUBLIC_SITE_URL`), domaine officiel et ancienne adresse, avec ou sans `www.`. */
export function defaultAllowedHosts(): string[] {
  const hosts = new Set<string>();
  for (const origin of [getSiteUrl(), DEFAULT_SITE_URL, LEGACY_SITE_URL]) {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      hosts.add(host);
      hosts.add(host.startsWith('www.') ? host.slice(4) : `www.${host}`);
    } catch {
      // origine invalide : ignorée
    }
  }
  return [...hosts];
}

/**
 * Route de l'app pour un chemin sans locale (`/mes-animaux/detail?id=1`) : préfixe de locale et
 * barre finale, comme les fichiers de l'export statique (`/fr/mes-animaux/detail/?id=1`).
 */
export function appRoute(locale: string, path: string): string {
  const loc = LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
  const queryAt = path.indexOf('?');
  const rawPath = queryAt >= 0 ? path.slice(0, queryAt) : path;
  const query = queryAt >= 0 ? path.slice(queryAt) : '';
  const clean = `/${rawPath.split('/').filter(Boolean).join('/')}`;
  const withSlash = clean === '/' ? '/' : `${clean}/`;
  return `/${loc}${withSlash}${query.length > 1 ? query : ''}`;
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function keptQuery(page: string, params: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const name of KEPT_QUERY[page] ?? []) {
    const value = params.get(name);
    if (value === null || value === '') continue;
    if (name === 'token' && !SAFE_TOKEN.test(value)) continue;
    kept.set(name, value.slice(0, 200));
  }
  const qs = kept.toString();
  return qs ? `?${qs}` : '';
}

/** Chemin de l'app (sans locale) pour les segments d'une URL du site, ou null si inconnu. */
function routeForSegments(segments: string[], params: URLSearchParams): string | null {
  const page = `/${segments.join('/')}`;
  const [first, second, third] = segments;

  if (first === 'mes-animaux' && segments.length >= 2 && second !== 'liste' && !(second === 'garde' && segments.length === 2)) {
    // Formes de l'app déjà converties : /mes-animaux/detail?id=, /carnet?id=, /releves?id= et /affiche?id=
    if (['detail', 'carnet', 'releves', 'affiche'].includes(second) && segments.length === 2) {
      const id = params.get('id');
      if (!id || !SAFE_SEGMENT.test(id)) return null;
      return `/mes-animaux/${second}?id=${enc(id)}`;
    }
    if (!SAFE_SEGMENT.test(second)) return null;
    if (segments.length === 2) return `/mes-animaux/detail?id=${enc(second)}`;
    if (segments.length === 3 && ['carnet', 'releves', 'affiche'].includes(third)) return `/mes-animaux/${third}?id=${enc(second)}`;
    return null;
  }

  if (first === 'species' || first === 'animal-public') {
    const name = first === 'species' ? 'id' : 'slug';
    const value = segments.length === 2 ? second : segments.length === 1 ? params.get(name) : null;
    if (!value || !SAFE_SEGMENT.test(value)) return null;
    return `/${first}?${name}=${enc(value)}`;
  }

  // Communauté : publication, profil public, thème, conversation, décision de modération (lien de l'e-mail, y compris
  // l'ancienne forme `/community/decisions/<id>` envoyée par le backend).
  if (first === 'communaute' || (first === 'community' && second === 'decisions')) {
    const kinds: Record<string, [string, RegExp]> = {
      publication: ['id', SAFE_SEGMENT],
      u: ['handle', SAFE_HANDLE],
      theme: ['id', SAFE_SEGMENT],
      messages: ['handle', SAFE_HANDLE],
      decisions: ['id', SAFE_SEGMENT],
    };
    const kind = second && Object.prototype.hasOwnProperty.call(kinds, second) ? kinds[second] : undefined;
    if (kind && segments.length <= 3) {
      const [name, pattern] = kind;
      const value = segments.length === 3 ? third : params.get(name);
      if (value && pattern.test(value)) return `/communaute/${second}?${name}=${enc(value)}`;
      // `/communaute/decisions` et `/communaute/messages` seuls : les listes (pages statiques).
      if (segments.length === 3 || !['decisions', 'messages'].includes(second) || first === 'community') return null;
    }
    if (first === 'community') return null;
  }

  if (['/reset-password', '/verifier-email', '/confirmer-adresse'].includes(page)) return `${page}${keptQuery(page, params)}`;
  if (Object.prototype.hasOwnProperty.call(MOVED, page)) return MOVED[page];
  if (STATIC_ROUTES.has(page)) return `${page}${keptQuery(page, params)}`;
  return null;
}

/**
 * Convertit une URL du site (Universal Link iOS / App Link Android) en route de l'app.
 *
 * - `https://<site>/mes-animaux/<id>` → `/fr/mes-animaux/detail/?id=<id>` (locale de l'URL, sinon
 *   `options.locale`, sinon `fr`) ; idem `/species/<id>`, `/animal-public/<slug>`, `/…/carnet`, `/…/releves`,
 *   `/reset-password?token=`, `/verifier-email?token=`, `/especes`, la communauté
 *   (`/communaute/publication/<id>`, `/communaute/u/<pseudo>`, `/communaute/decisions/<id>`) et les
 *   pages de l'app ;
 * - chemin inconnu ou paramètre invalide → accueil de l'app (`/<locale>/mes-animaux/`) ;
 * - domaine étranger, schéma non http(s), identifiants dans l'URL ou URL invalide → `null`
 *   (le lien est ignoré).
 */
export function mapWebUrlToAppRoute(url: string, options: DeepLinkOptions = {}): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;
  const allowed = (options.allowedHosts ?? defaultAllowedHosts()).map((h) => h.toLowerCase());
  if (!allowed.includes(parsed.hostname.toLowerCase())) return null;

  const raw = parsed.pathname.split('/').filter(Boolean);
  if (raw[raw.length - 1] === 'index.html') raw.pop();
  const segments: string[] = [];
  for (const segment of raw) {
    const decoded = decodeSegment(segment);
    if (decoded === null) return appRoute(options.locale ?? DEFAULT_LOCALE, APP_HOME_PATH);
    segments.push(decoded);
  }

  const fallbackLocale = options.locale && LOCALES.includes(options.locale) ? options.locale : DEFAULT_LOCALE;
  const locale = segments.length && LOCALES.includes(segments[0]) ? (segments.shift() as string) : fallbackLocale;

  const route = routeForSegments(segments, parsed.searchParams);
  if (!route) return appRoute(locale, APP_HOME_PATH);
  const hash = SAFE_HASH.test(parsed.hash) ? parsed.hash : '';
  return `${appRoute(locale, route)}${hash}`;
}

/** Fiches de l'app ouvertes par `?id=` : sans équivalent de même adresse sur le web. */
const RECORD_PAGES = new Set(['/mes-animaux/detail', '/mes-animaux/carnet', '/mes-animaux/releves', '/mes-animaux/affiche', '/species', '/animal-public', '/communaute/publication', '/communaute/u', '/communaute/theme', '/communaute/decisions']);

/** Pages de session : y revenir après la connexion n'aurait pas de sens. */
const AUTH_PAGES = new Set(['/login', '/register', '/forgot-password', '/sauvegarder', '/reset-password', '/verifier-email', '/confirmer-adresse']);

/**
 * Chemin interne sûr (sans locale) à partir d'une valeur non fiable comme `?next=`, ou null.
 *
 * Seules les pages de la liste blanche passent : ni autre domaine (`//hote`, `/\\hote`, `https:`), ni
 * page inconnue, ni page de session. Les paramètres non prévus sont retirés.
 */
export function internalPath(raw: string | null | undefined): string | null {
  if (!raw || !/^\/(?![/\\])/.test(raw)) return null;
  const base = 'https://app.invalid';
  let parsed: URL;
  try {
    parsed = new URL(raw, base);
  } catch {
    return null;
  }
  if (parsed.origin !== base) return null;
  const segments: string[] = [];
  for (const segment of parsed.pathname.split('/').filter(Boolean)) {
    const decoded = decodeSegment(segment);
    if (decoded === null) return null;
    segments.push(decoded);
  }
  if (segments.length && LOCALES.includes(segments[0])) segments.shift();
  const route = routeForSegments(segments, parsed.searchParams);
  if (!route) return null;
  const [page, query = ''] = route.split('?');
  if (AUTH_PAGES.has(page)) return null;
  const hash = SAFE_HASH.test(parsed.hash) ? parsed.hash : '';
  if (IS_MOBILE_BUILD) return `${route}${hash}`;
  // Web : la fiche garde son identifiant dans le chemin (`/communaute/publication/<id>`), la route à
  // query n'existe que dans l'app.
  const path = `/${segments.map(enc).join('/')}`;
  if (page !== path) return `${path}${hash}`;
  return RECORD_PAGES.has(page) && query ? null : `${route}${hash}`;
}
