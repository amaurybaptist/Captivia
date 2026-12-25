/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const script = (name: string, args: string[], env: Record<string, string> = {}) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(process.cwd(), 'scripts', name), ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  return { status, output: stdout + stderr };
};
const temporary = () => mkdtempSync(path.join(tmpdir(), 'captivia-scripts-'));

describe('style:check', () => {
  const check = (text: string) => {
    const file = path.join(temporary(), 'Card.tsx');
    writeFileSync(file, `<div>\n${text}\n</div>\n`);
    return script('check-style.mjs', [file]);
  };

  it.each([
    'className="dark:bg-paper"',
    'className="hover:bg-red-500"',
    'className="text-white"',
    'className="bg-gradient-to-r"',
    'className="rounded-xl"',
    'className="shadow-lg"',
    'className="backdrop-blur-sm"',
    'className="uppercase"',
    'className="tracking-wider"',
    'color: var(--captivia-primary)',
  ])('refuse %s, avec sa ligne', (text) => {
    const { status, output } = check(text);
    expect(status).toBe(1);
    expect(output).toContain('Card.tsx:2');
  });

  it('accepte les jetons du système visuel', () => {
    expect(check('className="rounded-md bg-surface text-ink border-line"').status).toBe(0);
  });
});

describe('messages', () => {
  const LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'];
  const setup = () => {
    const folder = temporary();
    for (const locale of LOCALES) {
      writeFileSync(path.join(folder, `${locale}.json`), `${JSON.stringify({ store: { hello: `${locale} {name}` } }, null, 2)}\n`);
    }
    return {
      run: (...args: string[]) => script('messages.mjs', args, { MESSAGES_DIR: folder }),
      read: (locale: string) => readFileSync(path.join(folder, `${locale}.json`), 'utf8'),
    };
  };
  const six = (text: string) => LOCALES.flatMap((locale) => [`--${locale}`, `${locale} ${text}`]);

  it('ajoute un texte aux six langues, sans toucher au reste ni au format', () => {
    const { run, read } = setup();
    expect(run('add', 'store.delivery.note', ...six('{count, plural, one {# jour} other {# jours}}')).status).toBe(0);
    for (const locale of LOCALES) {
      const expected = { store: { hello: `${locale} {name}`, delivery: { note: `${locale} {count, plural, one {# jour} other {# jours}}` } } };
      expect(read(locale)).toBe(`${JSON.stringify(expected, null, 2)}\n`);
    }
    expect(run('check').status).toBe(0);
  });

  it.each([
    ['une langue absente', ['add', 'store.bye', ...six('ok').slice(2)], 'fr : texte absent'],
    ['une clé qui existe', ['add', 'store.hello', ...six('{name}')], 'existe déjà'],
    ['une variable renommée', ['set', 'store.hello', '--en', 'Hello {nom}'], 'variables « nom »'],
    ['une accolade oubliée', ['set', 'store.hello', '--de', 'Hallo {name'], 'de : texte illisible'],
    ['une langue inconnue', ['set', 'store.hello', '--nl', 'Hallo {name}'], 'Langue inconnue'],
    ['un groupe de textes', ['remove', 'store.hello.x'], "n'existe pas"],
  ])('refuse %s, sans rien écrire', (_, args, message) => {
    const { run, read } = setup();
    const before = LOCALES.map(read);
    const { status, output } = run(...args);
    expect(status).toBe(1);
    expect(output).toContain(message);
    expect(LOCALES.map(read)).toEqual(before);
  });

  it('modifie une seule langue, puis retire le texte et le groupe devenu vide', () => {
    const { run, read } = setup();
    run('add', 'store.delivery.note', ...six('ok'));
    expect(run('set', 'store.delivery.note', '--pt', 'pronto').status).toBe(0);
    expect(JSON.parse(read('pt')).store.delivery.note).toBe('pronto');
    expect(run('remove', 'store.delivery.note').status).toBe(0);
    expect(JSON.parse(read('fr'))).toEqual({ store: { hello: 'fr {name}' } });
  });
});

// Une recette qui cite un fichier déplacé fait perdre plus de temps qu'elle n'en gagne.
describe('docs/AJOUTER.md', () => {
  const root = path.resolve(process.cwd(), '..');
  const text = readFileSync(path.join(root, 'docs/AJOUTER.md'), 'utf8');

  it('ne cite que des fichiers et dossiers qui existent', () => {
    const cited = [
      ...[...text.matchAll(/`((?:frontend|backend|docs|scripts|\.github)\/[^`<\s]+)`/g)].map((match) => path.join(root, match[1])),
      ...[...text.matchAll(/\]\(([^)#\s]+)[^)]*\)/g)].map((match) => path.join(root, 'docs', match[1])),
      ...[...text.matchAll(/(?:node|python3) (scripts\/[\w.-]+)/g)].map((match) => path.join(root, 'frontend', match[1])),
      ...[...text.matchAll(/`([\w-]+\.test\.tsx?)`/g)].map((match) => path.join(__dirname, match[1])),
    ];
    expect(cited.length).toBeGreaterThan(50);
    expect(cited.filter((file) => !existsSync(file))).toEqual([]);
  });

  it('ne donne que des commandes npm qui existent', () => {
    const scripts = ['package.json', 'frontend/package.json', 'backend/package.json'].flatMap((file) =>
      Object.keys((JSON.parse(readFileSync(path.join(root, file), 'utf8')) as { scripts: object }).scripts),
    );
    const cited = [...text.matchAll(/npm run ([\w:-]+)/g)].map((match) => match[1]);
    expect(cited.filter((name) => !scripts.includes(name))).toEqual([]);
  });
});
