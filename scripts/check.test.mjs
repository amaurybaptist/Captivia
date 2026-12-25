/** Tests de `npm run check` : `node --test scripts/*.test.mjs`. */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { CI_DATABASE, DATABASE_SPECS, databaseProblem, parseArguments, partsOf, readFilters, stepsOf } from './check.mjs';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const filters = readFilters(workflow);
const names = (part, options) => stepsOf(part, options).flat().map((step) => step.run);

describe('npm run check', () => {
  it('lit les parties dans ci.yml', () => {
    assert.deepEqual(Object.keys(filters).sort(), ['backend', 'frontend', 'scripts']);
    for (const patterns of Object.values(filters)) assert.ok(patterns.length >= 2);
  });

  it('ne retient que les parties modifiées', () => {
    assert.deepEqual(partsOf(['frontend/src/a.tsx'], filters), ['frontend']);
    assert.deepEqual(partsOf(['backend/src/a.ts', 'scripts/check.mjs'], filters), ['scripts', 'backend']);
    assert.deepEqual(partsOf(['render.yaml'], filters), ['backend']);
    assert.deepEqual(partsOf(['.github/workflows/ci.yml'], filters), ['scripts', 'backend', 'frontend']);
    assert.deepEqual(partsOf(['docs/CI.md', 'frontend/docs/DESIGN.md'], filters), []);
    assert.deepEqual(partsOf([], filters), []);
  });

  // Une commande ajoutée à la CI et oubliée ici ferait passer en local ce que GitHub refuse.
  it('lance toutes les commandes de contrôle de la CI', () => {
    const local = [...names('scripts'), ...names('backend'), ...names('frontend')];
    const jobs = workflow.slice(workflow.indexOf('\n  scripts:'), workflow.indexOf('\n  migrate-production:')) + workflow.slice(workflow.indexOf('\n  e2e:'));
    const commands = [...jobs.matchAll(/^ +(?:- )?run: (?!\|)(.+)$/gm)].map((match) => match[1]);
    const preparation = /^(npm ci|npx prisma generate|npx playwright install .*)$/;
    const missing = commands.filter((command) => !preparation.test(command) && !local.includes(command));
    assert.ok(commands.length > 10);
    assert.deepEqual(missing, []);
  });

  it('utilise les réglages de la CI', () => {
    assert.ok(workflow.includes(`DATABASE_URL: ${CI_DATABASE}`));
    const build = stepsOf('frontend').flat().find((step) => step.run === 'npm run build');
    assert.ok(workflow.includes(`NEXT_PUBLIC_API_URL: ${build.env.NEXT_PUBLIC_API_URL}`));
  });

  it('n’écrit que dans une base de test de cette machine', () => {
    assert.equal(databaseProblem(CI_DATABASE), null);
    assert.equal(databaseProblem('postgresql://a:b@127.0.0.1:5433/captivia_ci_test'), null);
    assert.match(databaseProblem('postgresql://a:b@ep-x.aws.neon.tech/captivia_ci_test'), /cette machine/);
    assert.match(databaseProblem('postgresql://a:b@localhost:5432/captivia'), /captivia_ci_test/);
    assert.match(databaseProblem('captivia'), /adresse/);
  });

  it('le mode rapide ne construit rien et ne touche à aucune base', () => {
    const fast = [...names('backend', { fast: true }), ...names('frontend', { fast: true })];
    assert.ok(!fast.some((run) => /build|playwright|migrate|seed|npm test -- --runInBand/.test(run)));
  });

  it('le mode rapide n’écarte que les tests unitaires qui ouvrent la base', () => {
    const source = new URL('../backend/src/', import.meta.url);
    const opening = readdirSync(source, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.spec.ts') && /\.get\(PrismaService\)|new Prisma(Client|Service)\(/.test(readFileSync(new URL(file.replaceAll('\\', '/'), source), 'utf8')))
      .map((file) => file.split(/[\\/]/).pop());
    assert.deepEqual(opening.sort(), [...DATABASE_SPECS].sort());
  });

  it('refuse une option inconnue au lieu de l’ignorer', () => {
    assert.deepEqual(parseArguments(['--fast', '--base', 'main']), { fast: true, all: false, list: false, base: 'main' });
    assert.throws(() => parseArguments(['--rapide']), /Option inconnue/);
    assert.throws(() => parseArguments(['fast']), /Option inconnue/);
  });
});
