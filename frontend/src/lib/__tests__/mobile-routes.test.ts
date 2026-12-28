/**
 * Les liens du site s'ouvrent dans l'app : chaque page de `src/app/[locale]` est soit connue de l'app
 * (lien entrant ET amorce de l'export), soit déclarée ici comme restant dans le navigateur.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DYNAMIC_ROUTES, bootstrapScript } from '../../../scripts/mobile-bootstrap.mjs';
import { routing } from '../../../i18n/routing';
import { APP_LINK_PATHS, androidPathData } from '../app-links';
import { mapWebUrlToAppRoute } from '../deep-links';

const ROOT = path.resolve(__dirname, '../../..');
const PAGES = path.join(ROOT, 'src/app/[locale]');
const OVERLAYS = path.join(ROOT, 'mobile/app/[locale]');

/** Pages du site que l'app n'ouvre pas : accueil du site, pages légales, repli hors ligne du navigateur. */
const BROWSER_ONLY = [
  '/',
  '/accessibilite',
  '/cgu',
  '/confidentialite',
  '/hors-ligne',
  '/mentions-legales',
  '/sources-et-licences',
  '/sources-et-licences/photos-du-quiz',
  '/suppression-compte',
  '/transparency',
];

function pagesOf(dir: string): string[] {
  return (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((file) => path.basename(file) === 'page.tsx')
    .map((file) => `/${path.dirname(file).split(path.sep).filter((s) => s !== '.' && !/^\(.*\)$/.test(s)).join('/')}`)
    .sort();
}

const webPages = pagesOf(PAGES);
const appPages = webPages.filter((page) => !BROWSER_ONLY.includes(page));
const exportedRoutes = [...new Set([...webPages, ...pagesOf(OVERLAYS)])]
  .filter((page) => !page.includes('['))
  .map((page) => (page === '/' ? '/' : `${page}/`));

/** URL demandée par l'amorce pour une adresse ouverte dans la WebView. */
function boot(url: string, { stored, theme, languages = ['fr-FR'] }: { stored?: string; theme?: string; languages?: string[] } = {}): string {
  const { pathname, search, hash } = new URL(url, 'https://localhost');
  const replace = jest.fn();
  const script = bootstrapScript({ locales: [...routing.locales], defaultLocale: routing.defaultLocale, routes: exportedRoutes });
  new Function('location', 'localStorage', 'navigator', script)(
    { pathname, search, hash, replace },
    { getItem: (key: string) => key === 'captivia.theme' ? theme ?? null : stored ?? null },
    { languages },
  );
  expect(replace).toHaveBeenCalledTimes(1);
  return replace.mock.calls[0][0] as string;
}

const sample = (page: string) => page.replace(/\[[^\]]+\]/g, 'abc1');

it('la liste des pages laissées au navigateur ne contient que des pages existantes', () => {
  expect(BROWSER_ONLY.filter((page) => !webPages.includes(page))).toEqual([]);
  expect(appPages.length).toBeGreaterThan(25);
});

/** Anciennes adresses : la page ne fait que renvoyer, l'app ouvre directement la nouvelle. */
const REPLACED: Record<string, string> = {
  '/agenda/calendrier': '/fr/agenda/?vue=mois',
  '/parametres/notifications/avance': '/fr/parametres/notifications/',
  '/parametres/grade/rapports': '/fr/parametres/grade/',
};

it.each(appPages.filter((page) => !page.includes('[')))('%s s’ouvre telle quelle dans l’app', (page) => {
  const query = ['/reset-password', '/verifier-email', '/confirmer-adresse'].includes(page) ? '?token=t0k' : '';
  expect(mapWebUrlToAppRoute(`https://captivia.net${page}${query}`)).toBe(REPLACED[page] ?? `/fr${page}/${query}`);
  expect(boot(`/de${page}${query}`)).toBe(`/de${page}/index.html${query}`);
});

it.each(appPages.filter((page) => page.includes('[')))('%s s’ouvre par sa route à query', (page) => {
  const route = mapWebUrlToAppRoute(`https://captivia.net/en${sample(page)}`)!;
  expect(route).toMatch(/^\/en\/.+\/\?(id|slug|handle)=abc1$/);
  // Même page depuis l'amorce (rechargement, navigation dure), et cette page est bien exportée.
  expect(boot(`/en${sample(page)}`)).toBe(route.replace('/?', '/index.html?'));
  expect(exportedRoutes).toContain(route.replace(/^\/en/, '').replace(/\?.*/, ''));
});

it('amorce : accueil de l’app au lancement et pour une page inconnue, langue mémorisée puis du téléphone', () => {
  expect(boot('/')).toBe('/fr/mes-animaux/index.html');
  expect(boot('/', { languages: ['ja-JP', 'pt-BR'] })).toBe('/pt/mes-animaux/index.html');
  expect(boot('/', { stored: 'it', languages: ['de'] })).toBe('/it/mes-animaux/index.html');
  expect(boot('/en/inconnue/x')).toBe('/en/mes-animaux/index.html');
  expect(boot('/mes-animaux/abc1/carnet?x=1#sante')).toBe('/fr/mes-animaux/carnet/index.html?x=1&id=abc1#sante');
});

it.each(['light', 'natural', 'dark'])('amorce native : conserve la palette %s', (theme) => {
  boot('/', { theme });
  expect(document.documentElement.dataset.theme).toBe(theme);
});

it('chaque route à query de l’amorce est unique', () => {
  expect(new Set(DYNAMIC_ROUTES.map(([pattern]) => pattern)).size).toBe(DYNAMIC_ROUTES.length);
});

it('chaque chemin confié à l’app par le système mène à une vraie page', () => {
  const home = '/fr/mes-animaux/';
  for (const linkPath of APP_LINK_PATHS) {
    if (linkPath === '/mes-animaux') continue;
    const concrete = linkPath
      .replace(/^\/communaute\/\*$/, '/communaute/regles')
      .replace(/^\/agenda\/\*$/, '/agenda/calendrier')
      .replace('*', 'abc1');
    expect([linkPath, mapWebUrlToAppRoute(`https://captivia.net${concrete}`)]).not.toEqual([linkPath, home]);
  }
});

it('les pages laissées au navigateur ne sont captées par aucun chemin', () => {
  const captured = BROWSER_ONLY.filter((page) =>
    APP_LINK_PATHS.some((link) => (link.endsWith('/*') ? page.startsWith(link.slice(0, -1)) : page === link)),
  );
  expect(captured).toEqual([]);
});

describe('AndroidManifest', () => {
  const manifest = fs.readFileSync(path.join(ROOT, 'mobile/android/app/src/main/AndroidManifest.xml'), 'utf8');
  const filter = manifest.match(/<intent-filter android:autoVerify="true">[\s\S]*?<\/intent-filter>/)?.[0] ?? '';

  it('déclare exactement les chemins de APP_LINK_PATHS', () => {
    const declared = filter.match(/<data android:path\w*="[^"]+" \/>/g) ?? [];
    expect(declared).toEqual(androidPathData());
  });

  it('déclare le domaine de production et l’adresse Netlify', () => {
    const hosts = [...filter.matchAll(/android:host="([^"]+)"/g)].map((m) => m[1]);
    expect(hosts).toEqual(['captivia.net']);
  });
});

it('docs/MOBILE.md § 8 cite chaque chemin confié à l’app', () => {
  const doc = fs.readFileSync(path.join(ROOT, '../docs/MOBILE.md'), 'utf8');
  const section = doc.slice(doc.indexOf('\n## 8.'), doc.indexOf('\n## 9.'));
  expect(APP_LINK_PATHS.filter((linkPath) => !section.includes(`\`${linkPath}\``))).toEqual([]);
});
