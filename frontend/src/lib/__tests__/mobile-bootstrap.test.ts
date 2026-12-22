/** Amorce de l'app native (scripts/build-mobile.mjs) : où mène chaque adresse de démarrage. */
import { execFileSync } from 'child_process';
import { join } from 'path';

const HTML = execFileSync(
  process.execPath,
  [
    '-e',
    `import('${join(process.cwd(), 'scripts/build-mobile.mjs')}').then(({ bootstrapHtml }) => process.stdout.write(bootstrapHtml({
      locales: ['fr', 'en', 'de'], defaultLocale: 'fr', cspFor: () => '',
      routes: ['/', '/agenda/', '/mes-animaux/', '/mes-animaux/detail/'],
    })))`,
  ],
  { encoding: 'utf8' },
);

function open(pathname: string, { search = '', saved = null as string | null, languages = ['fr-FR'] } = {}) {
  const replace = jest.fn();
  const script = /<script>([\s\S]*)<\/script>/.exec(HTML)![1];
  new Function('location', 'localStorage', 'navigator', script)({ pathname, search, hash: '', replace }, { getItem: () => saved }, { languages });
  return replace.mock.calls[0][0];
}

it('l’app s’ouvre sur « Aujourd’hui », dans la langue choisie ou celle du téléphone', () => {
  expect(open('/')).toBe('/fr/mes-animaux/index.html');
  expect(open('/', { languages: ['de-AT'] })).toBe('/de/mes-animaux/index.html');
  expect(open('/en/')).toBe('/en/mes-animaux/index.html');
  expect(open('/', { saved: 'en' })).toBe('/en/mes-animaux/index.html');
});

it('une adresse inconnue y mène aussi, une route connue garde sa page', () => {
  expect(open('/fr/magasin-disparu')).toBe('/fr/mes-animaux/index.html');
  expect(open('/fr/agenda')).toBe('/fr/agenda/index.html');
  expect(open('/fr/mes-animaux/abc')).toBe('/fr/mes-animaux/detail/index.html?id=abc');
});
