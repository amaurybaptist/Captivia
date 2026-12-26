/**
 * @jest-environment node
 */
/** Pages hors ligne du service worker (public/sw.js), exécuté avec un Cache Storage en mémoire. */
import { readFileSync } from 'fs';
import { join } from 'path';
import { runInNewContext } from 'vm';

const ORIGIN = 'https://captivia.example';
const SOURCE = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');
const CSP = "default-src 'self'";

type Handler = (event: unknown) => void;
const urlOf = (request: string | Request) => new URL(typeof request === 'string' ? request : request.url, ORIGIN).href;

class MemoryCache {
  store = new Map<string, Response>();
  match = async (request: string | Request) => this.store.get(urlOf(request))?.clone();
  put = async (request: string | Request, response: Response) => void this.store.set(urlOf(request), response);
  delete = async (request: string | Request) => this.store.delete(urlOf(request));
  keys = async () => [...this.store.keys()].map((url) => new Request(url));
}

function load({ search = '', source = SOURCE } = {}) {
  const handlers: Record<string, Handler> = {};
  const stores = new Map<string, MemoryCache>();
  const caches = {
    open: async (name: string) => stores.get(name) ?? stores.set(name, new MemoryCache()).get(name)!,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  const fetchMock = jest.fn();
  const self = {
    location: new URL(`/sw.js${search}`, ORIGIN),
    addEventListener: (kind: string, handler: Handler) => (handlers[kind] = handler),
    registration: { navigationPreload: { enable: jest.fn().mockResolvedValue(undefined), disable: jest.fn().mockResolvedValue(undefined) } },
    clients: { claim: jest.fn().mockResolvedValue(undefined) },
    skipWaiting: jest.fn(),
  };
  runInNewContext(source, { self, caches, fetch: fetchMock, URL, Request, Response, Headers, Set, Promise, Date, setTimeout, clearTimeout, console });

  const waits: Promise<unknown>[] = [];
  const dispatch = (kind: string, event: object) => {
    let answer: Promise<Response> | undefined;
    handlers[kind]?.({ waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => (answer = p), ...event });
    return answer;
  };
  const settle = async () => {
    for (let i = 0; i < waits.length; i += 1) await waits[i];
  };
  const navigate = (path: string) =>
    dispatch('fetch', { request: { url: ORIGIN + path, method: 'GET', mode: 'navigate', headers: new Headers() }, preloadResponse: Promise.resolve(undefined) });
  const get = (url: string, headers = {}) => dispatch('fetch', { request: Object.assign(new Request(url, { headers })), preloadResponse: undefined });
  return { handlers, stores, fetchMock, dispatch, settle, navigate, get };
}

const html = (body: string) =>
  new Response(`<html><script src="/_next/static/chunks/app.js"></script>${body}</html>`, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP },
  });

/** Site en ligne : pages HTML et fichiers versionnés. */
function online(sw: ReturnType<typeof load>, body = 'page') {
  sw.fetchMock.mockImplementation(async (request: string | Request | { url: string }) => {
    const url = typeof request === 'string' ? request : request.url;
    return url.includes('/_next/') ? new Response('js') : html(body);
  });
}
const offline = (sw: ReturnType<typeof load>) => sw.fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

it('une page de l’app déjà ouverte se relit sans réseau, avec ses scripts et sa CSP', async () => {
  const sw = load();
  online(sw, 'agenda');
  await sw.navigate('/de/agenda?animal=3');
  await sw.settle();
  offline(sw);
  const page = await sw.navigate('/de/agenda');
  expect(await page!.text()).toContain('agenda');
  expect(page!.headers.get('content-security-policy')).toBe(CSP);
  expect(await (await sw.get(`${ORIGIN}/_next/static/chunks/app.js`))!.text()).toBe('js');
});

it('le symbole de marque reste disponible hors ligne dans les deux tailles', async () => {
  const sw = load();
  online(sw);
  await sw.navigate('/agenda');
  await sw.settle();
  offline(sw);
  for (const logo of ['captivia-mark.svg', 'captivia-mark-small.svg']) {
    const response = await sw.get(`${ORIGIN}/brand/${logo}`);
    expect(response).toBeDefined();
    expect((await response!)?.ok).toBe(true);
  }
  await sw.settle();
});

it('les trois jeux, dont le jeu des habitats, qui ne demande rien au serveur, est gardé ; l’accueil du quiz non', async () => {
  const sw = load();
  online(sw);
  await sw.navigate('/jeu/habitat?partie=jour');
  await sw.navigate('/jeu/dangers');
  await sw.navigate('/jeu/qui-suis-je?partie=libre');
  await sw.navigate('/jeu');
  await sw.settle();
  expect([...sw.stores.get('captivia-pages-v1')!.store.keys()]).toEqual([`${ORIGIN}/jeu/habitat`, `${ORIGIN}/jeu/dangers`, `${ORIGIN}/jeu/qui-suis-je`]);
});

it('en ligne, la page vient du réseau, jamais de la copie', async () => {
  const sw = load();
  online(sw, 'ancienne');
  await sw.navigate('/mes-animaux');
  await sw.settle();
  online(sw, 'nouvelle');
  expect(await (await sw.navigate('/mes-animaux'))!.text()).toContain('nouvelle');
});

it('réseau trop lent : la copie s’affiche après quatre secondes', async () => {
  jest.useFakeTimers();
  try {
    const sw = load();
    online(sw, 'copie');
    await sw.navigate('/agenda');
    await sw.settle();
    sw.fetchMock.mockReturnValue(new Promise(() => undefined));
    const answer = sw.navigate('/agenda');
    await jest.advanceTimersByTimeAsync(4000);
    expect(await (await answer)!.text()).toContain('copie');
  } finally {
    jest.useRealTimers();
  }
});

it.each(['/animal-public/kaa', '/reset-password?token=secret', '/verifier-email?token=secret', '/confirmer-adresse?token=secret', '/'])('ne conserve pas %s', async (path) => {
  const sw = load();
  online(sw);
  await sw.navigate(path);
  await sw.settle();
  expect([...(sw.stores.get('captivia-pages-v1')?.store.keys() ?? [])]).toEqual([]);
});

it('ne touche ni à l’API, ni aux écritures, ni aux flux internes', () => {
  const sw = load();
  expect(sw.get('https://api.captivia.example/users/me/animals')).toBeUndefined();
  expect(sw.get(`${ORIGIN}/agenda?_rsc=abc`, { rsc: '1' })).toBeUndefined();
  expect(sw.dispatch('fetch', { request: new Request(`${ORIGIN}/agenda`, { method: 'POST' }) })).toBeUndefined();
});

it('une page jamais ouverte mène à la page « hors ligne », dans la langue et avec l’adresse demandée', async () => {
  const sw = load();
  online(sw);
  sw.dispatch('message', { data: { type: 'captivia:keep-pages', pages: ['/es/hors-ligne', '/reset-password'] } });
  await sw.settle();
  expect([...sw.stores.get('captivia-pages-v1')!.store.keys()]).toEqual([`${ORIGIN}/es/hors-ligne`]);
  expect(sw.fetchMock).toHaveBeenCalledWith(`${ORIGIN}/es/hors-ligne`, expect.objectContaining({ headers: expect.objectContaining({ 'accept-language': 'es' }) }));
  offline(sw);
  // `Response.redirect` n'accepte qu'une adresse absolue hors navigateur : la réponse suffit.
  const redirect = jest.spyOn(Response, 'redirect').mockImplementation((url) => new Response(String(url)));
  const answer = await sw.navigate('/es/species/12?onglet=soins');
  expect(await answer!.text()).toBe('/es/hors-ligne?from=%2Fes%2Fspecies%2F12%3Fonglet%3Dsoins');
  redirect.mockRestore();
});

it('garde aussi les morceaux chargés à la demande, absents du HTML', async () => {
  const sw = load();
  online(sw);
  sw.dispatch('message', { data: { type: 'captivia:keep-pages', pages: [], assets: ['/_next/static/chunks/section.js', '/autre.js'] } });
  await sw.settle();
  expect([...sw.stores.get('captivia-assets-v1')!.store.keys()]).toEqual([`${ORIGIN}/_next/static/chunks/section.js`]);
});

it('la nouvelle version efface les caches de l’ancienne, et seulement les siens', async () => {
  const sw = load();
  for (const name of ['captivia-pages-v0', 'captivia-assets-v0', 'captivia-pages-v1', 'autre']) sw.stores.set(name, new MemoryCache());
  sw.dispatch('activate', {});
  await sw.settle();
  expect([...sw.stores.keys()]).toEqual(['captivia-pages-v1', 'autre']);
});

it('coupe-circuit et développement : plus d’interception, caches effacés', async () => {
  for (const sw of [load({ search: '?dev' }), load({ source: SOURCE.replace('OFFLINE_ENABLED = true', 'OFFLINE_ENABLED = false') })]) {
    sw.stores.set('captivia-pages-v1', new MemoryCache());
    expect(sw.handlers.fetch).toBeUndefined();
    sw.dispatch('activate', {});
    await sw.settle();
    expect(sw.stores.size).toBe(0);
  }
});

it('garde quarante pages au plus, sans perdre la page « hors ligne »', async () => {
  const sw = load();
  online(sw);
  await sw.navigate('/hors-ligne');
  for (let id = 0; id < 45; id += 1) {
    await sw.navigate(`/species/${id}`);
    await sw.settle();
  }
  const kept = [...sw.stores.get('captivia-pages-v1')!.store.keys()];
  expect(kept).toHaveLength(41);
  expect(kept).toContain(`${ORIGIN}/hors-ligne`);
  expect(kept).toContain(`${ORIGIN}/species/44`);
});
