import { ApiError, BACKEND_UNAVAILABLE_MESSAGE } from '../api';
import {
  AVAILABILITY_CACHE_TTL_MS,
  UNAVAILABLE_CACHE_TTL_MS,
  availabilityFromStatus,
  ensureCommunityProbe,
  subscribeCommunityAvailability,
  getCommunityAvailability,
  resetCommunityAvailabilityForTests,
  communityErrorKey,
  formatPostTime,
  formatRulesVersion,
  isAllowedMediaUrl,
  isValidHandleFormat,
  lookupErrorKey,
  parseCommunityFlag,
  photoAlt,
  probeCommunity,
  reasonToErrorKey,
} from '../community';

describe('drapeau de build NEXT_PUBLIC_COMMUNITY_ENABLED', () => {
  it('false / 0 / off coupent le volet', () => {
    expect(parseCommunityFlag('false')).toBe('off');
    expect(parseCommunityFlag(' 0 ')).toBe('off');
    expect(parseCommunityFlag('OFF')).toBe('off');
  });
  it('true ouvre la landing, absent laisse la détection décider', () => {
    expect(parseCommunityFlag('true')).toBe('on');
    expect(parseCommunityFlag(undefined)).toBe('auto');
    expect(parseCommunityFlag('')).toBe('auto');
    expect(parseCommunityFlag('peut-être')).toBe('auto');
  });
});

describe("détection de l'ouverture par l'API", () => {
  it('404 = COMMUNITY_ENABLED=false côté serveur', () => {
    expect(availabilityFromStatus(404)).toBe('unavailable');
  });
  it('200, 401 (authentification exigée) et 403 = routes présentes', () => {
    expect(availabilityFromStatus(200)).toBe('available');
    expect(availabilityFromStatus(401)).toBe('available');
    expect(availabilityFromStatus(403)).toBe('available');
  });
  it('5xx ou 429 : inconnu (pas de lien, pas de conclusion hâtive)', () => {
    expect(availabilityFromStatus(500)).toBe('unknown');
    expect(availabilityFromStatus(503)).toBe('unknown');
    expect(availabilityFromStatus(429)).toBe('unknown');
  });
  it('sonde /community/rules sans jeton ni cookie', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ status: 401 });
    await expect(probeCommunity(fetchImpl as unknown as typeof fetch, 'https://api.test')).resolves.toBe('available');
    expect(fetchImpl).toHaveBeenCalledWith('https://api.test/community/rules', expect.objectContaining({ method: 'GET', credentials: 'omit' }));
    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(init.headers).toBeUndefined();
  });
  it('404 → fermé ; réseau coupé → inconnu', async () => {
    await expect(probeCommunity(jest.fn().mockResolvedValue({ status: 404 }) as unknown as typeof fetch, 'https://api.test')).resolves.toBe('unavailable');
    await expect(probeCommunity(jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch, 'https://api.test')).resolves.toBe(
      'unknown',
    );
  });
});

describe('codes d’erreur → messages', () => {
  const err = (status: number, code?: string) => new ApiError(status, 'raw message from API', code);

  it.each([
    [403, 'GUEST_ACCOUNT', 'guest'],
    [403, 'EMAIL_NOT_VERIFIED', 'emailNotVerified'],
    [403, 'AGE_CONFIRMATION_REQUIRED', 'ageRequired'],
    [403, 'COMMUNITY_PROFILE_REQUIRED', 'profileRequired'],
    [403, 'COMMUNITY_RULES_NOT_ACCEPTED', 'rulesNotAccepted'],
    [400, 'COMMUNITY_RULES_VERSION_MISMATCH', 'rulesNotAccepted'],
    [403, 'COMMUNITY_SUSPENDED', 'suspended'],
    [429, 'COMMUNITY_RATE_LIMITED', 'rateLimited'],
    [400, 'COMMUNITY_LINKS_NOT_ALLOWED', 'linksNotAllowed'],
    [409, 'HANDLE_TAKEN', 'handleTaken'],
    [400, 'HANDLE_RESERVED', 'handleReserved'],
    [400, 'HANDLE_INVALID', 'handleInvalid'],
    [415, 'MEDIA_UNSUPPORTED_TYPE', 'mediaType'],
    [413, 'MEDIA_TOO_LARGE', 'mediaTooLarge'],
    [400, 'MEDIA_INVALID_IMAGE', 'mediaInvalid'],
    [400, 'COMMUNITY_CANNOT_REPORT_OWN', 'cannotReportOwn'],
    [409, 'COMMUNITY_EDIT_LOCKED', 'editLocked'],
    [400, 'COMMUNITY_APPEAL_NOT_ALLOWED', 'appealNotAllowed'],
    [503, 'MEDIA_BUSY', 'mediaBusy'],
    [403, 'GUEST_ACCOUNT', 'guest'],
  ] as const)('%i %s → %s', (status, code, key) => {
    expect(communityErrorKey(err(status, code))).toBe(key);
  });

  it('codes à venir : tolérance par famille, jamais de blocage', () => {
    expect(communityErrorKey(err(400, 'MEDIA_DIMENSIONS_TOO_LARGE'))).toBe('mediaDimensions');
    expect(communityErrorKey(err(413, 'MEDIA_ASPECT_RATIO'))).toBe('mediaDimensions');
    expect(communityErrorKey(err(413, 'MEDIA_SOMETHING_NEW'))).toBe('mediaTooLarge');
    expect(communityErrorKey(err(409, 'HANDLE_RECENTLY_USED'))).toBe('handleTaken');
    expect(communityErrorKey(err(400, 'HANDLE_LOOKALIKE'))).toBe('handleReserved');
    expect(communityErrorKey(err(418, 'TOTALLY_UNKNOWN'))).toBe('generic');
  });

  it('statuts sans code, réseau, et clés héritées de l’objet (« constructor »)', () => {
    expect(communityErrorKey(err(429))).toBe('rateLimited');
    expect(communityErrorKey(err(401))).toBe('session');
    expect(communityErrorKey(err(404))).toBe('notFound');
    expect(communityErrorKey(err(403))).toBe('forbidden');
    expect(communityErrorKey(err(400, 'constructor'))).toBe('generic');
    expect(communityErrorKey(new Error(BACKEND_UNAVAILABLE_MESSAGE))).toBe('network');
    expect(communityErrorKey('oops')).toBe('generic');
  });

  it('motifs d’inéligibilité du profil', () => {
    expect(reasonToErrorKey('GUEST_ACCOUNT')).toBe('guest');
    expect(reasonToErrorKey('COMMUNITY_SUSPENDED')).toBe('suspended');
  });
});

describe('pseudo (contrôle avant envoi)', () => {
  it.each(['kaa', 'Gecko_Lea', 'boa.2026', '@kaa_et_moi'])('accepte %s', (h) => expect(isValidHandleFormat(h)).toBe(true));
  it.each(['ab', '_kaa', 'kaa.', 'k..aa', '12345', 'élise', 'a'.repeat(31), 'kaa moi'])('refuse %s', (h) =>
    expect(isValidHandleFormat(h)).toBe(false),
  );
});

describe('médias', () => {
  it("n'accepte que l'origine des médias configurée", () => {
    expect(isAllowedMediaUrl('https://media.captivia.app/abc.webp', 'https://media.captivia.app', 'https://api.test')).toBe(true);
    expect(isAllowedMediaUrl('https://evil.example/abc.webp', 'https://media.captivia.app', 'https://api.test')).toBe(false);
    expect(isAllowedMediaUrl('javascript:alert(1)', 'https://media.captivia.app', 'https://api.test')).toBe(false);
    expect(isAllowedMediaUrl(null, 'https://media.captivia.app', 'https://api.test')).toBe(false);
  });
  it("sans origine dédiée, les images viennent de l'API (pilote local)", () => {
    expect(isAllowedMediaUrl('https://api.test/community/media/x.webp', undefined, 'https://api.test')).toBe(true);
    expect(isAllowedMediaUrl('https://media.captivia.app/x.webp', undefined, 'https://api.test')).toBe(false);
  });

  const labels = { photoOf: (n: number, t: number) => `Photo ${n}/${t}`, byAuthor: (h: string) => `par @${h}`, fallback: 'photo' };
  it('alt : légende, sinon animal, sinon auteur', () => {
    const author = { handle: 'kaa_fan', avatarUrl: null };
    expect(photoAlt({ body: 'Kaa  au soleil\nce matin', animal: null, author }, 0, 1, labels)).toBe('Kaa au soleil ce matin');
    expect(photoAlt({ body: '', animal: { name: 'Kaa', species: 'Boa', scientificName: 'Boa constrictor' }, author }, 1, 2, labels)).toBe(
      'Photo 2/2 · Kaa, Boa',
    );
    expect(photoAlt({ body: '', animal: null, author }, 0, 1, labels)).toBe('par @kaa_fan');
    expect(photoAlt({ body: 'x'.repeat(300), animal: null, author }, 0, 1, labels)).toHaveLength(120);
  });

  it('alt : la description de l’auteur prime, photo par photo ; repli si vide', () => {
    const author = { handle: 'kaa_fan', avatarUrl: null };
    const media = [{ alt: '  Un boa  enroulé\nsur sa branche ' }, { alt: null }, { alt: '   ' }, {}];
    const base = { body: 'Kaa au soleil', animal: null, author, media };
    expect(photoAlt(base, 0, 4, labels)).toBe('Un boa enroulé sur sa branche');
    // Pas de description : repli habituel (légende, avec la position).
    expect(photoAlt(base, 1, 4, labels)).toBe('Photo 2/4 · Kaa au soleil');
    expect(photoAlt(base, 2, 4, labels)).toBe('Photo 3/4 · Kaa au soleil');
    expect(photoAlt(base, 3, 4, labels)).toBe('Photo 4/4 · Kaa au soleil');
    // Pas de liste de médias (anciens appelants).
    expect(photoAlt({ body: '', animal: null, author }, 0, 1, labels)).toBe('par @kaa_fan');
  });
});

describe('dates relatives', () => {
  const now = new Date('2026-10-03T12:00:00Z');
  it('à l’instant, minutes, heures, jours, puis la date', () => {
    expect(formatPostTime('2026-10-03T11:59:30Z', 'fr', 'à l’instant', now)).toBe('à l’instant');
    expect(formatPostTime('2026-10-03T11:55:00Z', 'fr', '', now)).toMatch(/5\s*min/);
    expect(formatPostTime('2026-10-03T09:00:00Z', 'fr', '', now)).toMatch(/3\s*h/);
    expect(formatPostTime('2026-09-01T09:00:00Z', 'fr', '', now)).toMatch(/1 sept/);
    expect(formatPostTime('2025-09-01T09:00:00Z', 'fr', '', now)).toMatch(/2025/);
    expect(formatPostTime('pas une date', 'fr', '', now)).toBe('—');
  });
});

describe('ce que lit une personne plutôt qu’une machine', () => {
  it('version des règles : un mois et une année, dans chaque langue', () => {
    expect(formatRulesVersion('2026-10', 'fr')).toBe('octobre 2026');
    expect(formatRulesVersion('2026-10', 'de')).toBe('Oktober 2026');
    expect(formatRulesVersion('2026-13', 'fr')).toBe('2026-13');
    expect(formatRulesVersion('v2', 'fr')).toBe('v2');
  });

  it('identifiant mal formé dans une adresse : introuvable ; ailleurs, un 400 reste une erreur', () => {
    const malformed = new ApiError(400, 'Validation failed (uuid is expected)');
    expect(lookupErrorKey(malformed)).toBe('notFound');
    expect(communityErrorKey(malformed)).toBe('generic');
    expect(lookupErrorKey(new ApiError(403, 'x'))).toBe('forbidden');
  });
});

describe('sonde du volet : cache et nouvelle ouverture', () => {
  const KEY = 'captivia.community';
  let fetchSpy: jest.Mock;

  beforeEach(() => {
    localStorage.clear();
    resetCommunityAvailabilityForTests();
    fetchSpy = jest.fn().mockResolvedValue({ status: 404 });
    global.fetch = fetchSpy as unknown as typeof fetch;
  });

  afterEach(() => {
    resetCommunityAvailabilityForTests();
    jest.useRealTimers();
  });

  it('résultat récent : aucune nouvelle requête (pas d’erreur console à chaque visite)', () => {
    localStorage.setItem(KEY, JSON.stringify({ value: 'unavailable', at: Date.now() - 1_000 }));
    expect(getCommunityAvailability()).toBe('unavailable');
    ensureCommunityProbe();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ouverture récente : une fermeture mémorisée depuis plus d’une minute est recontrôlée', async () => {
    localStorage.setItem(KEY, JSON.stringify({ value: 'unavailable', at: Date.now() - UNAVAILABLE_CACHE_TTL_MS - 1 }));
    fetchSpy.mockResolvedValue({ status: 401 });
    expect(getCommunityAvailability()).toBe('unknown');
    ensureCommunityProbe();
    await waitForProbe();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(getCommunityAvailability()).toBe('available');
  });

  it('une communauté ouverte conserve son cache positif de douze heures', () => {
    localStorage.setItem(KEY, JSON.stringify({ value: 'available', at: Date.now() - AVAILABILITY_CACHE_TTL_MS + 1_000 }));
    expect(getCommunityAvailability()).toBe('available');
    ensureCommunityProbe();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('un onglet ouvert détecte une activation après une minute et arrête sa sonde au démontage', async () => {
    jest.useFakeTimers();
    const intervalSpy = jest.spyOn(window, 'setInterval');
    const clearIntervalSpy = jest.spyOn(window, 'clearInterval');
    localStorage.setItem(KEY, JSON.stringify({ value: 'unavailable', at: Date.now() }));
    fetchSpy.mockResolvedValue({ status: 401 });
    const listener = jest.fn();
    const unsubscribe = subscribeCommunityAvailability(listener);
    expect(fetchSpy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(UNAVAILABLE_CACHE_TTL_MS);
    await waitForProbe();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(getCommunityAvailability()).toBe('available');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    expect(clearIntervalSpy).toHaveBeenCalledWith(intervalSpy.mock.results[0].value);
    intervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });

  it('le retour dans un onglet recontrôle une fermeture expirée', async () => {
    jest.useFakeTimers();
    localStorage.setItem(KEY, JSON.stringify({ value: 'unavailable', at: Date.now() }));
    fetchSpy.mockResolvedValue({ status: 401 });
    const unsubscribe = subscribeCommunityAvailability(jest.fn());
    jest.setSystemTime(Date.now() + UNAVAILABLE_CACHE_TTL_MS);
    window.dispatchEvent(new Event('focus'));
    await waitForProbe();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(getCommunityAvailability()).toBe('available');
    unsubscribe();
  });

  it('résultat expiré ou illisible : nouvelle sonde, puis mémorisée', async () => {
    localStorage.setItem(KEY, JSON.stringify({ value: 'unavailable', at: Date.now() - AVAILABILITY_CACHE_TTL_MS - 1 }));
    ensureCommunityProbe();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await waitForProbe();
    expect(JSON.parse(localStorage.getItem(KEY) as string)).toMatchObject({ value: 'unavailable' });

    resetCommunityAvailabilityForTests();
    localStorage.setItem(KEY, 'pas du JSON');
    ensureCommunityProbe();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

/** Laisse la promesse de la sonde se résoudre. */
async function waitForProbe() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}
