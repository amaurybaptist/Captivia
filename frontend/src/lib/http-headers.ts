/**
 * En-têtes HTTP propres à l'hébergement, hors sécurité (src/lib/csp.ts). Module pur, lu par
 * next.config.ts. Netlify sert `public/` sans passer par Next : ses règles sont recopiées dans
 * netlify.toml, et un test compare les deux listes.
 */

const WEEK = 'public, max-age=604800, stale-while-revalidate=2592000';
const DAY = 'public, max-age=86400, stale-while-revalidate=604800';
const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Dossier de `public/` → durée de conservation dans le navigateur. */
export const STATIC_CACHE: Readonly<Record<string, string>> = {
  // Le nom porte l'empreinte du contenu.
  '/quiz/images/*': IMMUTABLE,
  '/images/*': WEEK,
  '/textures/*': WEEK,
  '/badges/*': WEEK,
  '/brand/*': DAY,
  '/icons/*': DAY,
};

/**
 * Contexte de publication Netlify (`production`, `deploy-preview`, `branch-deploy`), lu au build.
 * Une page d'aperçu recopie le site : elle reste consultable, hors des moteurs de recherche.
 */
export function isPreviewDeploy(context: string | undefined): boolean {
  return Boolean(context) && context !== 'production';
}

export const NOINDEX_HEADER = { key: 'X-Robots-Tag', value: 'noindex, nofollow' } as const;
