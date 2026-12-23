/** public/app-launch.js : l'app installée démarre sur « Aujourd'hui », l'onglet du navigateur garde l'accueil. */
import { readFileSync } from 'fs';
import { join } from 'path';

const SOURCE = readFileSync(join(process.cwd(), 'public/app-launch.js'), 'utf8');

function launch(pathname: string, { standalone = true, launched = false } = {}) {
  const replace = jest.fn();
  const held = new Map<string, string>(launched ? [['captivia.launched', '1']] : []);
  const listeners: Record<string, (event: Event) => void> = {};
  const win: Record<string, unknown> = {
    matchMedia: () => ({ matches: standalone }),
    addEventListener: (kind: string, listener: (event: Event) => void) => (listeners[kind] = listener),
    dispatchEvent: jest.fn(),
  };
  const storage = { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => held.set(key, value) };
  new Function('window', 'navigator', 'sessionStorage', 'location', SOURCE)(win, {}, storage, { pathname, replace });
  return { replace, listeners, win };
}

it.each([
  ['/', '/mes-animaux'],
  ['/de', '/de/mes-animaux'],
  ['/pt/', '/pt/mes-animaux'],
])('app installée ouverte sur %s : %s', (from, to) => expect(launch(from).replace).toHaveBeenCalledWith(to));

it('un raccourci ou un lien garde sa page', () => expect(launch('/agenda').replace).not.toHaveBeenCalled());
it('dans un onglet, la page d’accueil reste la page d’accueil', () => expect(launch('/', { standalone: false }).replace).not.toHaveBeenCalled());
it('une fois l’app ouverte, l’accueil redevient accessible', () => expect(launch('/', { launched: true }).replace).not.toHaveBeenCalled());

it('retient la proposition d’installation du navigateur, puis l’oublie une fois l’app installée', () => {
  const { listeners, win } = launch('/', { standalone: false });
  const event = { preventDefault: jest.fn() } as unknown as Event;
  listeners.beforeinstallprompt(event);
  expect(event.preventDefault).toHaveBeenCalled();
  expect(win.captiviaInstallPrompt).toBe(event);
  listeners.appinstalled({} as Event);
  expect(win.captiviaInstallPrompt).toBeNull();
});
