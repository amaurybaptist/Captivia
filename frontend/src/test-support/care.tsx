/** Outils communs aux tests des soins : textes français réels, soin et agenda de démonstration. */
import { useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { act, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../messages/fr.json';
import type { AgendaItem, AgendaResponse } from '@/lib/agenda';

export const TODAY = '2026-12-22';
export const PARIS = 'Europe/Paris';

/** À employer avec `jest.unmock('next-intl')` : le test lit l'écran comme une personne, pluriels compris. */
export const withFrench = (children: ReactNode) => (
  <NextIntlClientProvider locale="fr" messages={messages} timeZone="UTC">
    {children}
  </NextIntlClientProvider>
);
export const renderFrench = (ui: ReactNode) => render(ui, { wrapper: ({ children }) => withFrench(children) });

export const careItem = (over: Partial<AgendaItem> = {}): AgendaItem => {
  const day = over.day ?? TODAY;
  const sourceId = over.sourceId ?? 'r1';
  const type = over.type ?? 'routine';
  const date = over.date ?? `${day}T07:00:00.000Z`;
  return {
    id: `${type}:${sourceId}:${date}`, date, day, allDay: false, type, animalId: 'a1', animalName: 'Kaa',
    title: 'Nourrissage', detail: null, status: 'pending', sourceId, ...over,
  };
};

export const agendaOf = (items: AgendaItem[], over: Partial<AgendaResponse> = {}): AgendaResponse => ({
  from: TODAY, to: TODAY, today: TODAY, timeZone: PARIS, generatedAt: `${TODAY}T06:00:00.000Z`, truncated: false,
  items, missed: [], ...over,
});

/** Remplace `@/i18n/navigation` : un lien ordinaire et un routeur observable. */
const IDLE_ROUTER = { push: () => undefined, replace: () => undefined };
export const navigationMock = (router: () => object = () => IDLE_ROUTER, pathname = '/agenda') => ({
  __esModule: true,
  useRouter: () => router(),
  usePathname: () => pathname,
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
});

/** Laisse passer les promesses en attente. */
export const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));

export const jsonResponse = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

/** Promesse que le test règle quand il veut. */
export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** `useSearchParams` qui suit l'adresse, comme Next après un `history.replaceState`. */
export function searchParamsMock() {
  const listeners = new Set<() => void>();
  const replaceState = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args) => {
    replaceState(...args);
    // Next diffuse la nouvelle adresse juste après, pas pendant l'appel.
    queueMicrotask(() => act(() => listeners.forEach((listener) => listener())));
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return function useSearchParams() {
    const search = useSyncExternalStore(subscribe, () => window.location.search);
    return useMemo(() => new URLSearchParams(search), [search]);
  };
}

type Reply = unknown | ((call: { url: URL; body: unknown }) => unknown);
export interface ApiCall {
  method: string;
  path: string;
  url: URL;
  body: unknown;
}

/**
 * API de démonstration posée sur `fetch` : « GET /users/me/agenda » → réponse, ou fonction. Une
 * réponse peut être un `jsonResponse(…, 500)`. Une route inconnue répond 404.
 */
export function fakeApi(routes: Record<string, Reply>) {
  const calls: ApiCall[] = [];
  const fetchMock = global.fetch as unknown as { mockImplementation: (reply: (input: string, init?: RequestInit) => Promise<unknown>) => void };
  fetchMock.mockImplementation(async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path: url.pathname, url, body });
    const key = `${method} ${url.pathname}`;
    if (!(key in routes)) return jsonResponse({}, 404);
    const route = routes[key];
    const reply = await (typeof route === 'function' ? (route as (call: object) => unknown)({ url, body }) : route);
    return reply && typeof reply === 'object' && 'ok' in reply && 'json' in reply ? reply : jsonResponse(reply);
  });
  return {
    routes,
    calls,
    writes: () => calls.filter(({ method }) => method !== 'GET').map(({ method, path, body }) => ({ method, path, body })),
  };
}
