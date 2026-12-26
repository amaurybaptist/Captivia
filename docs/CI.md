# Vérifications GitHub

Ce que chaque workflow vérifie, et ce qu'il peut bloquer. En local, `npm run check` (racine) lance les
mêmes contrôles avant de pousser ; le détail est dans [`../AGENTS.md`](../AGENTS.md) § 4 ; les secrets et l'ordre de mise en production dans
[`DEPLOY.md`](DEPLOY.md) § 1 et § 3.2.

## `ci.yml` : bloquant

Sur chaque PR prête (rien ne tourne en brouillon) et chaque push sur `main`. Un changement purement
documentaire ne lance rien. Le job `changes` choisit les jobs utiles selon les fichiers modifiés ; sur
`main`, ceux du backend tournent toujours, car une migration n'est appliquée qu'après leur réussite sur
le même commit.

| Job | Vérifie |
|---|---|
| `scripts` | ShellCheck et tests des scripts de contrôle, de sauvegarde, de déploiement et de supervision (`scripts/`) |
| `test-backend` | build, `tsc`, migrations et seed sur un PostgreSQL 17 jetable, aucun écart entre `schema.prisma` et les migrations, puis toutes les suites Jest, unitaires et e2e. Une garde échoue si une suite `test/*e2e-spec.ts` n'est plus exécutée |
| `lint-backend` | ESLint sur `src/` et `test/`, 0 erreur |
| `build-frontend` | `tsc`, Jest (dont la parité des six langues), build de production, puis budget de poids par page |
| `quality` | ESLint du frontend, 0 erreur ; garde-fou du système visuel (`npm run style:check`) |
| `e2e` | smoke Playwright : build de production face à une API simulée, sur ordinateur et téléphone. Accessibilité (axe), CSP, espèces, animaux, agenda et calendrier des soins, atelier d'habitat (avec et sans 3D), quiz, communauté, adresse publique et hreflang |
| `docker-build` | les deux images se construisent (`main` et lancement manuel seulement) |
| `migrate-production` | push sur `main` seulement, si rien n'a échoué et si les tests du backend ont réussi : applique les migrations sur Neon et contrôle que la base est à jour. Rouge sans secret ou si une migration ne passe pas, et Render ne déploie alors pas |
| `deploy-api` | après `migrate-production` : met l'API en ligne et attend que `/health` renvoie la nouvelle version. Rouge si elle n'arrive pas en 25 minutes. Sans le secret `RENDER_DEPLOY_HOOK_URL`, ou si l'API est déjà à jour, il ne fait rien ([`DEPLOY.md`](DEPLOY.md) § 3.3) |

### Budget de poids par page

`npm run budget:check` (après `npm run build`, dans `frontend/`) lit la sortie du build, sans
navigateur ni serveur, et échoue quand une page suivie dépasse un plafond : scripts du premier
chargement (gzip), HTML pré-rendu en français (gzip) et polices préchargées. Pages suivies : accueil,
Aujourd'hui, agenda, fiche d'un animal, fiche espèce, atelier d'habitat, dangers, espèces, CGU,
lien de garde. Les plafonds sont dans `frontend/scripts/check-page-budgets.mjs` (`BUDGETS`), au plus
5 % au-dessus des mesures du 2026-12-25 (l'accueil : 254 Ko de scripts, dont environ 150 Ko pour
React et Next). Le découpage des scripts dépend de `turbopackChunking` (`frontend/next.config.ts`) : un
seuil plus haut recopie davantage de code commun dans chaque page. Pour un dépassement :

1. chercher ce qui est entré dans la page : import d'un module volumineux dans un composant du cadre,
   textes ajoutés au socle (`src/lib/route-messages.ts`) plutôt qu'à une section, police ou image
   préchargée ;
2. ne relever un plafond que si la page y gagne quelque chose, et le dire dans la demande de fusion.

Le 26 décembre 2026, le menu et la recherche accessibles depuis toutes les pages ajoutent leurs
libellés traduits au socle : le HTML des CGU est mesuré vers 21,1 Ko gzip. Son plafond passe de
21 à 21,5 Ko ; les plafonds JavaScript restent inchangés, le contenu de recherche étant chargé
seulement à l’ouverture.

Le symbole de marque est désormais un SVG local, partagé par les pages et conservé dans le cache
hors ligne. Les textes propres au formulaire vétérinaire ne sont envoyés qu’à `/vaccination`, et
les réglages autres que le thème uniquement au groupe Compte. Les plafonds restent inchangés.

Le budget ne mesure ni les images ni les scripts chargés après l'affichage : une régression de ce
côté ne se voit qu'au navigateur.

## Autres workflows

| Workflow | Quand | Rôle |
|---|---|---|
| `security.yml` | PR prête, `main`, chaque lundi | `npm audit --audit-level=high`, outils de développement compris, sur la racine, l'API et le site. Bloquant |
| `codeql.yml` | `main`, chaque mardi | analyse de sécurité du code (*Security → Code scanning*) |
| `backup.yml` | chaque jour, 03:17 UTC | sauvegarde chiffrée de la base, après une restauration de contrôle. Manque ou échec : ticket « Sauvegarde de la base absente » |
| `uptime.yml` | chaque heure | site, API, adresse publique, notifications, version déployée ; la base toutes les 6 heures. Tickets « Production : panne en cours » et « Production : points à régler » |
| `seed-production.yml` | à la main | migrations puis catalogue en production (idempotent) |
| `deploy-api.yml` | à la main | relance la mise en ligne de l'API si elle est en retard |
| `mobile.yml` | à la main | export statique et projets natifs ([`MOBILE.md`](MOBILE.md) § 10) |
| `release.yml` | à la main | changelogs et versions (release-please) |

**Une PR ne peut pas écrire en production** : `migrate-production`, `deploy-api`,
`seed-production.yml` et `backup.yml` ne tournent que depuis `main`, et leurs secrets sont rangés dans l'environnement GitHub
`production`, limité à cette branche.

## Dépendances

- Seuil : aucune vulnérabilité haute ou critique, sans exception ni abaissement du seuil. Au
  2026-12-22 : aucune à la racine, dans l'API ni dans le site ; il reste des alertes modérées dans des
  outils de développement.
- `overrides` des `package.json` : versions corrigées de dépendances indirectes que leur parent n'a pas
  encore prises. À retirer quand le parent est à jour.
- Dependabot (`.github/dependabot.yml`) ouvre une PR par mois et par partie du dépôt : versions mineures
  et correctifs réunis. Marche à suivre et versions majeures : [`AJOUTER.md`](AJOUTER.md) § 10. Les
  correctifs de sécurité arrivent dès leur parution, une fois activés dans *Settings → Advanced Security*.

## Scripts du dossier `scripts/ci`

`deploy-api.mjs` se lance par « Déployer l'API ». Les autres se lancent aussi à la main, sans rien
écrire en production :

```bash
node scripts/ci/check-production.mjs   # contrôle du site et de l'API en ligne, lecture anonyme
node --test scripts/*.test.mjs scripts/ci/*.test.mjs   # leurs tests
```
