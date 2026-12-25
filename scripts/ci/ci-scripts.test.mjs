/** Tests des scripts d'exploitation : `node --test scripts/ci/*.test.mjs`. Aucun appel réseau extérieur. */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkProduction, gitContains, report } from './check-production.mjs';
import { deployApi, hookUrl } from './deploy-api.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = () => mkdtempSync(path.join(os.tmpdir(), 'captivia-ci-'));
const servers = [];
after(() => servers.forEach((server) => server.close()));

/** Petit serveur local : `routes[chemin]` = { status, headers, body }. */
async function serve(routes) {
  const server = createServer((req, res) => {
    const route = routes[req.url] ?? { status: 404 };
    res.writeHead(route.status ?? 200, route.headers ?? {});
    res.end(route.body ?? '');
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, routes };
}

async function production() {
  const site = await serve({});
  const legacy = await serve({ '/': { status: 301, headers: { location: `${site.url}/` } } });
  const api = await serve({});
  Object.assign(site.routes, {
    '/': { body: `<html><head><link rel="canonical" href="${site.url}/"/></head></html>` },
    '/sitemap.xml': { body: `<urlset><url><loc>${site.url}/</loc></url><url><loc>${site.url}/en</loc></url></urlset>` },
  });
  Object.assign(api.routes, {
    '/health': {
      headers: { 'access-control-allow-origin': site.url },
      body: JSON.stringify({ status: 'ok', version: 'abcdef1234567' }),
    },
    '/health/ready': { body: '{"status":"ok"}' },
    '/notifications/vapid-public-key': { body: '{"publicKey":"BK"}' },
  });
  const run = (options = {}) =>
    checkProduction({ site: site.url, legacy: legacy.url, api: api.url, pause: 1, ...options });
  return { site, legacy, api, run };
}

describe('deploy-api', () => {
  const KEY = 'cle-tres-secrete';
  /** API qui passe à la version `next` dès que le hook est appelé. */
  async function render({ status = 200, version = 'old', next = 'new' } = {}) {
    const calls = [];
    const lines = [];
    let current = version;
    const server = createServer((req, res) => {
      if (req.url === '/health') return res.end(JSON.stringify({ version: current }));
      calls.push(`${req.method} ${req.url}`);
      if (status < 300) current = next;
      res.writeHead(status);
      return res.end('{}');
    });
    servers.push(server);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    const run = (options = {}) =>
      deployApi({
        api: url,
        hook: `${url}/deploy/srv-1?key=${KEY}`,
        hookOrigin: url,
        commit: 'abc',
        wanted: 'new',
        contains: (deployed, wanted) => deployed === wanted,
        interval: 1,
        timeout: 60,
        log: (line) => lines.push(line),
        ...options,
      });
    return { calls, lines, run };
  }

  it('déploie le commit voulu puis attend la nouvelle version', async () => {
    const { calls, run } = await render();
    assert.equal((await run()).outcome, 'live');
    assert.deepEqual(calls, [`POST /deploy/srv-1?key=${KEY}&ref=abc`]);
  });

  it("n'appelle rien si l'API est à jour, ni sans le secret", async () => {
    const upToDate = await render({ version: 'new' });
    assert.equal((await upToDate.run()).outcome, 'current');
    const late = await render();
    assert.equal((await late.run({ hook: ' ' })).outcome, 'no-hook');
    assert.deepEqual([...upToDate.calls, ...late.calls], []);
  });

  it('attend aussi quand un autre déploiement est en cours', async () => {
    const { run } = await render({ status: 202 });
    assert.equal((await run()).outcome, 'live');
  });

  it("échoue quand Render refuse ou que la version n'arrive pas, sans jamais montrer la clé", async () => {
    for (const options of [{ status: 401 }, { status: 404 }, { status: 500 }, { next: 'old' }]) {
      const { lines, run } = await render(options);
      const { outcome, message } = await run();
      assert.equal(outcome, 'failed', JSON.stringify(options));
      assert.doesNotMatch([message, ...lines].join(' '), new RegExp(KEY));
    }
  });

  it("n'envoie le secret qu'à Render", async () => {
    assert.equal(hookUrl('https://example.com/deploy/srv-1?key=a', 'abc'), null);
    assert.equal(hookUrl('https://api.render.com/deploy/srv-1', 'abc'), null);
    assert.equal(hookUrl('pas une adresse', 'abc'), null);
    assert.equal(hookUrl(' "https://api.render.com/deploy/srv-1?key=a"\n', 'abc').href, 'https://api.render.com/deploy/srv-1?key=a&ref=abc');
    const { run } = await render();
    assert.equal((await run({ hook: 'https://example.com/deploy/srv-1?key=a' })).outcome, 'failed');
  });
});

describe('check-production', () => {
  it('ne signale rien quand tout va bien', async () => {
    const { run } = await production();
    assert.deepEqual(await run({ database: true }), { outages: [], settings: [] });
  });

  it('API en erreur, page d’accueil en erreur : deux pannes', async () => {
    const { api, site, run } = await production();
    api.routes['/health'] = { status: 503 };
    site.routes['/'] = { status: 500 };
    const { outages } = await run();
    assert.equal(outages.length, 2);
    assert.match(outages[0], /API ne répond pas \(réponse 503\)/);
    assert.match(outages[1], /page d'accueil/);
  });

  it('base injoignable : signalée seulement lors d’un contrôle complet', async () => {
    const { api, run } = await production();
    api.routes['/health/ready'] = { status: 503 };
    assert.deepEqual((await run()).outages, []);
    assert.match((await run({ database: true })).outages[0], /base de données/);
  });

  it('origine du site refusée par l’API : une panne', async () => {
    const { api, run } = await production();
    api.routes['/health'].headers = {};
    assert.match((await run()).outages[0], /CORS_ORIGIN/);
  });

  it('adresse canonique, plan du site, redirection et clés push : des réglages', async () => {
    const { api, site, legacy, run } = await production();
    api.routes['/notifications/vapid-public-key'] = { body: '{"publicKey":null}' };
    site.routes['/'].body = '<link rel="canonical" href="https://autre.example/"/>';
    site.routes['/sitemap.xml'].body = '<loc>https://autre.example/</loc>';
    legacy.routes['/'] = { status: 200 };
    const { outages, settings } = await run();
    assert.deepEqual(outages, []);
    assert.equal(settings.length, 4);
  });

  it('accueil en noindex : signalé', async () => {
    const { site, run } = await production();
    site.routes['/'].headers = { 'x-robots-tag': 'noindex, nofollow' };
    assert.match((await run()).settings[0], /noindex/);
  });

  it('API en retard sur main : un réglage, avec les deux versions', async () => {
    const { run } = await production();
    const { settings } = await run({ expectedCommit: '1234567890ab', contains: () => false });
    assert.match(settings[0], /abcdef1/);
    assert.match(settings[0], /1234567/);
  });

  it('gitContains : ancêtre présent, ancêtre absent, commit inconnu', () => {
    const repo = tmp();
    const git = (...args) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-C', repo, ...args], { encoding: 'utf8' }).trim();
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'un');
    const first = git('rev-parse', 'HEAD');
    git('commit', '-q', '--allow-empty', '-m', 'deux');
    const second = git('rev-parse', 'HEAD');
    const cwd = process.cwd();
    process.chdir(repo);
    try {
      assert.equal(gitContains(second, first), true);
      assert.equal(gitContains(first, second), false);
      assert.equal(gitContains('0'.repeat(40), second), true);
    } finally {
      process.chdir(cwd);
    }
  });

  it('report : une puce par point, avec la date', () => {
    const body = report(['Un.', 'Deux.'], { date: '2026-12-22 15:00 UTC', runUrl: 'https://example.org/1' });
    assert.match(body, /^- Un\.\n- Deux\.\n/);
    assert.match(body, /2026-12-22 15:00 UTC \(\[journal\]\(https:\/\/example\.org\/1\)\)/);
  });
});

describe('neon-url.sh', () => {
  const run = (secret) => {
    const file = path.join(tmp(), 'env');
    writeFileSync(file, '');
    const res = spawnSync('bash', [path.join(HERE, 'neon-url.sh'), 'Aucune migration appliquée'], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, NEON_SECRET: secret, GITHUB_ENV: file },
    });
    return { ...res, env: readFileSync(file, 'utf8') };
  };

  it('échoue et explique la conséquence quand le secret manque', () => {
    const res = run('');
    assert.equal(res.status, 1);
    assert.match(res.stdout, /^::error title=Secret NEON_DATABASE_URL_DIRECT absent::Aucune migration appliquée/);
    assert.equal(res.env, '');
  });

  it('échoue sans afficher la valeur quand ce n’est pas une URL PostgreSQL', () => {
    const res = run('mot-de-passe-colle-par-erreur');
    assert.equal(res.status, 1);
    const visible = res.stdout.split('\n').filter((line) => !line.startsWith('::add-mask::'));
    assert.doesNotMatch(visible.join('\n'), /mot-de-passe/);
  });

  it('nettoie un copier-coller de la console et masque URL, hôte et mot de passe', () => {
    const res = run(" psql 'postgresql://user:pa%40ss@ep-x.neon.tech/captivia?sslmode=require' \n");
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.env, 'NEON_URL=postgresql://user:pa%40ss@ep-x.neon.tech/captivia?sslmode=require\n');
    assert.match(res.stdout, /^::add-mask::postgresql:/m);
    assert.match(res.stdout, /^::add-mask::pa@ss$/m);
    assert.match(res.stdout, /^::add-mask::ep-x\.neon\.tech$/m);
  });

  it('remplace l’adresse « -pooler » par l’adresse directe, sans toucher au reste', () => {
    const res = run('postgresql://user:a-pooler.b@ep-x-pooler.c-2.eu-central-1.aws.neon.tech/captivia?sslmode=require');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.env, 'NEON_URL=postgresql://user:a-pooler.b@ep-x.c-2.eu-central-1.aws.neon.tech/captivia?sslmode=require\n');
    assert.match(res.stdout, /::notice title=URL directe utilisée::/);
  });
});

describe('db-url.sh', () => {
  it('retire de l’URL ce que pg_dump refuse, et rien d’autre', () => {
    const strip = (url) =>
      execFileSync('bash', ['-c', 'source "$0"; strip_prisma_params "$1"', path.join(HERE, '../lib/db-url.sh'), url], {
        encoding: 'utf8',
      });
    assert.equal(
      strip('postgresql://u:p@h/db?sslmode=require&pgbouncer=true&schema=public&connect_timeout=15&channel_binding=require'),
      'postgresql://u:p@h/db?sslmode=require&connect_timeout=15&channel_binding=require',
    );
    assert.equal(strip('postgresql://u:p@h/db?schema=public'), 'postgresql://u:p@h/db');
    assert.equal(strip('postgresql://u:p@h/db?sslaccept=strict&sslmode=require'), 'postgresql://u:p@h/db?sslmode=require');
    assert.equal(strip('postgresql://u:p@h/db'), 'postgresql://u:p@h/db');
  });
});

describe('alert-issue.sh', () => {
  /** Remplace `gh` par un journal des appels ; `issues` est la réponse à la recherche. */
  const run = (issues, ...args) => {
    const dir = tmp();
    const log = path.join(dir, 'log');
    writeFileSync(path.join(dir, 'issues.json'), JSON.stringify(issues));
    writeFileSync(
      path.join(dir, 'gh'),
      `#!/bin/bash\necho "$*" >> "${log}"\ncase "$*" in *state=open*) cat "${dir}/issues.json";; *--jq*) echo 12;; esac\n`,
    );
    chmodSync(path.join(dir, 'gh'), 0o755);
    const body = path.join(dir, 'corps.md');
    writeFileSync(body, 'corps');
    const res = spawnSync('bash', [path.join(HERE, 'alert-issue.sh'), ...args.map((a) => (a === 'BODY' ? body : a))], {
      encoding: 'utf8',
      env: { PATH: `${dir}:${process.env.PATH}`, GH_REPO: 'o/r' },
    });
    assert.equal(res.status, 0, res.stderr);
    return { out: res.stdout, calls: readFileSync(log, 'utf8').trim().split('\n').slice(1) };
  };
  const robot = { login: 'github-actions[bot]' };

  it('ouvre un ticket au premier constat', () => {
    const { out, calls } = run([], 'open', 'Panne', 'BODY');
    assert.match(out, /#12 ouvert/);
    assert.match(calls[0], /^api repos\/o\/r\/issues -f title=Panne/);
  });

  it('met à jour le ticket ouvert, sans en créer un autre', () => {
    const { calls } = run([{ number: 7, title: 'Panne', user: robot }], 'open', 'Panne', 'BODY');
    assert.equal(calls.length, 1);
    assert.match(calls[0], /^api -X PATCH repos\/o\/r\/issues\/7 /);
  });

  it('ignore un ticket du même titre écrit par quelqu’un d’autre', () => {
    const { out } = run([{ number: 7, title: 'Panne', user: { login: 'visiteur' } }], 'open', 'Panne', 'BODY');
    assert.match(out, /#12 ouvert/);
  });

  it('ferme le ticket avec un message, ou ne fait rien', () => {
    const closed = run([{ number: 7, title: 'Panne', user: robot }], 'close', 'Panne', 'Rétabli.');
    assert.equal(closed.calls.length, 2);
    assert.match(closed.calls[1], /state=closed/);
    assert.deepEqual(run([], 'close', 'Panne', 'Rétabli.').calls, []);
  });
});

describe('workflows : la production hors de portée d’une PR', () => {
  const folder = path.join(HERE, '../../.github/workflows');
  /** Tous les jobs : { fichier, nom, texte }. */
  const jobs = readdirSync(folder).flatMap((file) => {
    const text = readFileSync(path.join(folder, file), 'utf8');
    const parts = text.slice(text.indexOf('\njobs:')).split(/^ {2}(?=[a-z][\w-]*:\s*$)/m).slice(1);
    return parts.map((part) => ({ file, name: part.slice(0, part.indexOf(':')), text: part }));
  });

  it('un job qui lit la base de production exige main et l’environnement « production »', () => {
    const readers = jobs.filter((job) => job.text.includes('secrets.NEON_DATABASE_URL_DIRECT'));
    assert.deepEqual(readers.map((job) => `${job.file}/${job.name}`).sort(), [
      'backup.yml/backup',
      'ci.yml/migrate-production',
      'seed-production.yml/seed',
    ]);
    for (const job of readers) {
      const condition = job.text.match(/^ {4}if:[\s\S]*?(?=^ {4}\w)/m)?.[0] ?? '';
      assert.match(condition, /github\.ref == 'refs\/heads\/main'/, job.name);
      assert.match(job.text, /^ {4}environment: production$/m, job.name);
    }
    assert.match(
      readers.find((job) => job.name === 'migrate-production').text,
      /github\.event_name == 'push'/,
    );
  });

  it('l’adresse de la base n’est lue qu’après l’installation des dépendances', () => {
    for (const { file, name } of [
      { file: 'ci.yml', name: 'migrate-production' },
      { file: 'seed-production.yml', name: 'seed' },
    ]) {
      const { text } = jobs.find((job) => job.file === file && job.name === name);
      const install = text.indexOf('run: npm ci');
      assert.ok(install > 0 && install < text.indexOf('secrets.NEON_DATABASE_URL_DIRECT'), name);
    }
  });

  /** Étapes d'un job : le texte de chacune, à partir de son tiret. */
  const steps = (file, name) =>
    jobs
      .find((job) => job.file === file && job.name === name)
      .text.split(/^ {6}(?=- )/m)
      .slice(1);

  // Un job planifié rouge se pose sur le dernier commit de main : Render ne le déploierait plus.
  it('Uptime ne peut pas échouer, et ne ferme aucun ticket sans contrôle abouti', () => {
    const uptime = steps('uptime.yml', 'production');
    assert.equal(uptime.length, 4);
    for (const step of uptime) assert.match(step, /^ {8}continue-on-error: true$/m, step.split('\n')[0]);
    const tickets = uptime.find((step) => step.startsWith('- name: Tickets'));
    assert.match(tickets, /^ {8}if: steps\.check\.outcome == 'success'$/m);
    assert.match(uptime.find((step) => step.includes('check-production.mjs')), /^ {8}id: check$/m);
  });

  it('une sauvegarde réussie n’est jamais annoncée ratée, une sauvegarde interrompue l’est', () => {
    const backup = steps('backup.yml', 'backup');
    const find = (title) => backup.find((step) => step.startsWith(`- name: ${title}`));
    assert.match(find('Sauvegarde faite'), /^ {8}continue-on-error: true$/m);
    assert.match(find("Signaler l'échec"), /if: \(failure\(\) \|\| cancelled\(\)\)/);
  });

  it('aucun workflow n’est déclenché par pull_request_target ou workflow_run', () => {
    for (const file of readdirSync(folder)) {
      assert.doesNotMatch(readFileSync(path.join(folder, file), 'utf8'), /^ {2}(pull_request_target|workflow_run):/m, file);
    }
  });

  it('la migration attend tous les autres jobs de la CI', () => {
    const ci = jobs.filter((job) => job.file === 'ci.yml');
    const needs = ci.find((job) => job.name === 'migrate-production').text.match(/needs: \[([^\]]+)\]/)[1].split(', ');
    assert.deepEqual(needs.sort(), ci.map((job) => job.name).filter((name) => !['migrate-production', 'deploy-api'].includes(name)).sort());
  });

  it("l'API n'est déployée qu'après les migrations réussies", () => {
    const job = jobs.find((entry) => entry.file === 'ci.yml' && entry.name === 'deploy-api').text;
    assert.match(job, /needs: migrate-production$/m);
    assert.match(job, /needs\.migrate-production\.result == 'success'/);
    assert.match(job, /environment: production/);
  });

  // Un push du site seul, après un push du backend resté rouge, appliquait des migrations jamais
  // passées avec succès par les tests.
  it('la migration exige les tests du backend réussis sur le même commit, donc toujours lancés sur main', () => {
    const job = (name) => jobs.find((entry) => entry.file === 'ci.yml' && entry.name === name).text;
    assert.match(job('migrate-production'), /needs\.test-backend\.result == 'success' && needs\.lint-backend\.result == 'success'/);
    assert.match(job('changes'), /backend: \$\{\{ github\.event_name != 'pull_request' \|\|/);
  });
});
