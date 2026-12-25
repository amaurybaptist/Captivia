# Ajouter ou modifier quelque chose

Une recette par ajout courant : les fichiers à toucher, la commande, et ce qui prévient en cas d'oubli.
Les règles sont dans [`../AGENTS.md`](../AGENTS.md) ; chaque recette renvoie au document qui fait foi.

| Je veux… | Recette |
| --- | --- |
| changer ou ajouter un texte | [§ 2](#2-un-texte) |
| ouvrir un magasin, brancher un lien affilié, ajouter un article | [§ 3](#3-magasin-et-affiliation) |
| ajouter un animal, compléter sa fiche | [§ 4](#4-une-espèce) |
| ajouter un animal à l'atelier 3D | [§ 5](#5-une-espèce-de-latelier-3d) |
| ajouter un aliment ou une plante dangereuse, une question de jeu | [§ 6](#6-danger-question-de-jeu) |
| créer une page | [§ 7](#7-une-page) |
| créer une route de l'API, une colonne, une table | [§ 8](#8-api-et-base-de-données) |
| ajouter un réglage (variable d'environnement) | [§ 9](#9-une-variable-denvironnement) |
| mettre à jour les dépendances | [§ 10](#10-dépendances) |

## 1. Le parcours, du début à la mise en ligne

1. Partir de `main` à jour : `git switch main && git pull`, puis `git switch -c <sujet>`.
2. Pendant le travail, à la racine : `npm run check:fast` (types, lint, style, tests unitaires des
   parties modifiées).
3. Avant de pousser : `npm run check`. Même contenu que la CI, y compris la base de données et le
   navigateur. `npm run check -- --list` dit ce qui sera lancé.
4. PR en brouillon, poussée en une fois, puis « prête » : la CI passe une fois.
5. Regarder l'aperçu Netlify, puis fusionner.
6. Après la fusion, rien à faire : migrations, API et site partent seuls ([`DEPLOY.md`](DEPLOY.md) § 3.3).
   Exception : une fiche d'espèce modifiée demande *Actions → « Seed production »*.

## 2. Un texte

Tous les textes sont dans `frontend/messages/`, un fichier par langue. Depuis `frontend/` :

```bash
npm run messages -- show nav                    # un texte ou un groupe, dans les six langues
npm run messages -- set nav.store --fr "Magasin"
npm run messages -- add store.delivery --fr "Livraison" --en "Delivery" --es "Entrega" \
                                       --de "Lieferung" --it "Consegna" --pt "Entrega"
npm run messages -- check
```

La commande refuse une langue oubliée, une accolade manquante ou une variable renommée. Le ton est dans
[`PRODUCT.md`](PRODUCT.md) ; « pt » est le portugais du Portugal.

| Oubli | Ce qui le signale |
| --- | --- |
| langue absente, traduction restée en français | `i18n-parity.test.ts` |
| texte retiré mais encore appelé | `i18n-keys.test.ts` |
| groupe de textes non envoyé à la page qui le lit | `route-messages.test.tsx` : l'ajouter dans `frontend/src/lib/route-messages.ts` |
| manifeste d'installation périmé (`pwa`, `nav`, `seo`) | `web-app-manifest.test.ts` : `npm run assets:web` |

## 3. Magasin et affiliation

- **Lien affilié d'un magasin déjà présent** : aucun code. Ajouter le programme à
  `NEXT_PUBLIC_AFFILIATE_LINKS` dans Netlify, puis republier ([`DEPLOY.md`](DEPLOY.md), « Affiliation »).
- **Nouveau magasin** : `frontend/src/lib/shop/shops.ts`, dans le pays voulu. Ouvrir d'abord son
  adresse, ses rayons et sa recherche ; `search` reste absent si le site n'a pas d'adresse de recherche
  stable.
- **Nouvel article** : ses mots de recherche dans les six langues, `frontend/src/lib/shop/terms.ts`.
- **Matériel d'un animal domestique** : `frontend/src/content/pet-equipment.ts`, avec la phrase de la
  source recopiée dans [`EQUIPMENT.md`](EQUIPMENT.md). Pas de source, pas de ligne.
- **Nourriture** : `frontend/src/lib/shop/food.ts`. Dans le doute, aucun lien.

Contrôle : `npx jest src/lib/shop`.

## 4. Une espèce

Une donnée de soin sans source exacte ne s'écrit pas : le champ reste vide.

1. **Identité** : `backend/prisma/species-data.ts`. `speciesId` est l'identifiant GBIF (`usageKey` de
   `https://api.gbif.org/v1/species/match?name=<nom latin>`) ; la description est adaptée de la page
   `sourceUrl`.
2. **Noms dans les autres langues** : `backend/prisma/names/README.md`.
3. **Alimentation, habitat, santé…** : un lot dans `backend/prisma/enrichment/out/`, relu dans
   `backend/prisma/enrichment/verify/`. Format et preuves : `backend/prisma/enrichment/CONTRACT.md`.
   Contrôler les citations avec `backend/prisma/enrichment/check_quotes.py`.
4. **Réglementation** : [`LEGISLATION.md`](LEGISLATION.md).
5. En local : `npx prisma db seed`, puis `npx ts-node prisma/species-coverage.ts` (depuis `backend/`),
   qui réécrit [`COUVERTURE-FICHES.md`](COUVERTURE-FICHES.md).
6. Après la fusion : *Actions → « Seed production » → Run workflow*.

## 5. Une espèce de l'atelier 3D

1. L'ajouter à [`HABITAT-CATALOGUE.json`](HABITAT-CATALOGUE.json), ou à
   [`HABITAT-SOURCES.json`](HABITAT-SOURCES.json) pour un guide détaillé. Chaque valeur porte sa phrase
   exacte et son adresse ; les champs sont expliqués dans [`HABITAT-3D.md`](HABITAT-3D.md).
2. Lui donner une silhouette : `frontend/src/components/habitat/studio/creatures-catalog.ts` (`LOOKS`),
   par espèce ou par genre.
3. Depuis `frontend/` : `node scripts/build-habitat-data.mjs`, puis
   `npx jest src/lib/habitat src/components/habitat`.
4. Ouvrir `/habitat`, choisir l'espèce, regarder la scène à la taille minimale et à la plus grande.

Une taille sans phrase, un nom manquant ou un fichier publié périmé fait échouer l'étape 3.

## 6. Danger, question de jeu

| Ajout | Source à modifier | Puis, depuis `frontend/` |
| --- | --- | --- |
| aliment, produit ou plante dangereuse | [`DANGERS-SOURCES.json`](DANGERS-SOURCES.json) | `node scripts/build-dangers-data.mjs && npx jest src/lib/dangers` |
| question du quiz | `frontend/src/lib/quiz/data/` et les six langues, règles dans [`JEU-ANIMAUX.md`](JEU-ANIMAUX.md) | `node scripts/build-quiz-catalogs.mjs && npx jest src/lib/quiz` |
| photo du quiz | — | `node scripts/add-quiz-photo.mjs "<nom latin>" "File:<fichier Commons>"` |
| question « Comprendre son animal », énigme « Qui suis-je ? » | [`QUIZ-SOURCES.json`](QUIZ-SOURCES.json), [`QUI-SUIS-JE-SOURCES.json`](QUI-SUIS-JE-SOURCES.json) | `python3 scripts/check-companions.py --online` |
| erreur du jeu « Qu'est-ce qui cloche ? » | [`HABITAT-JEU.json`](HABITAT-JEU.json) | `node scripts/build-habitat-data.mjs && npx jest src/lib/habitat` |

Les scripts vérifient la forme, les sources et les traductions. Aucun ne sait si le fait est vrai.

## 7. Une page

Modèle à copier : `frontend/src/app/[locale]/(app)/magasin/` (`layout.tsx` et `page.tsx`).

1. Créer le dossier avec son `layout.tsx` : titre traduit et textes de la section.
2. Déclarer ses textes dans `APP_SECTION_MESSAGES` (`frontend/src/lib/route-messages.ts`).
3. Composants de `@/components/ui`, jetons de [`DESIGN.md`](../frontend/docs/DESIGN.md), liens par
   `Link` de `@/i18n/navigation`.
4. Page publique : l'ajouter à `PUBLIC_PATHS` (`frontend/src/app/sitemap.ts`).
5. L'ajouter aux pages contrôlées par axe : `frontend/e2e/smoke/a11y.spec.ts`.
6. Lisible sans réseau : [`OFFLINE.md`](../frontend/docs/OFFLINE.md) § 5.
7. Adresse avec un identifiant (`[id]`) : lui donner un équivalent dans l'app,
   [`MOBILE.md`](MOBILE.md) § 2 à 4. `npm run check` construit aussi l'app et le dit si cela manque.

## 8. API et base de données

**Route.** Modèle à copier : `backend/src/expenses/` (contrôleur, service, DTO validés, tests).
`JwtAuthGuard` sur le contrôleur, et l'identifiant du compte dans chaque requête à la base : une
ressource d'un autre compte répond 404. Ajouter un test dans `backend/test/`. Un nouveau code d'erreur a son texte sous
`apiErrors`.

**Colonne ou table.**

1. Modifier `backend/prisma/schema.prisma`, sans rien supprimer ni renommer : l'ancienne API tourne
   encore pendant la mise en ligne ([`DEPLOY.md`](DEPLOY.md) § 7).
2. `npx prisma migrate dev --create-only --name <ce_qui_change>` sur une base locale. Relire le SQL,
   écrire en tête à quoi il sert et pourquoi il convient à l'API précédente.
3. `npm run check`. L'étape « schéma et migrations sans écart » échoue si la migration manque.

**Donnée personnelle** (tout ce qui touche un compte) : l'ajouter à l'export et à la suppression
(`backend/src/account/account.service.ts`), à la purge si elle expire (`backend/src/maintenance/`), et à
[`registre-traitements.md`](legal/registre-traitements.md).

## 9. Une variable d'environnement

- **API** : `backend/src/config/env.validation.ts`, `backend/.env.example`, `docker-compose.yml`,
  `render.yaml` (`sync: false`, jamais de valeur secrète) et le tableau de [`DEPLOY.md`](DEPLOY.md) § 5.
  `npx jest src/config` (depuis `backend/`) nomme le fichier oublié. Saisir ensuite la valeur dans Render.
- **Site** : préfixe `NEXT_PUBLIC_` si le navigateur la lit, donc jamais un secret. Valeur dans Netlify,
  ligne dans [`DEPLOY.md`](DEPLOY.md) § 5, et dans `.github/workflows/mobile.yml` si l'app s'en sert. Elle est
  lue au build : republier.

## 10. Dépendances

Dependabot ouvre une fois par mois une PR par partie du dépôt, avec les mises à jour mineures et les
correctifs réunis. La CI rejoue tout : si elle est verte, regarder l'aperçu Netlify et fusionner. Si elle
est rouge, deux cas :

- un outil de contrôle est devenu plus strict (ESLint, prettier, axe) : adapter le code dans la même PR,
  sans éteindre la règle ;
- une version casse quelque chose : la retirer du groupe en commentant
  `@dependabot ignore <paquet> minor version`.

Les versions majeures ne sont pas proposées ; elles se font une par une, dans leur propre PR :

1. lire les notes de version ;
2. `npm install <paquet>@<version>` dans la partie concernée ;
3. `npm run check -- --all`.

À monter ensemble : `next` et `eslint-config-next` ; `react` et `react-dom` ; `prisma` et
`@prisma/client` ; tous les `@capacitor/*` ; `three`, `@types/three` et `@react-three/*`. Une montée de
Capacitor demande aussi le test sur appareil ([`TEST-TABLETTE.md`](TEST-TABLETTE.md)).

## 11. Quand la mise en ligne coince

| Ce qui se voit | Où regarder |
| --- | --- |
| `npm run check` rouge | la fin de la sortie est affichée, avec la commande à relancer seule |
| job `migrate-production` rouge | [`DEPLOY.md`](DEPLOY.md) § 7 ; l'ancienne API reste en service |
| job `deploy-api` rouge, ou API en retard | *Actions → « Déployer l'API » → Run workflow*, puis Render → *Events* |
| site cassé après une fusion | Netlify → *Deploys* → version précédente → *Publish deploy* ([`RUNBOOK.md`](RUNBOOK.md)) |
| ticket « Production : … » sur GitHub | il dit quoi faire et se ferme seul |
