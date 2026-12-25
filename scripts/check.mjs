#!/usr/bin/env node
/**
 * Lance en local les contrôles de la CI utiles à vos modifications, avec les mêmes réglages.
 *
 *   npm run check              tout ce que la CI bloquerait sur les parties modifiées
 *   npm run check:fast         types, lint, style et tests unitaires : pendant le travail
 *   npm run check -- --all     toutes les parties, modifiées ou non
 *   npm run check -- --list    dit ce qui serait lancé, sans rien lancer
 *   --base <branche>           comparaison à autre chose que origin/main
 *
 * Les parties viennent des filtres du job `changes` de .github/workflows/ci.yml : une seule liste.
 * Un contrôle raté n'arrête pas les autres ; sa sortie complète est gardée dans un fichier.
 *
 * Tests du serveur : une base PostgreSQL jetable sur cette machine, celle de la CI par défaut
 * (`CI_DATABASE` ci-dessous). Autre utilisateur ou autre port : CHECK_DATABASE_URL.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARTS = ['scripts', 'backend', 'frontend'];
const TITLES = { scripts: 'Scripts', backend: 'Serveur', frontend: 'Site et application' };

/** Nom exigé : certaines suites refusent toute autre base, pour ne jamais écrire dans une vraie. */
const DATABASE_NAME = 'captivia_ci_test';
export const CI_DATABASE = `postgresql://user:password@localhost:5432/${DATABASE_NAME}?schema=public`;
const DATABASE_HELP = [
  'Démarrer la base jetable de la CI, puis relancer :',
  `  docker run -d --rm --name captivia-check -p 5432:5432 -e POSTGRES_USER=user -e POSTGRES_PASSWORD=password -e POSTGRES_DB=${DATABASE_NAME} postgres:17-alpine`,
].join('\n');

/** Tests rangés avec les unitaires qui écrivent dans la base : laissés au contrôle complet. */
export const DATABASE_SPECS = ['notifications-scheduler.service.spec.ts'];

/** Adresse des API simulées (frontend/e2e/support/mock-api.ts), écrite dans le build. */
const MOCK_API = 'http://127.0.0.1:4010';

/** Filtres du job `changes` : `{ backend: ['backend/**', …], … }`. */
export function readFilters(workflow) {
  const block = workflow.match(/^( +)filters: \|\n((?:\1 +.*\n)+)/m)?.[2] ?? '';
  const filters = {};
  let part;
  for (const line of block.split('\n')) {
    const name = line.match(/^\s+(\w+):$/)?.[1];
    const pattern = line.match(/^\s+- '([^']+)'$/)?.[1];
    if (name) filters[(part = name)] = [];
    else if (pattern) filters[part].push(pattern);
  }
  return filters;
}

const matches = (file, pattern) => (pattern.endsWith('/**') ? file.startsWith(pattern.slice(0, -2)) : file === pattern);

/** Mêmes exclusions que `paths-ignore` : un document seul ne lance rien. */
const isDocumentation = (file) => file.startsWith('docs/') || file.endsWith('.md') || file.startsWith('backend/prisma/enrichment/in/');

export function partsOf(files, filters) {
  if (files.every(isDocumentation)) return [];
  return PARTS.filter((part) => files.some((file) => filters[part].some((pattern) => matches(file, pattern))));
}

/** Seule une base jetable de cette machine est acceptée : les tests effacent et réécrivent tout. */
export function databaseProblem(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return "CHECK_DATABASE_URL n'est pas une adresse PostgreSQL.";
  }
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return 'La base des tests doit être sur cette machine.';
  if (url.pathname !== `/${DATABASE_NAME}`) return `La base des tests doit s'appeler ${DATABASE_NAME}.`;
  return null;
}

function reachable(raw) {
  const url = new URL(raw);
  return new Promise((resolve) => {
    const socket = createConnection({ host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port || 5432), timeout: 2_000 });
    const end = (answer) => () => (socket.destroy(), resolve(answer));
    socket.on('connect', end(true)).on('error', end(false)).on('timeout', end(false));
  });
}

/**
 * Étapes d'une partie. Celles d'un même groupe tournent ensemble, les groupes se suivent :
 * les types avant le build, et Jest avant lui aussi (`.next/` contient des doublons de modules).
 */
export function stepsOf(part, { fast = false, database = CI_DATABASE } = {}) {
  if (part === 'scripts') {
    return [
      [
        { name: 'ShellCheck', run: 'shellcheck -x scripts/*.sh scripts/lib/*.sh scripts/ci/*.sh', needs: 'shellcheck' },
        { name: 'Tests des scripts', run: 'node --test scripts/*.test.mjs scripts/ci/*.test.mjs' },
      ],
    ];
  }
  if (part === 'backend') {
    const env = {
      CI: 'true',
      DATABASE_URL: database,
      JWT_SECRET: 'ci-test-secret-at-least-16-chars-long',
      NOTIFICATIONS_SCHEDULER_ENABLED: 'false',
      REDIS_ENABLED: 'false',
    };
    const step = (name, run) => ({ name, run, cwd: 'backend', env });
    const checks = [step('Serveur : types', 'npx tsc --noEmit'), step('Serveur : lint', 'npm run lint:check')];
    if (fast) return [[step('Serveur : client Prisma', 'npx prisma generate')], checks, [step('Serveur : tests unitaires', `npm run test:unit -- --testPathIgnorePatterns ${DATABASE_SPECS.join(' ')}`)]];
    return [
      [step('Serveur : build', 'npm run build')],
      [...checks, step('Serveur : migrations et catalogue', 'npx prisma migrate deploy && npx prisma db seed')],
      [step('Serveur : schéma et migrations sans écart', 'npm run db:drift')],
      [step('Serveur : tests, unitaires et de bout en bout', 'npm test -- --runInBand')],
    ];
  }
  const step = (name, run, more = {}) => ({ name, run, cwd: 'frontend', ...more });
  const mock = { env: { NEXT_PUBLIC_API_URL: MOCK_API } };
  const quick = [
    [
      step('Site : types', 'npx tsc --noEmit'),
      step('Site : lint', 'npx eslint "src/**/*.{ts,tsx}" "e2e/**/*.ts" "mobile/**/*.tsx" --no-fix'),
      step('Site : style', 'npm run style:check'),
    ],
    [step('Site : tests', 'npm test -- --ci')],
  ];
  if (fast) return quick;
  return [
    ...quick,
    [step('Site : build', 'npm run build', mock)],
    [step('Site : poids des pages', 'npm run budget:check')],
    [step('Site : parcours dans le navigateur', 'npx playwright test --project=smoke --project=smoke-mobile', { env: { CI: 'true' } })],
    [step('Application : export mobile', 'npm run build:mobile')],
  ];
}

function changedFiles(base) {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
  let since;
  try {
    since = execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    throw new Error(`Branche « ${base} » introuvable : git fetch origin main, ou --base <branche>.`);
  }
  // `--no-renames` : un fichier déplacé compte pour son ancien et son nouveau dossier.
  return [...new Set([...git('diff', '--name-only', '--no-renames', '-z', since), ...git('ls-files', '-o', '--exclude-standard', '-z')])];
}

const seconds = (since) => `${Math.round((Date.now() - since) / 1000)} s`;

function runStep(step, logs) {
  const started = Date.now();
  const log = path.join(logs, `${step.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-zA-Z]+/g, '-').toLowerCase()}.log`);
  return new Promise((resolve) => {
    const out = createWriteStream(log);
    const tail = [];
    const child = spawn(step.run, {
      cwd: path.join(ROOT, step.cwd ?? '.'),
      env: { ...process.env, ...step.env },
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const keep = (data) => {
      out.write(data);
      tail.push(data);
      if (tail.length > 200) tail.shift();
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('close', (code) => {
      out.end();
      const passed = code === 0;
      console.log(`${passed ? 'OK    ' : 'ÉCHEC '} ${step.name} (${seconds(started)})`);
      if (!passed) {
        const text = Buffer.concat(tail).toString('utf8').trimEnd().split('\n').slice(-40).join('\n');
        console.log(`\n${text}\n\nSortie complète : ${log}\nÀ relancer seul : ${step.cwd ? `cd ${step.cwd} && ` : ''}${step.run}\n`);
      }
      resolve({ name: step.name, passed });
    });
  });
}

const has = (command) => {
  try {
    execFileSync(command, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

export function parseArguments(args) {
  const options = { fast: false, all: false, list: false, base: 'origin/main' };
  for (let i = 0; i < args.length; i += 1) {
    const name = args[i].replace(/^--/, '');
    if (name === 'base' && args[i + 1]) options.base = args[(i += 1)];
    else if (['fast', 'all', 'list'].includes(name) && args[i].startsWith('--')) options[name] = true;
    else throw new Error(`Option inconnue : ${args[i]}. Voir l'en-tête de scripts/check.mjs.`);
  }
  return options;
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const filters = readFilters(readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'));
  const parts = options.all ? PARTS : partsOf(changedFiles(options.base), filters);
  if (parts.length === 0) {
    console.log(`Rien à contrôler : aucune modification hors documentation depuis ${options.base}.`);
    return;
  }
  const database = process.env.CHECK_DATABASE_URL || CI_DATABASE;
  const plan = parts.map((part) => ({ part, groups: stepsOf(part, { fast: options.fast, database }) }));
  if (options.list) {
    for (const { part, groups } of plan) console.log(`${TITLES[part]}\n${groups.flat().map((step) => `  ${step.name} : ${step.run}`).join('\n')}`);
    return;
  }

  const missing = parts.filter((part) => part !== 'scripts' && !existsSync(path.join(ROOT, part, 'node_modules')));
  if (missing.length > 0) throw new Error(`Dépendances absentes (${missing.join(', ')}) : npm run install:all.`);
  if (parts.includes('backend') && !options.fast) {
    const problem = databaseProblem(database);
    if (problem) throw new Error(problem);
    if (!(await reachable(database))) throw new Error(`Base de test injoignable.\n${DATABASE_HELP}`);
  }

  const logs = path.join(os.tmpdir(), 'captivia-check');
  mkdirSync(logs, { recursive: true });
  // Types d'un ancien build : tsc y signalerait des erreurs qui n'existent pas.
  if (parts.includes('frontend')) rmSync(path.join(ROOT, 'frontend', '.next', options.fast ? 'types' : ''), { recursive: true, force: true });

  const started = Date.now();
  const results = [];
  const skipped = [];
  const runPart = async ({ groups }) => {
    let built = true;
    for (const group of groups) {
      const ready = group.filter((step) => {
        const reason = step.needs && !has(step.needs) ? `${step.needs} n'est pas installé` : built ? null : 'le build a échoué';
        if (reason) skipped.push(`${step.name} (${reason})`);
        return !reason;
      });
      const done = await Promise.all(ready.map((step) => runStep(step, logs)));
      results.push(...done);
      if (done.some(({ name, passed }) => !passed && name.endsWith(': build'))) built = false;
    }
  };
  console.log(`Contrôle : ${parts.map((part) => TITLES[part]).join(', ')}.\n`);
  // Les parties ne dépendent pas l'une de l'autre : ensemble si la machine le permet.
  if (os.availableParallelism() >= 4 && os.totalmem() >= 12 * 1024 ** 3) await Promise.all(plan.map(runPart));
  else for (const part of plan) await runPart(part);

  const failed = results.filter(({ passed }) => !passed);
  console.log(`\n${results.length - failed.length} contrôle(s) sur ${results.length} réussis en ${seconds(started)}.`);
  if (failed.length > 0) console.log(`À corriger : ${failed.map(({ name }) => name).join(', ')}.`);
  if (skipped.length > 0) console.log(`Non lancés ici, la CI les fera : ${skipped.join(', ')}.`);
  if (options.fast && failed.length === 0) console.log('Avant de pousser : npm run check, qui ajoute builds, tests avec base de données et navigateur.');
  if (failed.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
