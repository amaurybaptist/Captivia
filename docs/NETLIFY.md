# Site sur Netlify

Le site Next.js est dans `frontend/` ; tout le réglage versionné est dans [`../netlify.toml`](../netlify.toml),
qui l'emporte sur l'interface de Netlify. Mise en place pas à pas : [`DEPLOY.md`](DEPLOY.md) § 3.4.

## Build

- Base `frontend`, commande `npm run build`, publication `.next` (donc `frontend/.next`), Node 22.
- `@netlify/plugin-nextjs` est déclaré et installé dans le frontend : sans lui, le build réussit mais toutes
  les pages répondent 404. Le garder à jour avec Next.js.
- Netlify construit à chaque push sur `main` (production) et pour chaque PR (aperçu). Il n'applique
  aucune migration et ne déploie pas l'API.
- `NEXT_PUBLIC_API_URL` se règle dans l'interface, par contexte. `NEXT_PUBLIC_SITE_URL` est fixée dans
  `netlify.toml`. Les deux sont lues au build.

## Adresse publique

`https://captivia.net` est la seule adresse publiée : adresse canonique, hreflang, plan du site,
`robots.txt`, aperçus de liens et e-mails.

| Adresse demandée | Réponse |
|---|---|
| `https://captivia.net/…` | la page |
| `https://www.captivia.net/…` | 301 vers `https://captivia.net/…` (réglage de domaine Netlify) |
| `https://captivia-app.netlify.app/…` | 301 vers la même page de `https://captivia.net` (`[[redirects]]`, `force = true`) |
| `https://deploy-preview-N--captivia-app.netlify.app/…` | la page de l'aperçu, avec `X-Robots-Tag: noindex` |

**À savoir** : un navigateur garde la session d'un site par adresse. Une personne connectée sur
l'ancienne adresse se reconnecte sur la nouvelle ; un invité sans e-mail, lui, n'a pas de quoi se
reconnecter, et son animal reste rattaché à l'ancienne adresse. Pour lui rendre l'accès, retirer le
temps nécessaire le bloc `[[redirects]]` de `netlify.toml`.

## Caches du navigateur

Les durées sont dans `frontend/src/lib/http-headers.ts` et répétées dans `netlify.toml`, car Netlify sert
les fichiers de `public/` sans passer par Next.js ; un test compare les deux. Règles et durées :
[`DEPLOY.md`](DEPLOY.md) § 10.

## Contrôler

```bash
curl -sI https://captivia-app.netlify.app/agenda | grep -i '^location'   # https://captivia.net/agenda
curl -s  https://captivia.net/robots.txt                                 # Sitemap: https://captivia.net/sitemap.xml
curl -sI https://captivia.net/icons/icon-192.png | grep -i '^cache-control'
node scripts/ci/check-production.mjs                                     # tout à la fois, avec l'API
```

Si la production correspond à un ancien commit : *Deploys → Retry deploy* sur le dernier commit, et
vérifier que la publication n'est pas verrouillée (*Unlock to start auto publishing*).
