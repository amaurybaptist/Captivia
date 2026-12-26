# Captivia — Guide de déploiement (Netlify + Render + Neon)

Ce guide décrit la mise en ligne gratuite de Captivia avec **build automatique relié à GitHub** (tâches DEP-01 et DEP-08 du `docs/PLAN-PRODUCTION.md`, §5). Les incidents, la rotation des secrets et la restauration des sauvegardes sont traités dans `docs/RUNBOOK.md`.

## 1. Architecture

```
Navigateur / App ──HTTPS──► Netlify (Next.js 16, CDN, previews de PR)
        │
        └────HTTPS──► Render Free « Captiviacaptivia-api » (Docker NestJS, Francfort)
                              │  URL « pooled » + TLS
                              ▼
                       Neon Free « captivia » (PostgreSQL, Francfort)

GitHub ─ push sur main ─► CI (tests, builds, smoke) ─► migrate-production (Neon)
        │                     └─ checks verts ─► Render : build Docker + déploiement automatiques
        └────────────────────────────────────► Netlify : build + publication automatiques
```

| Brique | Rôle | Déclencheur de déploiement |
|---|---|---|
| Netlify | Frontend `frontend/` (base du `netlify.toml`) | Push sur `main` (production), PR (deploy preview) |
| Render | API `backend/` (Blueprint `render.yaml`) | Push sur `main`, une fois **tous les checks GitHub verts** (`autoDeployTrigger: checksPass`) |
| Neon | PostgreSQL | Migrations par le job `migrate-production` de `.github/workflows/ci.yml` |

Ordre garanti sur `main` : la CI exécute ses jobs, puis `migrate-production` applique `prisma migrate deploy` sur Neon et contrôle que la base est à jour. Ce job tourne à **chaque** push sur `main` qui lance la CI, même sans changement du backend, et seulement si aucun autre job n'a échoué et si les tests du backend ont réussi sur ce même commit (ils tournent toujours sur `main`). Comme c'est un check du commit, Render ne déploie la nouvelle API **qu'après** la migration.

`migrate-production` est **rouge**, et Render ne déploie donc pas, si le secret `NEON_DATABASE_URL_DIRECT` manque, si ce n'est pas une URL PostgreSQL, ou si une migration ne s'applique pas. En dernier recours, l'API compare au démarrage ses migrations à celles de la base : en production, elle refuse de démarrer sur une base en retard, et Render garde la version précédente en service.

Adresse publique du site : **`https://captivia.net`**. `https://www.captivia.net` et l'ancienne `https://captivia-app.netlify.app` y renvoient en 301, chemin compris (`netlify.toml`). Détails : [`NETLIFY.md`](NETLIFY.md).

## 2. Prérequis

- Le dépôt GitHub de Captivia (droits administrateur : secrets, protection de branche, installation d'applications).
- Trois comptes gratuits : [Neon](https://neon.tech), [Render](https://render.com), [Netlify](https://netlify.com), tous connectés avec « Continue with GitHub ».
- Le domaine `captivia.net`, relié au site Netlify.
- Optionnel : Brevo (e-mails), Sentry (erreurs UE). Voir la matrice §5.

## 3. Mise en place pas à pas

### 3.1 Neon (base de données)
1. Créer un projet **`captivia`**, région **AWS Europe Central 1 (Francfort)**, base **`captivia`**.
2. Dans *Connect*, relever deux chaînes de connexion :
   - **Pooled** (hôte contenant `-pooler`) → pour l'API sur Render.
   - **Direct** (même hôte sans `-pooler`) → pour les migrations.
3. Ne jamais les committer. Elles vont uniquement dans le Dashboard Render et dans les secrets GitHub.

### 3.2 GitHub (environnement, secrets, variables)
1. *Settings → Environments → New environment* : **`production`**. *Deployment branches and tags → Selected branches* : **`main`** seulement. C'est cette règle qui empêche une branche ou une PR de lire les secrets de production, même si elle modifie un workflow. Pas de « Required reviewers » : la sauvegarde quotidienne et chaque migration attendraient une approbation.
2. Dans cet environnement, *Add environment secret*. Un secret de même nom créé au niveau du dépôt (*Secrets and variables → Actions*) est à **supprimer** ensuite : il resterait lisible depuis une PR.

| Secret | Valeur | Sans lui |
|---|---|---|
| `NEON_DATABASE_URL_DIRECT` | URL Neon **directe**. Collée par erreur avec `-pooler`, elle est convertie, et le journal le dit | `migrate-production` et « Seed production » échouent ; Render ne déploie plus ; aucune sauvegarde |
| `RENDER_DEPLOY_HOOK_URL` | adresse du *Deploy Hook* du service Render (§ 3.3) | L'API n'est pas mise en ligne par la CI : elle dépend du déclencheur de Render |
| `BACKUP_AGE_RECIPIENT` | clé **publique** age (`age1…`), voir `docs/RUNBOOK.md` §3 | Aucune sauvegarde : ticket « Sauvegarde de la base absente » |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | bucket Cloudflare R2 **privé**, réservé aux sauvegardes, avec suppression après 30 jours (*Object lifecycle rules*) et un jeton limité à ce bucket | Facultatifs, tous les quatre ou aucun : à défaut, la sauvegarde chiffrée devient un artefact GitHub gardé 30 jours. Le dépôt étant public, tout compte GitHub peut télécharger cet artefact ; seule la clé privée age permet de le lire |

3. *Secrets and variables → Actions → Variables* (facultatif) : `SITE_URL` et `API_URL`, lues par le workflow « Uptime ». Par défaut : `https://captivia.net` et `https://captiviacaptivia-api.onrender.com`.
4. *Settings → Advanced Security* : activer **Dependabot alerts** et **Dependabot security updates**. Les correctifs arrivent groupés, une PR par partie du dépôt (`.github/dependabot.yml`).

Workflows qui touchent la production, tous limités à `main` :

| Workflow | Quand | Ce qu'il fait |
|---|---|---|
| `ci.yml`, job `migrate-production` | push sur `main` | applique les migrations |
| `ci.yml`, job `deploy-api` ; `deploy-api.yml` | après les migrations ; à la main | mettent l'API en ligne sur Render, si elle est en retard |
| `seed-production.yml` | à la main | migrations puis catalogue |
| `backup.yml` | chaque jour, 03:17 UTC | sauvegarde, restauration de contrôle dans une base jetable, chiffrement, envoi |
| `uptime.yml` | chaque heure | contrôle le site et l'API en lecture anonyme |

`backup.yml` et `uptime.yml` préviennent par un **ticket GitHub** (*Issues*), ouvert au premier constat et fermé quand tout est rentré dans l'ordre, et non par un job rouge : un passage planifié se rattache au dernier commit de `main`, et un échec y bloquerait les déploiements Render. GitHub suspend les workflows planifiés d'un dépôt public après 60 jours sans activité : les réactiver dans *Actions*.

### 3.3 Render (API)
1. Dashboard → *New → Blueprint* → choisir le dépôt. Render lit `render.yaml` et décrit le service `Captiviacaptivia-api` (Docker, plan Free, Francfort, `/health`). Render reconnaît un service à son nom : changer `name` dans le fichier en créerait un second. `render.yaml` est le seul Blueprint du dépôt ; une valeur qui y est écrite remplace celle du Dashboard à la synchronisation.
2. Renseigner les variables marquées `sync: false` :
   - `DATABASE_URL` = URL Neon **pooled** + paramètres PgBouncer, par exemple :
     ```
     postgresql://USER:PASS@ep-xxxx-pooler.eu-central-1.aws.neon.tech/captivia?sslmode=require&pgbouncer=true&connect_timeout=15
     ```
     Le mode pooled est indispensable sur Render : Prisma ouvre plusieurs connexions et Neon limite les connexions directes. `pgbouncer=true` désactive les requêtes préparées incompatibles avec le mode transaction de PgBouncer.
   - `JWT_SECRET` = `openssl rand -base64 48` (32 caractères au moins). Le changer ne ferme pas les sessions : `docs/RUNBOOK.md` §4.1.
   - Facultatifs : `SENTRY_DSN`, `MAIL_HOST` (+ autres `MAIL_*`), les clés `VAPID_*`.
3. Vérifier `CORS_ORIGIN`, `FRONTEND_URL` et `PUBLIC_WEB_URL` : ils valent `https://captivia.net` dans `render.yaml` (`CORS_ORIGIN` garde aussi l'ancienne adresse et les origines de l'app mobile).
4. Le déploiement est piloté par `autoDeployTrigger: checksPass` : aucun Deploy Hook n'est nécessaire. Dans *Settings* du service, vérifier que le déclencheur est bien « After CI checks pass ».
5. Noter l'URL du service (`https://captiviacaptivia-api.onrender.com`). Si elle change, la reporter dans la variable GitHub `API_URL` (§3.2) et dans `NEXT_PUBLIC_API_URL` (§3.4).

**Mise en ligne automatique de l'API.** Le déclencheur de Render (« After CI Checks Pass ») attend toutes les vérifications posées sur le commit, y compris celles d'autres applications GitHub ; le 25 décembre 2026, il n'avait toujours pas déployé un commit dont toute la CI était verte. La CI peut lancer elle-même le déploiement, au bon moment (après les migrations), et contrôler qu'il aboutit :

1. Render → `Captiviacaptivia-api` → *Settings → Deploy Hook* : copier l'adresse. Elle suffit à déployer : c'est un secret, à ne coller nulle part ailleurs.
2. GitHub → *Settings → Environments → `production` → Add environment secret* : `RENDER_DEPLOY_HOOK_URL`, avec cette adresse.
3. Render → *Settings → Auto-Deploy* : **Off**, pour ne pas construire deux fois la même version. (Un appel du hook avec un commit précis le coupe de toute façon.)
4. *Actions → « Déployer l'API » → Run workflow* : le job devient vert quand `/health` renvoie la bonne version.

Ensuite, chaque fusion qui touche l'API la met en ligne. Une adresse perdue ou divulguée se remplace par *Regenerate hook*, puis à l'étape 2.

### 3.4 Netlify (frontend)
1. *Add new project → Import an existing project → GitHub* → choisir le dépôt. Le `netlify.toml` est détecté (base `frontend`, commande `npm run build`, Node 22). Nom du site : `captivia-app`. *Domain management* : `captivia.net` en domaine principal.
2. *Site configuration → Environment variables* : créer `NEXT_PUBLIC_API_URL` = URL de l'API Render, avec une valeur pour les contextes **Production** et **Deploy Previews**. Cette variable est lue **au build** : après modification, relancer un déploiement.
3. Activer les **Deploy Previews** (par défaut pour les PR). L'origine d'une preview (`https://deploy-preview-N--captivia-app.netlify.app`) n'est pas dans `CORS_ORIGIN` : les appels API des previews échoueront tant que l'API de staging (DEP-05) n'autorise pas ce motif, ou que l'origine n'est pas ajoutée à la main.
4. Les workflows GitHub ne déploient plus le front : `NETLIFY_AUTH_TOKEN` et `NETLIFY_SITE_ID` ne sont plus nécessaires.
5. **Apps mobiles (W6-09)** : créer aussi `APPLE_TEAM_ID` et `ANDROID_SHA256_CERT_FINGERPRINTS` (contexte **Production** ; `IOS_BUNDLE_ID` et `ANDROID_PACKAGE_NAME` seulement si l'identifiant diffère de `app.captivia`). Ces variables sont lues **au build** pour générer `/.well-known/apple-app-site-association` et `/.well-known/assetlinks.json` ; une valeur absente ou mal formée donne une 404 (jamais de fichier invalide). Après modification, relancer un déploiement, puis vérifier :

   ```bash
   curl -sI https://captivia.net/.well-known/apple-app-site-association   # 200, content-type: application/json, sans redirection
   curl -s  https://captivia.net/.well-known/assetlinks.json
   ```

   Le domaine des liens est celui de `NEXT_PUBLIC_SITE_URL` (`captivia.net`, fixé dans `netlify.toml`) ; le même figure dans *Associated Domains* (iOS) et l'`intent-filter` (Android), voir `docs/MOBILE.md` § 8.

### 3.5 Protection de `main`
*Settings → Branches → Add rule* sur `main` : PR obligatoire, checks requis (`test-backend`, `lint-backend`, `build-frontend`, `quality`, `e2e`, `scripts`, `audit (.)`, `audit (backend)`, `audit (frontend)`), branche à jour. Ne pas exiger `migrate-production`, `deploy-api` ni `docker-build` (ils ne tournent pas sur une PR). Un job ignoré (PR en brouillon, ou partie non modifiée : job `changes` de `ci.yml`) compte comme réussi pour GitHub ; la CI tourne au passage de la PR à « prête ».

## 4. Migrations : URL pooled ou directe ?

| Usage | URL | Pourquoi |
|---|---|---|
| API Render (runtime) | **Pooled** `-pooler` + `&pgbouncer=true&connect_timeout=15` | Beaucoup de connexions courtes ; réveil du calcul Neon (~1 s) toléré par `connect_timeout` |
| `prisma migrate deploy`, seed (GitHub Actions) | **Directe** (sans `-pooler`) | Les migrations utilisent des verrous consultatifs et des transactions longues, incompatibles avec PgBouncer en mode transaction |

## 5. Matrice des variables d'environnement

| Variable | Où | Valeur en production | Obligatoire |
|---|---|---|---|
| `DATABASE_URL` | Render | Neon **pooled** + `pgbouncer=true&connect_timeout=15` | Oui |
| `JWT_SECRET` | Render (`sync: false`) | `openssl rand -base64 48` (≥ 32 caractères) | Oui |
| `NODE_ENV` | Render | `production` | Oui |
| `CORS_ORIGIN` | Render | `https://captivia.net`, `https://www.captivia.net`, l'ancienne adresse et `capacitor://localhost,https://localhost` (app mobile), déjà dans `render.yaml` | Oui (*) |
| `FRONTEND_URL` | Render | `https://captivia.net` | Oui (*) |
| `PUBLIC_WEB_URL` | Render | `https://captivia.net` (liens des e-mails, pages publiques) | Oui (*) |
| `TRUST_PROXY` | Render | `true` | Oui |
| `CLIENT_IP_HEADER` | Render | `cf-connecting-ip` (voir § 5.1) | Oui : sans elle, les limites de débit comptent un nœud Cloudflare partagé, pas le visiteur |
| `HOST` | Render | `0.0.0.0` | Oui |
| `CACHE_TYPE`, `REDIS_ENABLED`, `LOG_LEVEL` | Render | `memory`, `false`, `info` | Défauts du Blueprint |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`, `MAIL_SECURE`, `MAIL_REQUIRE_TLS` | Render | Brevo | Oui dès W3-01. Sans `MAIL_FROM`, les rappels par e-mail ne partent pas |
| `SENTRY_DSN` | Render | projet Sentry UE | Recommandé |
| `OPERATOR_EMAILS` | Render | remplacé par `User.role` (W0-01) | — |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Render (`sync: false` ; clé publique servie par `GET /notifications/vapid-public-key`, rien côté Netlify) | `npm run vapid:generate` (backend/) | Dès W3-03 : les trois ou aucune. `VAPID_SUBJECT` commence par `mailto:` ou `https://` |
| `FCM_SERVICE_ACCOUNT_JSON` | Render (`sync: false`, secret) | clé JSON du compte de service Firebase **encodée en base64** (`base64 -w0 captivia-firebase-adminsdk-xxxx.json` ; Firebase → Paramètres du projet → Comptes de service → Générer une nouvelle clé privée). Push natif de l'app (W6-07) : Android via FCM, iOS via le relais APNs de FCM | Non : sans elle, push natif désactivé (journal info au démarrage), rappels locaux et Web Push inchangés. Dès la publication des apps |
| `FCM_PROJECT_ID` | Render (`sync: false`) | identifiant du projet Firebase (ex. `captivia-app`) | Non : `project_id` du JSON par défaut |
| `IAP_ENABLED`, `REVENUECAT_WEBHOOK_SECRET`, `REVENUECAT_ENTITLEMENT_ID`, `GOOGLE_PLAY_PACKAGE_NAME` | Render (`sync: false`) | RevenueCat (achats in-app, pas de Stripe — voir `docs/PAYMENTS.md`) | Dès la publication sur les stores |
| `SPECIESPLUS_API_TOKEN` | Render (`sync: false`) | jeton Species+ (api.speciesplus.net) | Non : sans jeton, `speciesPlus.status = "disabled"` sur la fiche législation |
| `QUIZ_ALIAS_SECRET` | Render (`sync: false`) | `openssl rand -hex 24` : clé des noms de joueur du classement (≥ 16 caractères) | Non : `JWT_SECRET` par défaut, et le changer renomme alors tous les joueurs |
| `GUEST_PURGE_ENABLED`, `GUEST_RETENTION_DAYS`, `MAINTENANCE_ENABLED`, `REMINDERS_ENABLED` | Render (`sync: false`) | vides (purges et rappels actifs, invités gardés 90 jours) | Non : `false` suspend la tâche (`docs/RUNBOOK.md`) |
| `AUTOMATION_ENABLED`, `AUTOMATION_SECRET`, `SCHEDULER_SECRET`, `SCHEDULER_URL` | Render (`sync: false`) | Réveil externe des rappels et de la maintenance : activation explicite, deux secrets distincts aléatoires base64url (au moins 32 caractères) et URL HTTPS exacte du Worker terminant par `/schedule` | Non : désactivé par défaut ; voir le runbook |
| `NCBI_API_KEY`, `NCBI_EMAIL` | Render (`sync: false`) | clé NCBI et e-mail de contact | Non : PubMed est public (3 req/s), la clé porte le quota à 10 req/s |
| `COMMUNITY_ENABLED` | Render (`sync: false`) | `false` tant que la communauté n'est pas ouverte | Non (défaut `false` : routes `/community/*` en 404) |
| `COMMUNITY_CONTACT_EMAIL` | Render (`sync: false`) | adresse du point de contact DSA (modération) | Obligatoire dès `COMMUNITY_ENABLED=true` |
| `COMMUNITY_HIDE_THRESHOLD`, `COMMUNITY_REPORT_MIN_ACCOUNT_AGE_DAYS`, `COMMUNITY_POSTS_PER_HOUR`, `COMMUNITY_COMMENTS_PER_MINUTE`, `COMMUNITY_UPLOADS_PER_HOUR` | Render (`sync: false`) | défauts 3, 7, 5, 5, 30 | Non |
| `COMMUNITY_MESSAGES_PER_MINUTE`, `COMMUNITY_MESSAGE_REQUESTS_PER_DAY` | Render (`sync: false`) | messages privés par compte et par minute (défaut 20), demandes à de nouvelles personnes par jour (défaut 10) | Non |
| `MEDIA_DRIVER` | Render (`sync: false`) | `s3` | Oui si `COMMUNITY_ENABLED=true` (refusé au démarrage sinon : disque éphémère) |
| `MEDIA_BUCKET`, `MEDIA_PUBLIC_BASE_URL` | Render (`sync: false`) | bucket R2 et son domaine public (`https://media.<domaine>` ou `https://pub-….r2.dev`) | Oui si `MEDIA_DRIVER=s3` |
| `MEDIA_PRIVATE_BUCKET` | Render (`sync: false`) | second bucket R2, sans accès public (différent de `MEDIA_BUCKET`) | Recommandé avec `MEDIA_DRIVER=s3` : images des contenus masqués |
| `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | Render (`sync: false`) | R2 : `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, `auto`, jeton API R2 (lecture/écriture limité au bucket), `false` | Clés : oui si `MEDIA_DRIVER=s3` |
| `MEDIA_MAX_BYTES` | Render (`sync: false`) | défaut 8 Mo (plafond 20 Mo) | Non |
| `NEXT_PUBLIC_API_URL` | Netlify | URL de l'API Render | Oui |
| `NEXT_PUBLIC_SITE_URL` | `netlify.toml` | `https://captivia.net` | Oui |
| `NEXT_PUBLIC_LEGAL_COMPANY_NAME`, `NEXT_PUBLIC_LEGAL_FORM`, `NEXT_PUBLIC_LEGAL_SIREN`, `NEXT_PUBLIC_LEGAL_ADDRESS`, `NEXT_PUBLIC_LEGAL_PHONE`, `NEXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR`, `NEXT_PUBLIC_LEGAL_CONTACT_EMAIL` | Netlify ; build mobile : GitHub Variables du même nom sans `NEXT_PUBLIC_` | identité de l'éditeur, telle qu'elle doit paraître dans les mentions légales | Oui avant l'ouverture : sans elles, les pages disent « information à venir », et le lien « Contact » disparaît |
| `NEXT_PUBLIC_LEGAL_VAT_NUMBER` | Idem | numéro de TVA | Non : la ligne est masquée |
| `NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER`, `NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER_LOCATION` | Idem | prestataire réellement réglé dans `MAIL_*` et lieu de traitement, par exemple `Brevo (Sendinblue SAS)` et `Union européenne` | Oui dès que `MAIL_*` est réglé |
| `NEXT_PUBLIC_LEGAL_REVIEWED` | Idem | `true` après relecture des documents par un professionnel du droit | Non : sinon un avertissement reste en tête des pages légales |
| `NEXT_PUBLIC_REVENUECAT_IOS_KEY`, `NEXT_PUBLIC_REVENUECAT_ANDROID_KEY` | Build mobile (GitHub Variables `REVENUECAT_IOS_KEY`, `REVENUECAT_ANDROID_KEY` → `mobile.yml`) ; inutiles sur Netlify | clés **publiques** RevenueCat (`appl_…`, `goog_…`) | Pour l'achat in-app : sans clé, l'app affiche « Abonnement indisponible » sur la plateforme concernée (voir `docs/PAYMENTS.md`) |
| `NEXT_PUBLIC_REVENUECAT_ENTITLEMENT_ID` | Build mobile | `premium` (défaut) : identique à `REVENUECAT_ENTITLEMENT_ID` | Non |
| `NEXT_PUBLIC_NATIVE_PUSH` | Build mobile (GitHub Variable `NATIVE_PUSH` → `mobile.yml`) ; inutile sur Netlify | `1` quand les projets natifs ont la configuration Firebase (secret `GOOGLE_SERVICES_JSON_BASE64`, `GoogleService-Info.plist`) | Non : sans elle, l'app n'enregistre aucun jeton push (rappels locaux seulement) ; ne **jamais** la poser sans Firebase (plantage Android, `docs/MOBILE.md` § 7.3) |
| `NEXT_PUBLIC_APP_STORE_URL`, `NEXT_PUBLIC_PLAY_STORE_URL` | Netlify | URL https des fiches App Store et Google Play | À la publication (sinon le site n'annonce aucune app et dit que Premium arrivera avec elle) |
| `NEXT_PUBLIC_SENTRY_DSN` | Netlify | projet Sentry UE | Recommandé |
| `NEXT_PUBLIC_AFFILIATE_LINKS` | Netlify ; variable de dépôt `AFFILIATE_LINKS` pour le build mobile | programmes d'affiliation acceptés, voir « Affiliation » plus bas : `FR.amazon=<identifiant>-21 FR.zooplus=https://www.awin1.com/cread.php?awinmid=<marchand>&awinaffid=<compte>&ued={url}` | Non : absent, les liens du magasin et des listes de matériel sont des liens ordinaires, sans commission ni mention |
| `NEXT_PUBLIC_COMMUNITY_ENABLED` | Netlify (et build mobile) | `false` tant que la communauté est fermée (aucune requête de détection) ; `true` à l'ouverture (lien depuis la landing) | Non : absent, l'app interroge `GET /community/rules` et n'affiche la communauté que si l'API répond (404 = fermée) ; une ouverture est gardée 12 h, une fermeture 1 minute. L'app visible recontrôle automatiquement une fermeture expirée, ainsi qu'au retour dans l'onglet (le navigateur journalise ce 404 dans la console : le fixer à `false` supprime la sonde) |
| `NEXT_PUBLIC_MEDIA_BASE_URL` | Netlify (et build mobile) | même valeur que `MEDIA_PUBLIC_BASE_URL` côté API (`https://media.<domaine>`) | Oui dès `COMMUNITY_ENABLED=true` avec `MEDIA_DRIVER=s3` : origine ajoutée à la CSP `img-src` ; absente, seule l'API (pilote local) est autorisée |
| `APPLE_TEAM_ID` | Netlify | Team ID Apple (10 caractères, developer.apple.com → Membership) | Pour les Universal Links iOS (W6-09) : sans elle, `/.well-known/apple-app-site-association` → 404 |
| `IOS_BUNDLE_ID` | Netlify | `app.captivia` (défaut, = `appId` de `capacitor.config.ts`) | Non |
| `ANDROID_PACKAGE_NAME` | Netlify | `app.captivia` (défaut) | Non |
| `ANDROID_SHA256_CERT_FINGERPRINTS` | Netlify | empreintes SHA-256 de la clé **Play App Signing** et de la clé d'**upload**, séparées par des virgules (`AA:BB:…`, voir `docs/MOBILE.md` § 8.4) | Pour les App Links Android (W6-09) : sans elle, `/.well-known/assetlinks.json` → 404 |
| `NEON_DATABASE_URL_DIRECT` | GitHub, environnement `production` | Neon **directe** | Oui (sinon aucun déploiement de l'API) |
| `RENDER_DEPLOY_HOOK_URL` | GitHub, environnement `production` | adresse du *Deploy Hook* Render (§ 3.3) | Recommandé : sans elle, la mise en ligne de l'API dépend du déclencheur de Render |
| `BACKUP_AGE_RECIPIENT` | GitHub, environnement `production` | clé publique age (`age1…`) | Oui (sinon aucune sauvegarde) |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | GitHub, environnement `production` | bucket R2 privé des sauvegardes (§ 3.2) | Recommandé |
| `API_URL`, `SITE_URL` | GitHub Variables | URL de l'API et du site | Non (défauts dans `scripts/ci/check-production.mjs`) |

Contrôler l'identité légale saisie dans Netlify, depuis `frontend/` :

```bash
netlify env:exec -- npm run legal:check
```

### 5.1 IP du visiteur et limites de débit

Une requête traverse Cloudflare, puis le répartiteur de Render, puis l'API. Avec `TRUST_PROXY=true` seul, `request.ip` est l'adresse d'un nœud Cloudflare : des inconnus partageaient les mêmes compteurs (création d'invité, connexion, filet global).

- `CLIENT_IP_HEADER=cf-connecting-ip` fait lire l'adresse écrite par Cloudflare (`backend/src/common/http/client-ip.ts`). Le navigateur ne peut pas la choisir : Cloudflare répond 403 (`error code: 1000`) à toute requête qui apporte déjà cet en-tête.
- `X-Forwarded-For` et `True-Client-IP` ne sont jamais utilisés : Cloudflare et Render les transmettent avec ce que le client y a écrit.
- L'en-tête est ignoré si la connexion ne vient pas d'un réseau privé (API exposée directement) : un avertissement `CLIENT_IP_HEADER ignoré` est journalisé une fois et la limite retombe sur `request.ip`.
- Ne pas définir la variable en local, sous Docker ou chez un hébergeur sans Cloudflare : l'en-tête y serait falsifiable. Toute autre valeur est refusée au démarrage.
- Une IPv6 est comptée par préfixe /64.

**Contrôle après déploiement**, depuis deux réseaux différents (Wi-Fi, puis 4G) : `curl -sI https://<api>/affiliate-stores | grep -i x-ratelimit-remaining`. Le compteur du second réseau ne doit pas continuer celui du premier.

### API externes : résilience et intégrations (W1-04, W3-05)

- **Client HTTP unique** (`backend/src/external/http/`) : timeout 5 s, 3 redirections max (https, hôtes publics), réponse ≤ 5 Mo, User-Agent `Captivia/1.0`. GBIF : 3 tentatives max (erreur réseau, 5xx ou 429) avec backoff + jitter, budget total 7,5 s.
- **Disjoncteur par fournisseur** (GBIF, Open Pet Food Facts, PubMed, Species+) : 5 échecs consécutifs ouvrent le circuit 30 s ; les appels échouent alors sans toucher le réseau et l'API se replie sur les `SpeciesProfile` locaux ou le cache périmé (conservé 7 jours). Une recherche ne renvoie jamais 500 ; un échec n'est jamais mis en cache. `GET /health/diagnostics` (opérateurs) donne l'état de chaque disjoncteur.
- **Species+** : intégration réelle, active uniquement si `SPECIESPLUS_API_TOKEN` est défini. Elle alimente la fiche législation.
- **Aucune route publique ne relaie ces API** : seules restent ouvertes les routes que le site ou l'app appellent. Les autres répondent 404 (`backend/test/closed-routes.e2e-spec.ts`).
- **PubMed** : intégration réelle, sans clé obligatoire (références affichées sur la fiche santé d'une espèce).
- **Amazon** : aucune API de produits (décision D-09 : la PA-API 5 est remplacée par la Creators API, qui exige un compte Associates actif) ; la route `/amazon/*` est retirée (404). Les liens d'achat ouvrent une recherche, sans API (ci-dessous).

### Affiliation

Le magasin et les listes de matériel ouvrent la recherche de l'article dans un magasin du pays de la personne (`frontend/src/lib/shop/shops.ts`). Chaque lien rapporte une commission dès que le programme est réglé :

1. Ouvrir les comptes : **Amazon** (un compte par site : amazon.fr, amazon.com.be, amazon.de…), et la régie **Awin** pour zooplus et Maxi Zoo (France et Belgique). Chaque marchand accepte ou refuse la candidature.
2. Poser `NEXT_PUBLIC_AFFILIATE_LINKS` dans Netlify, un programme par magasin et par pays, séparés par des espaces : `PAYS.magasin=valeur`. `PAYS` et `magasin` sont ceux de `shops.ts` ; Amazon prend l'identifiant de suivi seul, une régie l'adresse de son lien profond avec `{url}` à la place de la page du marchand. Une entrée mal formée est ignorée.
3. Republier le site, puis suivre un lien : l'adresse d'arrivée porte l'identifiant.

Réglé, un lien devient `rel="sponsored"`, laisse voir l'origine du clic (exigée par les programmes), porte « Lien affilié » dans le magasin, et l'avertissement s'affiche sous la liste ; la page Transparence et les mentions légales nomment les enseignes. Les listes de matériel préfèrent le magasin affilié du pays s'il couvre le rayon. La table `AffiliateStore` et `GET /affiliate-stores` ne sont plus lues par le site.

(*) Obligatoires en production : l'API refuse de démarrer sans elles. Elles sont fournies par `render.yaml` ; ne pas les supprimer du Blueprint ni du Dashboard.

**Réglage facultatif incomplet** (e-mails, notifications du navigateur) : l'API démarre, la fonction reste éteinte. Le journal du démarrage dit quoi corriger, sans citer de valeur (« Réglages à corriger : notifications du navigateur : VAPID_PRIVATE_KEY manque »), et `GET /health/diagnostics`, réservé aux opérateurs, donne la même liste.

### Communauté : stockage des médias (Cloudflare R2)

Le volet communauté reste **désactivé** (`COMMUNITY_ENABLED=false`) tant que la modération n'est pas prête (`docs/RUNBOOK.md`, « Modération de la communauté »). Pour l'ouvrir :

1. **Cloudflare → R2** : créer le bucket `captivia-media` (juridiction **UE** si proposée). Offre gratuite : 10 Go de stockage, sortie gratuite.
2. **Accès public en lecture** : *Settings → Public access* : brancher un domaine personnalisé (`media.<domaine>`, recommandé) ou activer l'URL `r2.dev` (limitée en débit, pour essai). Cette URL devient `MEDIA_PUBLIC_BASE_URL`. Les clés sont aléatoires (`<uuid>.webp`), les objets servis avec `Cache-Control: public, max-age=86400` (24 h au plus après une suppression).
3. **Jeton API** : *R2 → Manage API tokens → Create* : permission *Object Read & Write*, restreinte au bucket. Reporter l'Access Key ID et le Secret dans Render (`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`), l'endpoint S3 du compte dans `S3_ENDPOINT`, `S3_REGION=auto`.
4. Render : `MEDIA_DRIVER=s3`, `MEDIA_BUCKET=captivia-media`, `COMMUNITY_CONTACT_EMAIL`, puis `COMMUNITY_ENABLED=true`. L'API refuse de démarrer si une variable du pilote manque.
5. **Images des contenus masqués** (recommandé) : créer un second bucket `captivia-media-masquees` **sans accès public**, l'ajouter au jeton, puis `MEDIA_PRIVATE_BUCKET=captivia-media-masquees` sur Render. Masquer une publication y déplace ses images, la rétablir les remet dans le bucket public ; l'auteur et les opérateurs les lisent entre-temps par l'API. Sans cette variable, l'adresse directe d'une image masquée continue de répondre jusqu'à la suppression du contenu.
6. Contrôle : publier une photo depuis un compte de test vérifié, ouvrir l'URL de l'image (format WebP, aucune métadonnée), la supprimer et vérifier qu'elle disparaît du bucket.

Tout stockage compatible S3 convient (AWS S3 : `S3_ENDPOINT` vide et région réelle ; MinIO : `S3_FORCE_PATH_STYLE=true`). Le pilote `local` (`MEDIA_LOCAL_DIR`, défaut `var/media`, images servies par `GET /community/media/:key`) est réservé au développement et aux tests. Le site n'affiche que les images de `NEXT_PUBLIC_MEDIA_BASE_URL` (CSP `img-src`, voir plus bas).

## 6. Premier déploiement et seed

1. Créer d'abord les secrets du § 3.2, puis fusionner la PR sur `main`. Observer *Actions → CI* : les jobs de test et de build, puis `migrate-production`.
2. Une fois `migrate-production` vert, le job `deploy-api` lance le build Docker de Render (3 à 6 min) et attend la nouvelle version ; sans son secret, Render démarre de lui-même (§ 3.3). Vérifier `https://<api>/health` (réponse 200). Le premier démarrage après une veille prend 30 à 60 s.
3. Netlify construit le site en parallèle, sans attendre l'API (§ 6.1). Ouvrir `https://captivia.net`, puis `https://captivia-app.netlify.app/agenda` : la page s'affiche à la nouvelle adresse.
4. **Seed du catalogue** (idempotent ; à relancer après une livraison qui change les fiches, juste après la migration) : *Actions → « Seed production » → Run workflow*. Il applique `prisma migrate deploy` puis `prisma db seed` (espèces, races, magasins affiliés).
5. Contrôles : recherche d'espèce, inscription d'un compte de test, ajout d'un animal. Vérifier dans les logs Render l'absence d'erreur CORS ou de connexion à la base.
6. Créer un monitor **UptimeRobot** gratuit (HTTP, toutes les 5 min) sur `<API_URL>/health` : il garde l'API Render éveillée et alerte par e-mail en cas de panne. `/health` n'interroge pas la base ; mais une API toujours éveillée fait tourner en continu le planificateur de rappels, dont chaque lecture sort la base de veille. Deux jours plus tard, lire *Neon → Usage* : si les heures de calcul, rapportées au mois, dépassent l'offre (§ 8), supprimer ce monitor. Le workflow « Uptime » le complète (adresse publique, base, notifications, version déployée), sans le remplacer.
7. Lancer *Actions → « Database Backup » → Run workflow*, puis *« Uptime » → Run workflow* : aucun ticket ne doit rester ouvert.

### 6.1 Livraison où le site a besoin de la nouvelle API

Netlify publie le site quelques minutes après la fusion ; l'API, elle, attend la CI, la migration puis la construction de Render, soit une demi-heure environ. Entre les deux, le nouveau site parle à l'ancienne API. Sans importance pour un correctif ; pour une livraison qui ajoute des écrans et leurs routes, retenir le site :

1. Avant la fusion, Netlify → *Deploys* → *Lock to stop auto publishing* : la version en ligne ne bouge plus, les suivantes sont construites sans être publiées.
2. Fusionner. Attendre que `curl -s https://captiviacaptivia-api.onrender.com/health` renvoie dans `version` le commit fusionné.
3. Netlify → *Deploys* → le déploiement de ce commit → *Publish deploy*, puis *Unlock to start auto publishing*.

Les migrations restent compatibles avec la version précédente de l'API (§ 7) : l'ancien site et l'ancienne API continuent de fonctionner pendant l'attente.

## 7. Retour arrière (rollback)

Toujours commencer par **identifier si la base a changé** : un rollback de code ne défait pas les migrations.

**API (Render)** : service `Captiviacaptivia-api` → *Events / Deploys* → choisir le dernier déploiement sain → **Rollback**. Cela redémarre l'ancienne image sans rebuild et **désactive l'auto-déploiement** du service (comportement actuel de Render, à vérifier dans l'interface) : après correction sur `main`, réactiver l'auto-déploiement (*Settings → Auto-Deploy*) ou utiliser *Manual Deploy → Deploy latest commit*. Si le secret `RENDER_DEPLOY_HOOK_URL` est en place, la prochaine fusion, même d'un changement du site, remettrait en ligne la version fautive : ne rien fusionner d'autre que le correctif.

**Site (Netlify)** : *Deploys* → choisir le déploiement précédent → **Publish deploy**. Cela verrouille la production sur ce déploiement (les nouveaux pushs ne sont plus publiés) ; cliquer sur **Unlock to start auto publishing** une fois le correctif prêt.

**Base de données** : les migrations Prisma ne se « dé-jouent » pas en production. Règle **expand / contract** : chaque migration doit rester compatible avec la version N-1 de l'API.
- *Expand* (déploiement N) : ajouter colonnes/tables nullables ou avec valeur par défaut, nouveaux index ; ne rien supprimer ni renommer ; l'API N écrit dans l'ancien et le nouveau schéma si nécessaire.
- *Contract* (déploiement N+1, après stabilisation) : supprimer les colonnes et tables devenues inutiles, durcir les contraintes (`NOT NULL`).
- Renommer = ajouter la nouvelle colonne, copier les données, basculer le code, supprimer l'ancienne dans une livraison ultérieure.
- Ainsi, le rollback Render vers N-1 reste sûr après une migration « expand ». Catalogue du 22 décembre 2026 : retour arrière prêt, `docs/RUNBOOK.md` § 3.6. Pour toute autre migration destructive erronée : restaurer depuis la branche Neon / l'historique PITR (voir DEP-03 et `docs/RUNBOOK.md` §3).

Un déploiement dont le check `migrate-production` échoue n'est **pas** déployé par Render (checks non verts) : corriger la migration et repousser.

## 8. Limites des offres gratuites

| Service | Limites à connaître |
|---|---|
| **Render Free** | Mise en veille après 15 min sans trafic (réveil 30–60 s) ; 750 h d'instance par mois (un ping UptimeRobot toutes les 5 min la garde éveillée ≈ 744 h) ; 512 Mo de RAM, 0,1 CPU ; pas de commande *pre-deploy* (d'où les migrations côté GitHub Actions) ; système de fichiers éphémère ; builds plus lents. |
| **Neon Free** | Stockage et heures de calcul plafonnés par projet ; calcul suspendu après quelques minutes d'inactivité (réveil ≈ 1 s) ; historique de restauration (PITR) très court ; nombre de connexions limité (d'où le pooler). |
| **Netlify** | Quotas mensuels de builds, de bande passante et de fonctions (modèle à crédits) ; les previews de PR consomment des builds. |
| **GitHub Actions** | Minutes gratuites tant que le dépôt est public. S'il redevient privé : 2 000 min/mois, dont ~750 pour « Uptime » (une exécution par heure, arrondie à la minute) et ~100 pour les sauvegardes. |

Les chiffres exacts évoluent : les vérifier sur les pages de tarifs de chaque fournisseur.

## 9. Quand passer en payant

Passer en payant **dès qu'il y a des utilisateurs réels** ou que l'un de ces signaux apparaît :
- Render Free : latence de réveil visible, quota de 750 h dépassé, 512 Mo insuffisants (erreurs OOM) → **Render Starter** (pas de veille, commande *pre-deploy* `npx prisma migrate deploy` possible, ce qui permettra de supprimer `migrate-production`). Supprimer alors le monitor de réveil (garder la supervision).
- Neon Free : stockage ou heures de calcul proches du plafond, besoin d'un PITR plus long (RPO du plan : 24 h) → **Neon Launch**.
- Netlify : builds ou bande passante épuisés en cours de mois → plan Pro.
- Obligations légales et d'exploitation (sauvegardes, SLA, journaux) : voir DEP-03 (sauvegardes) et la checklist go-live du plan §7.

## 10. Sécurité : CSP et en-têtes HTTP (W4-08)

Source unique : `frontend/src/lib/csp.ts` (module pur, testé dans `src/lib/__tests__/csp.test.ts`), utilisé par `frontend/next.config.ts` (en-têtes du site, toutes les routes) et par `frontend/scripts/build-mobile.mjs` (balise `<meta>` de l'app Capacitor). Les valeurs dépendent de `NEXT_PUBLIC_API_URL` et `NEXT_PUBLIC_SENTRY_DSN`, **lues au build** : un changement de ces variables impose un nouveau build Netlify.

**CSP de production du site** (exemple avec l'API Render et Sentry UE) :

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://upload.wikimedia.org https://inaturalist-open-data.s3.amazonaws.com https://static.inaturalist.org https://api.gbif.org;
font-src 'self'; connect-src 'self' https://captiviacaptivia-api.onrender.com https://o….ingest.de.sentry.io;
worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';
frame-ancestors 'none'; upgrade-insecure-requests
```

- `connect-src` : le site, l'origine de l'API et, seulement si un DSN est défini, l'origine d'ingestion Sentry. Le backend local (`localhost:3001`) n'y figure qu'en développement.
- `img-src` : photos locales (`/images`), `data:` (photo compressée, QR code), `blob:` (aperçus) et les seuls hôtes de photos d'espèces (`SPECIES_IMAGE_HOSTS`). `pickSpeciesPhoto` ignore les médias GBIF servis ailleurs (la fiche prend la photo suivante ou la silhouette), donc la CSP ne bloque jamais une photo affichée. Ajouter un hébergeur = l'ajouter à `SPECIES_IMAGE_HOSTS`. Une URL de photo saisie à la main par un utilisateur et hébergée ailleurs n'est pas affichée (silhouette).
- Polices : auto-hébergées par `next/font` (`font-src 'self'`). Service worker Web Push : `worker-src 'self'` (la souscription push ne passe pas par `connect-src`). `/.well-known/*` et le manifeste sont servis par le site.
- `img-src` (communauté) : l'origine de `NEXT_PUBLIC_MEDIA_BASE_URL` (bucket public des images des membres), sinon celle de l'API (pilote `local`, `GET /community/media/:key`). `isAllowedMediaUrl` (`src/lib/community.ts`) n'affiche que ces images ; toute autre adresse est remplacée par une silhouette.
- `upgrade-insecure-requests` est omis en développement et face à une API en `http` (smoke E2E local).
- `'unsafe-eval'` n'est présent qu'en `next dev` (React s'en sert pour les piles d'erreur) ; jamais en production.

**Autres en-têtes** : `Strict-Transport-Security: max-age=63072000; includeSubDomains` (production ; **sans** `preload`, inscription difficilement réversible), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (doublon de `frame-ancestors`), `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` (le site n'utilise pas la caméra : l'import de photo passe par un sélecteur de fichier ; dans l'app native, la caméra passe par le plugin Capacitor).

**Pourquoi `'unsafe-inline'` reste dans `script-src` du site (compromis nonce / hachages)** — mesure sur le build Next 16.3 : chaque page HTML contient plusieurs scripts inline (4 sur l'accueil `/fr`), dont les charges RSC propres à la page (`self.__next_f.push([1,"…"])`, jusqu'à ~100 Ko) ; le contenu varie selon la page et la locale.
- *Nonce* (`proxy.ts`) : Next ne pose le nonce qu'au rendu serveur, ce qui impose le rendu **dynamique** de toutes les pages (149 pages aujourd'hui pré-rendues). Plus de cache CDN Netlify, une exécution de fonction par vue, réveils plus lents : trop coûteux sur l'offre gratuite, pour un site sans contenu tiers ni script externe.
- *Hachages* : ils devraient figurer dans l'en-tête, or `headers()` est figé avant le build et commun à toutes les pages. L'option expérimentale `experimental.sri` n'ajoute que des attributs `integrity` aux fichiers `/_next/static` (même origine) et ne couvre pas les scripts inline.
- Retenu : pages statiques, `script-src 'self' 'unsafe-inline'` **sans** `'unsafe-eval'`, sans aucune origine de script externe ; le reste de la politique (`object-src 'none'`, `base-uri`, `form-action`, `frame-ancestors`, `connect-src` minimal) limite l'exploitation d'une éventuelle injection. Le rendu de React échappe le contenu, et aucun `dangerouslySetInnerHTML` ne sert hors JSON-LD (échappé). À réévaluer si Next sait un jour poser des hachages sur les pages statiques.

**App mobile** : l'export statique est entièrement connu après le build, donc `build-mobile.mjs` calcule les hachages SHA-256 des scripts inline de **chaque** page et les place dans sa `<meta>` : `script-src` sans `'unsafe-inline'` ni `'unsafe-eval'`. Mêmes directives que le site, plus les origines de la WebView (`capacitor://localhost`, `https://localhost`), sans `frame-ancestors` (ignorée en `<meta>`). Le pont natif de Capacitor est injecté hors CSP (script de démarrage de document, ou inséré avant la balise `<meta>`).

**Vérifier en production** : `curl -sI https://<site>/ | grep -iE 'content-security|strict-transport|permissions-policy'`. Les tests E2E smoke échouent sur toute violation CSP (console ou événement `securitypolicyviolation`, voir `frontend/e2e/support/test.ts`).

**Caches du navigateur** : `frontend/src/lib/http-headers.ts`, repris dans `netlify.toml` (un test compare les deux). Fichiers à empreinte (`/_next/static`, `/quiz/images`) : un an, sans relecture. `/images`, `/textures`, `/badges` : 7 jours ; `/brand`, `/icons` : un jour. Ensuite, le navigateur affiche sa copie et la renouvelle en arrière-plan. Remplacer une image sous le même nom met donc jusqu'à 7 jours à se voir : pour un effet immédiat, changer le nom. `/sw.js` est relu à chaque visite. Aperçus de PR : `X-Robots-Tag: noindex`.

**API (NestJS)** : `helmet()` pose ses propres en-têtes (CSP par défaut `default-src 'self'`…, HSTS un an) sur des réponses JSON ; ils n'interviennent pas dans le chargement du site et ne sont pas modifiés.
