/**
 * Met l'API en ligne sur Render, puis attend qu'elle réponde avec la bonne version. Appelé par le job
 * `deploy-api` de ci.yml après les migrations, et par « Déployer l'API » (deploy-api.yml) à la main.
 *
 *   RENDER_DEPLOY_HOOK_URL  secret : adresse du « Deploy Hook » du service (docs/DEPLOY.md § 3.3)
 *   COMMIT                  commit de main à mettre en ligne
 *   API_URL                 adresse publique de l'API
 *   MANUAL                  « true » : lancé à la main, l'absence du secret est alors une erreur
 *
 * Sans secret, rien n'est appelé : Render garde son propre déclencheur. L'adresse du hook suffit à
 * déployer : elle n'est jamais affichée, les journaux du dépôt sont publics.
 */
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { gitContains } from './check-production.mjs';

/** L'API gratuite dort après 15 min sans visite : son réveil prend jusqu'à une minute. */
const WAKE_TIMEOUT_MS = 90_000;
const HELP = 'docs/DEPLOY.md § 3.3';

/** Ce que Render répond quand il refuse (https://render.com/docs/deploy-hooks). */
const REFUSALS = {
  401: "l'adresse du hook est incomplète : la recopier en entier",
  404: "le hook a été régénéré, ou Render ne trouve pas ce commit dans le dépôt relié au service",
  409: 'le service est suspendu dans Render',
};

async function deployedVersion(api) {
  try {
    const res = await fetch(`${api}/health`, { signal: AbortSignal.timeout(WAKE_TIMEOUT_MS) });
    return res.ok ? ((await res.json()).version ?? null) : null;
  } catch {
    return null;
  }
}

/** Adresse d'appel, avec le commit voulu ; null si la valeur collée n'est pas un hook. */
export function hookUrl(raw, commit, origin = 'https://api.render.com') {
  let url;
  try {
    url = new URL(raw.trim().replace(/^['"]+|['"]+$/g, ''));
  } catch {
    return null;
  }
  if (url.origin !== origin || !url.pathname.startsWith('/deploy/') || !url.searchParams.get('key')) return null;
  url.searchParams.set('ref', commit);
  return url;
}

/**
 * @returns {Promise<{ outcome: 'current' | 'no-hook' | 'live' | 'failed', message: string }>}
 */
export async function deployApi({
  api,
  hook = '',
  commit,
  /** Dernier commit qui touche l'API : c'est lui que la version en ligne doit contenir. */
  wanted,
  hookOrigin,
  contains = gitContains,
  interval = 15_000,
  timeout = 25 * 60_000,
  log = console.log,
}) {
  const before = await deployedVersion(api);
  if (before && contains(before, wanted)) {
    return { outcome: 'current', message: `L'API en ligne (${before.slice(0, 7)}) a déjà la dernière version.` };
  }
  if (!hook.trim()) {
    return {
      outcome: 'no-hook',
      message: `Secret RENDER_DEPLOY_HOOK_URL absent : la mise en ligne de l'API dépend du déclencheur de Render. Pour l'automatiser : ${HELP}.`,
    };
  }
  const url = hookUrl(hook, commit, hookOrigin);
  if (!url) {
    return { outcome: 'failed', message: `RENDER_DEPLOY_HOOK_URL n'est pas l'adresse d'un Deploy Hook Render (${HELP}).` };
  }

  let status;
  try {
    status = (await fetch(url, { method: 'POST', signal: AbortSignal.timeout(60_000) })).status;
  } catch {
    // Le message d'une erreur réseau pourrait citer l'adresse.
    return { outcome: 'failed', message: 'Render ne répond pas : relancer « Déployer l’API » dans quelques minutes.' };
  }
  if (status < 200 || status > 299) {
    return { outcome: 'failed', message: `Render refuse le déploiement (réponse ${status}) : ${REFUSALS[status] ?? 'voir le service dans Render'}.` };
  }
  log(status === 202 ? 'Un déploiement est en cours : celui-ci suivra.' : 'Déploiement lancé.');

  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, interval));
    const version = await deployedVersion(api);
    if (version && contains(version, wanted)) {
      return { outcome: 'live', message: `API en ligne : ${version.slice(0, 7)}.` };
    }
  }
  return {
    outcome: 'failed',
    message: "Déploiement lancé, mais l'API ne répond pas encore avec cette version. Voir Render → Captiviacaptivia-api → Events ; la version précédente reste en service.",
  };
}

async function main() {
  const { env } = process;
  const manual = env.MANUAL === 'true';
  const commit = env.COMMIT;
  if (!commit) throw new Error('COMMIT attendu.');
  if (env.RENDER_DEPLOY_HOOK_URL) console.log(`::add-mask::${env.RENDER_DEPLOY_HOOK_URL.trim()}`);
  const { outcome, message } = await deployApi({
    api: (env.API_URL || 'https://captiviacaptivia-api.onrender.com').trim().replace(/\/+$/, ''),
    hook: env.RENDER_DEPLOY_HOOK_URL ?? '',
    commit,
    // `--first-parent` : la fusion, et non un commit de la branche fusionnée.
    wanted: execFileSync('git', ['log', '-1', '--first-parent', '--format=%H', commit, '--', 'backend'], { encoding: 'utf8' }).trim(),
  });
  const failed = outcome === 'failed' || (outcome === 'no-hook' && manual);
  console.log(`::${failed ? 'error' : outcome === 'no-hook' ? 'warning' : 'notice'} title=Mise en ligne de l'API::${message}`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
