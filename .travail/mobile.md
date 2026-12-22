# Notes du lot « mobile » (branche `travail/mobile`)

## Ce qui change pour la personne
- L'app native démarre : elle restait bloquée sur l'écran de chargement. Si le stockage du téléphone ne répond pas en 2 s, elle s'ouvre quand même ; une session d'invité lue en retard est reprise, et « Essayer sans compte » attend cette lecture (8 s au plus) au lieu de remplacer l'ancienne.
- Carnet, export des données, image et plan de l'atelier d'habitat : la feuille de partage du téléphone s'ouvre avec le fichier. Le message de réussite n'apparaît qu'après le partage ; refermer la feuille n'est pas une erreur. Sur le site, le téléchargement est inchangé.
- Les liens de captivia.net et de l'adresse Netlify s'ouvrent sur la bonne page, dans la langue du lien ; les pages légales vont dans le navigateur.
- Android 15/16 : contenu bord à bord, barres du système accordées au thème choisi dans l'app, bouton retour, clavier.
- Une photo prise pendant qu'Android fermait l'app est rendue à l'écran qui l'attendait (même compte, moins d'une heure). Le reste du formulaire est à ressaisir : le message le dit.
- Carnet sur petit écran : la date d'édition ne sort plus de la feuille.

## Décisions
- Écran de bienvenue natif supprimé : accueil unique sur « Aujourd'hui », comme « coquille ».
- Un plugin Capacitor n'est jamais renvoyé par une promesse ; un test parcourt `src/` et échoue si cela revient.
- Projet Android versionné (`frontend/mobile/android`). Le projet iOS ne l'est pas : `npx cap add ios`, puis `npm run ios:prepare`.
- Export : un seul fichier de textes par langue, pas d'AVIF, fichiers propres au site retirés.
- `store:check` signale les fonctions annoncées mais absentes du code ; avec `--release`, c'est un échec.

## Contrôles exécutés
- tsc : 0 erreur. Jest complet : 1 331 tests verts (tests backend non lancés, backend non modifié). eslint : 0 erreur, sauf 4 dans `e2e/support/serve.js`, déjà présentes sur la base.
- 9 parcours natifs sur 9 dans Chromium, sur l'export statique, avec un pont Android simulé. Les 3 de démarrage échouaient sur l'ancien export.
- Export 188 Mo (334 auparavant) : quiz 129, images 23, `_next` 10,8, environ 4 par langue, textures 1.
- Gradle : APK de debug 173 754 113 octets, AAB non signé 168 942 652 octets (limite Google Play : 200 Mo).
- Fusion d'essai avec « coquille » : compilation, tests et parcours natifs verts, sauf `/hors-ligne` à déclarer (ci-dessous). Relecture sans réseau vérifiée sur cet export : accueil, fiche, agenda et carnet, avec la date des données.

## Non vérifié
- Aucun essai sur téléphone ni émulateur : barres, clavier, écran de lancement, photo restaurée, achats et push restent à voir sur appareil.
- Xcode et le build iOS (Mac requis). Workflow `mobile.yml` : syntaxe valide, jamais lancé.
- Traductions des fiches de/es/it/pt : pas de relecture par une personne de langue maternelle.

## Relectures adverses
Quatre passes. Les constats sérieux des trois premières sont corrigés avec des tests : photo d'un nouvel animal selon l'ordre d'arrivée, session d'invité relue en retard, lien de lancement rejoué après un rechargement, session ouverte dans un autre onglet du site. La quatrième, limitée au dernier correctif, ne trouve rien de sérieux.

Limites acceptées : si le stockage natif met plus de 8 s à répondre, la session d'invité de l'appareil peut être remplacée et la photo en attente abandonnée. Dans le quiz (`AnimalQuiz.tsx`, lot « quiz »), « se connecter » recharge toute l'app ; `Link` serait préférable.

## Fusion
### « coquille » (11 conflits)
- `package.json`, `src/lib/config.ts` : garder les deux côtés. Messages : union.
- `[locale]/layout.tsx` : `app-launch.js` de coquille et `<IntlProvider locale={locale}>` de ce lot ; adapter `locale-layout-theme.test.ts` (`Script, Script, IntlProvider`).
- `build-mobile.mjs` : garder `bootstrapScript` de `mobile-bootstrap.mjs`, le fond par `data-theme`, le contrôle de `HOME_ROUTE`, `pruneOut` et `reportWeight`.
- `docs/MOBILE.md` : garder ce lot, ajouter la puce « Hors ligne » du § 9.
- Déclarer `/hors-ligne` dans la liste de `mobile-routes.test.ts`. Garder les appels `forgetOfflineData` et `safeFetch` de coquille.
### « suivi »
- Les deux lots créent `src/lib/save-file.ts` : garder celui-ci. Dans `depenses/ExpensesView.tsx`, remplacer `saveTextFile({ fileName, content, type, title })` par `saveOrShareFile(new Blob([content], { type }), fileName, title)`, et adapter le mock de `expenses.test.tsx`.
- `deep-links.ts` : union (`/depenses` et sa query `animal`, `mes-animaux/<id>/releves`).
### Autres
- « vitrine » : `build-mobile.mjs` (listes d'exclusion : prendre les siennes pour la 404 et les images de partage, plus celles de ce lot), `layout.tsx`, messages.
- « jeu-habitat » : `HabitatStudio.tsx`, imports voisins, garder les deux.
- « quiz » : images de 129 à 24 Mo, donc un AAB nettement plus léger ; messages en union.
- Toute nouvelle page se déclare dans `deep-links.ts`, `mobile-bootstrap.mjs`, `APP_LINK_PATHS`, le manifeste Android et `docs/MOBILE.md` § 8.1 ; le test `mobile-routes` nomme ce qui manque. Attendu : `/jeu/habitat`, `/depenses`, `/sources-et-licences/photos-du-quiz`, `/accessibilite`, `/dangers`, avis « animal perdu » (adapter aussi `FEATURES` dans `check-store-texts.mjs`).

### Fichiers d'autres lots touchés
`local-reminders.ts` et `agenda/page.tsx` (soins) ; `[locale]/layout.tsx`, `AuthContext.tsx`, `mes-animaux/page.tsx`, `guest.ts`, `eslint.config.mjs`, `docs/DESIGN.md`, messages.

## Documents et configuration à mettre à jour ailleurs
- `docs/RUNBOOK.md` et `docs/PLAN-PRODUCTION.md` citent l'adresse Netlify et l'écran de bienvenue natif. `docs/DEPLOY.md` et `render.yaml` citent encore Netlify ; la production accepte déjà `https://captivia.net` (vérifié par GET).
- `docs/MESSAGING.md` § 8 : « Bientôt : communauté », retiré des fiches.
- Registre des traitements : données gardées sur l'appareil (coquille) et note de photo en attente (identifiant du compte et de l'animal, une heure de validité).

## Actions du propriétaire
1. Mac avec Xcode : `docs/MOBILE.md` § 2.2.
2. Comptes Apple Developer et Google Play ; raison sociale et e-mail de contact des fiches.
3. Clé de signature Android, puis secrets GitHub `ANDROID_KEYSTORE_BASE64`, mots de passe et alias (§ 10).
4. Netlify : `APPLE_TEAM_ID` et `ANDROID_SHA256_CERT_FINGERPRINTS`, sans lesquels les liens n'ouvrent pas l'app.
5. Firebase/APNs pour les notifications distantes, RevenueCat pour les achats.
6. Captures d'écran et visuel Google Play ; relecture native des fiches.
7. Essais sur appareils, puis `npm run store:check -- --release` avant de soumettre.
