# Vérifications GitHub

Ce que chaque workflow vérifie, et ce qu'il peut bloquer. Les commandes à lancer en local avant de
pousser sont dans [`../AGENTS.md`](../AGENTS.md) § 4 ; les secrets et l'ordre de mise en production dans
[`DEPLOY.md`](DEPLOY.md) § 1 et § 3.2.

## `ci.yml` : bloquant

Sur chaque PR prête (rien ne tourne en brouillon) et chaque push sur `main`. Un changement purement
documentaire ne lance rien. Le job `changes` choisit les jobs utiles selon les fichiers modifiés ; sur
`main`, ceux du backend tournent toujours, car une migration n'est appliquée qu'après leur réussite sur
le même commit.

| Job | Vérifie |
|---|---|
| `scripts` | ShellCheck et tests des scripts de sauvegarde, de restauration et de supervision (`scripts/`) |
| `test-backend` | build, `tsc`, migrations et seed sur un PostgreSQL 17 jetable, puis toutes les suites Jest, unitaires et e2e. Une garde échoue si une suite `test/*e2e-spec.ts` n'est plus exécutée |
| `lint-backend` | ESLint sur `src/` et `test/`, 0 erreur |
| `build-frontend` | `tsc`, Jest (dont la parité des six langues), build de production, puis budget de poids par page |
| `quality` | ESLint du frontend, 0 erreur ; garde-fou du système visuel |
| `e2e` | smoke Playwright : build de production face à une API simulée, sur ordinateur et téléphone. Accessibilité (axe), CSP, espèces, animaux, agenda et calendrier des soins, atelier d'habitat (avec et sans 3D), quiz, communauté, adresse publique et hreflang |
| `docker-build` | les deux images se construisent (`main` et lancement manuel seulement) |
| `migrate-production` | push sur `main` seulement, si rien n'a échoué et si les tests du backend ont réussi : applique les migrations sur Neon et contrôle que la base est à jour. Rouge sans secret ou si une migration ne passe pas, et Render ne déploie alors pas |

### Budget de poids par page

`npm run budget:check` (après `npm run build`, dans `frontend/`) lit la sortie du build, sans
navigateur ni serveur, et échoue quand une page suivie dépasse un plafond : scripts du premier
chargement (gzip), HTML pré-rendu en français (gzip) et polices préchargées. Pages suivies : accueil,
Aujourd'hui, agenda, fiche d'un animal, fiche espèce, atelier d'habitat, dangers, espèces, CGU,
lien de garde. Les plafonds sont dans `frontend/scripts/check-page-budgets.mjs` (`BUDGETS`), environ
5 % au-dessus des mesures du 2026-12-22 (l'accueil : 285 Ko de scripts, dont environ 150 Ko pour
React et Next). Pour un dépassement :

1. chercher ce qui est entré dans la page : import d'un module volumineux dans un composant du cadre,
   textes ajoutés au socle (`src/lib/route-messages.ts`) plutôt qu'à une section, police ou image
   préchargée ;
2. ne relever un plafond que si la page y gagne quelque chose, et le dire dans la demande de fusion.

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
| `mobile.yml` | à la main | export statique et projets natifs ([`MOBILE.md`](MOBILE.md) § 10) |
| `release.yml` | à la main | changelogs et versions (release-please) |

**Une PR ne peut pas écrire en production** : `migrate-production`, `seed-production.yml` et
`backup.yml` ne tournent que depuis `main`, et leurs secrets sont rangés dans l'environnement GitHub
`production`, limité à cette branche.

## Dépendances

- Seuil : aucune vulnérabilité haute ou critique, sans exception ni abaissement du seuil. Au
  2026-12-22 : aucune à la racine, dans l'API ni dans le site ; il reste des alertes modérées dans des
  outils de développement.
- `overrides` des `package.json` : versions corrigées de dépendances indirectes que leur parent n'a pas
  encore prises. À retirer quand le parent est à jour.
- Dependabot n'ouvre que des correctifs de sécurité, groupés par partie du dépôt
  (`.github/dependabot.yml`). Il doit être activé dans *Settings → Advanced Security*.

## Scripts du dossier `scripts/ci`

Tous se lancent aussi à la main, sans rien écrire en production :

```bash
node scripts/ci/check-production.mjs   # contrôle du site et de l'API en ligne, lecture anonyme
node --test scripts/ci/*.test.mjs      # leurs tests
```
