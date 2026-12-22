import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const BACKEND = join(__dirname, '..', '..');
const ROOT = join(BACKEND, '..');

/** Fournies par la plateforme, ou abandonnées et seulement signalées au démarrage. */
const NOT_DOCUMENTED = new Set([
  'RENDER_GIT_COMMIT',
  'OPERATOR_EMAIL',
  'OPERATOR_EMAILS',
]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

/** Variables lues par le code : `process.env.X`, `env.X` et `config.get('X')`. */
function readVariables(): Set<string> {
  const names = new Set<string>();
  const pattern =
    /\benv\.([A-Z][A-Z0-9_]+)|\.get(?:OrThrow)?(?:<[^>]*>)?\(\s*'([A-Z][A-Z0-9_]+)'/g;
  for (const file of sources(join(BACKEND, 'src'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(pattern)) {
      names.add(match[1] ?? match[2]);
    }
  }
  return names;
}

const declaredIn = (text: string) =>
  new Set(
    [...text.matchAll(/^#? ?([A-Z][A-Z0-9_]+)=/gm)].map((match) => match[1]),
  );

describe('variables d’environnement documentées', () => {
  const read = [...readVariables()].filter((name) => !NOT_DOCUMENTED.has(name));
  const example = declaredIn(
    readFileSync(join(BACKEND, '.env.example'), 'utf8'),
  );

  it('toute variable lue par le code figure dans backend/.env.example', () => {
    expect(read.length).toBeGreaterThan(40);
    expect(read.filter((name) => !example.has(name)).sort()).toEqual([]);
  });

  it('docker-compose.yml transmet au conteneur toute variable documentée', () => {
    const compose = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8');
    const backend = compose.slice(
      compose.indexOf('\n  backend:'),
      compose.indexOf('\n  frontend:'),
    );
    const passed = new Set(
      [...backend.matchAll(/^ {6}([A-Z][A-Z0-9_]+):/gm)].map(
        (match) => match[1],
      ),
    );
    expect([...example].filter((name) => !passed.has(name)).sort()).toEqual([]);
  });
});
