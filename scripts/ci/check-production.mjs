/**
 * Contrôle de la production depuis l'extérieur, par des GET anonymes. Appelé par
 * .github/workflows/uptime.yml, ou à la main : `node scripts/ci/check-production.mjs`.
 *
 *   SITE_URL        adresse publique du site (défaut : https://captivia.net)
 *   LEGACY_URL      ancienne adresse, qui doit rediriger vers la première
 *   API_URL         adresse de l'API
 *   CHECK_DATABASE  « true » : interroge aussi la base (elle sort de veille : pas à chaque passage)
 *   EXPECTED_COMMIT dernier commit de main touchant backend/, s'il a eu le temps d'être déployé
 *   OUTPUT_DIR      dossier où écrire pannes.md et reglages.md (seulement s'il y a quelque chose)
 *
 * Deux listes : les pannes (un visiteur est gêné maintenant) et les réglages (une fonction reste
 * éteinte, ou un déploiement attend). Le programme se termine toujours en succès.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** L'API gratuite dort après 15 min sans visite : son réveil prend jusqu'à une minute. */
const WAKE_TIMEOUT_MS = 90_000;
const PAGE_TIMEOUT_MS = 30_000;

async function get(url, { tries = 2, timeout = PAGE_TIMEOUT_MS, pause = 5_000, ...init } = {}) {
  let failure = 'pas de réponse';
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
      const body = await res.text();
      if (res.status < 500) return { status: res.status, headers: res.headers, body };
      failure = `réponse ${res.status}`;
    } catch (error) {
      failure = error?.name === 'TimeoutError' ? 'délai dépassé' : 'connexion impossible';
    }
    if (attempt < tries) await new Promise((resolve) => setTimeout(resolve, pause));
  }
  return { status: 0, headers: new Headers(), body: '', failure };
}

function parse(body) {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/** Vrai si le commit déployé contient `expected`. Un commit inconnu ici ne prouve rien. */
export function gitContains(deployed, expected) {
  try {
    execFileSync('git', ['cat-file', '-e', `${deployed}^{commit}`], { stdio: 'ignore' });
  } catch {
    return true;
  }
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', expected, deployed], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export async function checkProduction({
  site,
  legacy,
  api,
  database = false,
  expectedCommit = '',
  contains = gitContains,
  pause = 5_000,
}) {
  const outages = [];
  const settings = [];

  const health = await get(`${api}/health`, {
    tries: 3,
    timeout: WAKE_TIMEOUT_MS,
    pause,
    headers: { Origin: site },
  });
  const state = parse(health.body);
  if (health.status !== 200 || state?.status !== 'ok') {
    outages.push(`L'API ne répond pas (${health.failure ?? `réponse ${health.status}`}).`);
  } else {
    if (health.headers.get('access-control-allow-origin') !== site) {
      outages.push(`L'API refuse les appels du site : \`CORS_ORIGIN\` ne contient pas ${site}.`);
    }
    if (database) {
      const ready = await get(`${api}/health/ready`, { tries: 3, pause });
      if (ready.status !== 200) outages.push("L'API répond, mais ne joint pas la base de données.");
    }
    const push = await get(`${api}/notifications/vapid-public-key`, { pause });
    if (push.status !== 200 || !parse(push.body)?.publicKey) {
      settings.push(
        'Les notifications du navigateur sont éteintes : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT` manquent dans Render (docs/DEPLOY.md § 5).',
      );
    }
    if (expectedCommit && state.version && !contains(state.version, expectedCommit)) {
      settings.push(
        `L'API en ligne (${String(state.version).slice(0, 7)}) n'a pas la dernière version du backend (${expectedCommit.slice(0, 7)}) : voir les vérifications du commit, puis les déploiements dans Render.`,
      );
    }
  }

  const home = await get(`${site}/`, { pause });
  if (home.status !== 200) {
    outages.push(`La page d'accueil ne s'ouvre pas (${home.failure ?? `réponse ${home.status}`}).`);
  } else {
    const canonical = home.body.match(/<link[^>]+rel="canonical"[^>]*>/)?.[0].match(/href="([^"]+)"/)?.[1];
    if (originOf(canonical) !== site) {
      settings.push(`L'adresse canonique de l'accueil n'est pas ${site} : vérifier \`NEXT_PUBLIC_SITE_URL\` (netlify.toml).`);
    }
    const robots = `${home.headers.get('x-robots-tag') ?? ''} ${home.body.match(/<meta[^>]+name="robots"[^>]*>/)?.[0] ?? ''}`;
    if (/noindex/i.test(robots)) settings.push("La page d'accueil interdit son référencement (`noindex`).");
  }

  const sitemap = await get(`${site}/sitemap.xml`, { pause });
  const locations = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
  if (sitemap.status !== 200 || locations.length === 0) {
    settings.push('Le plan du site (`/sitemap.xml`) est absent ou vide.');
  } else if (locations.some((url) => originOf(url) !== site)) {
    settings.push(`Le plan du site cite une autre adresse que ${site}.`);
  }

  if (legacy) {
    const old = await get(`${legacy}/`, { pause, redirect: 'manual' });
    const target = old.headers.get('location') ?? '';
    if (old.status !== 301 || originOf(target) !== site) {
      settings.push(`L'ancienne adresse ${legacy} ne redirige pas vers ${site} (netlify.toml).`);
    }
  }

  return { outages, settings };
}

export function report(items, { date, runUrl }) {
  return [
    ...items.map((item) => `- ${item}`),
    '',
    `Dernier contrôle : ${date}${runUrl ? ` ([journal](${runUrl}))` : ''}.`,
    '',
    'Ce ticket se met à jour à chaque contrôle et se ferme seul une fois tout rentré dans l’ordre.',
    '',
  ].join('\n');
}

async function main() {
  const env = process.env;
  const trim = (url) => url.trim().replace(/\/+$/, '');
  const database = env.CHECK_DATABASE === 'true';
  const { outages, settings } = await checkProduction({
    site: trim(env.SITE_URL || 'https://captivia.net'),
    legacy: trim(env.LEGACY_URL ?? 'https://captivia-app.netlify.app'),
    api: trim(env.API_URL || 'https://captiviacaptivia-api.onrender.com'),
    database,
    expectedCommit: env.EXPECTED_COMMIT ?? '',
  });

  const date = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  for (const [title, file, items] of [
    ['Pannes', 'pannes.md', outages],
    ['À régler', 'reglages.md', settings],
  ]) {
    console.log(`${title} : ${items.length === 0 ? 'rien à signaler' : ''}`);
    for (const item of items) console.log(`  - ${item}`);
    if (env.OUTPUT_DIR && items.length > 0) {
      writeFileSync(path.join(env.OUTPUT_DIR, file), report(items, { date, runUrl: env.RUN_URL }));
    }
    if (env.GITHUB_STEP_SUMMARY) {
      const lines = items.length ? items.map((item) => `- ${item}`).join('\n') : 'Rien à signaler.';
      appendFileSync(env.GITHUB_STEP_SUMMARY, `### ${title}\n\n${lines}\n\n`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
