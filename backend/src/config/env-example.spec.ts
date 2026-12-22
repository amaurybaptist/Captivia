import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { envValidationSchema } from './env.validation';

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

/** Sans objet sur Render : développement, tests, ou service qui n'y existe pas. */
const NOT_ON_RENDER = new Set([
  'PORT',
  'GIT_SHA',
  'NOTIFICATIONS_SCHEDULER_ENABLED',
  'MEDIA_LOCAL_DIR',
]);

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

  it('render.yaml cite toute variable utile en production, sans second blueprint', () => {
    const blueprint = readFileSync(join(ROOT, 'render.yaml'), 'utf8');
    const keys = new Set(
      [...blueprint.matchAll(/^ {6}- key: ([A-Z][A-Z0-9_]+)$/gm)].map(
        (match) => match[1],
      ),
    );
    const expected = [...example].filter(
      (name) =>
        !NOT_ON_RENDER.has(name) &&
        !/^(REDIS_(?!ENABLED)|MEMCACHED_|CACHE_TTL)/.test(name),
    );
    expect(expected.filter((name) => !keys.has(name)).sort()).toEqual([]);
    expect(
      readdirSync(ROOT).filter((name) => /^render.*\.ya?ml$/.test(name)),
    ).toEqual(['render.yaml']);
  });

  it('render.yaml ne contient aucun secret et ne régénère jamais une valeur', () => {
    const blueprint = readFileSync(join(ROOT, 'render.yaml'), 'utf8');
    expect(blueprint).not.toMatch(/^\s*generateValue:/m);
    const secret =
      /- key: (\w*(?:SECRET|PASS|PRIVATE|TOKEN|API_KEY|DATABASE_URL|ACCOUNT_JSON)\w*)\n\s+value:/;
    expect(blueprint.match(secret)?.[1]).toBeUndefined();
  });

  it.each([
    ['vide', ''],
    ['faite d’espaces', ' \n'],
  ])(
    'une variable facultative de render.yaml laissée %s n’empêche pas de démarrer',
    (_, blank) => {
      const blueprint = readFileSync(join(ROOT, 'render.yaml'), 'utf8');
      const required = {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        JWT_SECRET: 'k3Jf9sLq2Zx8Vb7Nm1Pw4Rt6Yu0Io5Ae3Dg7Hh9Jk2L',
        CORS_ORIGIN: 'https://captivia.example',
        FRONTEND_URL: 'https://captivia.example',
      };
      const optional = [...blueprint.matchAll(/- key: (\w+)\n\s+sync: false/g)]
        .map((match) => match[1])
        .filter((name) => !(name in required));
      expect(optional.length).toBeGreaterThan(30);

      const { error, value } = envValidationSchema.validate(
        {
          ...required,
          ...Object.fromEntries(optional.map((name) => [name, blank])),
        },
        { allowUnknown: true, abortEarly: false },
      ) as { error?: Error; value: Record<string, unknown> };
      expect(error?.message).toBeUndefined();
      expect(value).toMatchObject({
        GUEST_RETENTION_DAYS: 90,
        MAINTENANCE_ENABLED: 'true',
        COMMUNITY_ENABLED: 'false',
        MEDIA_DRIVER: 'local',
      });
    },
  );
});
