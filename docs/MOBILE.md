# Applications mobiles (Android / iOS) — Capacitor 7

Vague 6 du plan (`docs/PLAN-PRODUCTION.md`), décision **D-11** : le web reste une PWA ; iOS et Android
embarquent l'**export statique** du frontend Next.js dans Capacitor 7. L'app ne charge **jamais** de
contenu distant (`server.url` interdit : rejet Apple 4.2). Elle parle à l'API publique comme le site web.

Capacitor est la seule voie. Le gabarit Expo vierge de `apps/mobile` (paquet `net.captivia.app`), jamais
utilisé, a été supprimé : l'identifiant de l'app est `app.captivia`, et il ne change plus une fois publié.

| Élément | Emplacement |
| --- | --- |
| Configuration Capacitor | `frontend/capacitor.config.ts` (appId `app.captivia`, webDir `out`) |
| Cible d'export | `frontend/next.config.ts` (branche `MOBILE_BUILD=1`) |
| Script de build | `frontend/scripts/build-mobile.mjs` (`npm run build:mobile`) |
| Routes propres à l'app | `frontend/mobile/app/**` (overlays copiés dans `src/app` pendant le build) |
| Projet Android | `frontend/mobile/android` (versionné) |
| Projet iOS | `frontend/mobile/ios`, à créer sur un Mac à partir de `frontend/mobile/ios-template` (§ 2.2) |
| Couche plateforme | `frontend/src/lib/platform.ts` |
| Icônes, splash, icône de notification | `frontend/mobile/assets/` (sources), script `frontend/scripts/make-mobile-assets.mjs` (§ 11) |
| Push natif FCM / APNs (W6-07) | `frontend/src/lib/native-push.ts`, `backend/src/notifications/` (`native-push-sender.ts`, `fcm-client.ts`, `device-tokens.*`) (§ 7.3) |
| Fiches store, déclarations, âge | `docs/store/` (§ 12), six langues |
| CI | `.github/workflows/mobile.yml` (manuel ; APK de debug, AAB signé optionnel) (§ 10) |

## 1. Prérequis

- **Node 22** (comme le web) et `npm ci` dans `frontend/`.
- **Android** : Android Studio récent, SDK **API 36** (`compileSdk`/`targetSdk 36`, exigence Play 2026),
  JDK 21. Variable `ANDROID_HOME` définie.
- **iOS** : macOS + **Xcode 26** (SDK iOS 26, exigé par l'App Store depuis avril 2026), CocoaPods ou
  Swift Package Manager. iPhone seulement en v1.
- **Comptes stores (W6-01, à lancer dès J1)** : Apple Developer Program (99 $/an) et Google Play Console
  (25 $), tous deux au nom de l'**organisation** (numéro D-U-N-S) pour éviter le test fermé obligatoire
  de 12 testeurs / 14 jours des comptes personnels. Contrats « Paid Apps » et fiscalité signés.

## 2. Build et synchronisation

```bash
cd frontend
NEXT_PUBLIC_API_URL=https://captiviacaptivia-api.onrender.com npm run build:mobile   # → out/
npx cap sync                                                       # copie out/ + plugins dans les projets natifs
npx cap open android   # ou: npx cap open ios
```

### 2.1 Android

Le projet est versionné : après `npm ci` et `npm run build:mobile`, `npx cap sync android` copie `out/` et les
plugins, puis :

```bash
cd mobile/android
./gradlew assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
./gradlew bundleRelease     # app/build/outputs/bundle/release/app-release.aab
```

`bundleRelease` signe l'AAB si `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` et
`ANDROID_KEY_PASSWORD` sont définies ; sinon l'AAB n'est pas signé. `ANDROID_VERSION_CODE` et `ANDROID_VERSION_NAME`
fixent la version. Ne sont jamais versionnés : `app/src/main/assets/public`, `google-services.json`,
`local.properties` et les keystores (`mobile/android/.gitignore`).

Tailles relevées le 22 décembre 2026 : export 188 Mo (quiz 129, images 23, code 11, six langues 24), APK de debug
174 Mo, AAB non signé 169 Mo. Google Play refuse un téléchargement de plus de 200 Mo. Relancer Gradle sur un APK existant laisse des trous dans le
fichier : supprimer `app/build` avant de mesurer.

### 2.2 iOS (Mac requis)

```bash
npx cap add ios --packagemanager SPM   # crée frontend/mobile/ios
npm run ios:prepare                    # gabarits : autorisations en six langues, liens, confidentialité, iPhone seul
npm run assets:mobile                  # icônes et écran de lancement
npx cap sync ios && npx cap open ios
```

Reste à faire dans Xcode, puis à versionner avec `mobile/ios` :

1. groupe *App*, *Add Files to "App"* : `PrivacyInfo.xcprivacy` et les six `InfoPlist.strings`, cible *App* cochée ;
   ajouter les langues au projet (*Info*, *Localizations*) ;
2. *Signing & Capabilities* : équipe, *Associated Domains* (§ 8.2), *Push Notifications* (§ 7.3.3), *In-App Purchase* ;
3. paquet `FirebaseMessaging` et `GoogleService-Info.plist`, seulement avec le push (§ 7.3.3) ;
4. essai sur iPhone, puis *Product*, *Archive* et *Generate Privacy Report*.

### 2.3 Variables de build

`NEXT_PUBLIC_API_URL` est **obligatoire** : il est inliné dans le bundle et ajouté au `connect-src` de la
CSP. `NEXT_PUBLIC_SENTRY_DSN` est facultatif (même rôle que sur le web). `NEXT_PUBLIC_REVENUECAT_IOS_KEY` /
`NEXT_PUBLIC_REVENUECAT_ANDROID_KEY` ouvrent l'achat intégré (§ 6) ; le SDK appelle RevenueCat depuis le
code natif, hors de la WebView : rien à ajouter à la CSP. `NEXT_PUBLIC_NATIVE_PUSH=1` active le push
natif (§ 7.3), uniquement avec la configuration Firebase dans les projets natifs ; FCM et APNs sont
joints par le code natif : rien à ajouter à la CSP non plus.

### Ce que fait `npm run build:mobile`

1. Écarte temporairement les fichiers web incompatibles avec `output: 'export'` :
   `src/proxy.ts` (middleware next-intl), `src/app/api/**`, `src/app/.well-known/**` (fichiers
   d'association, servis par le site), `src/app/global-not-found.tsx` (404 du
   site), les images de partage (`[locale]/og.jpg`, `og/`), le layout SEO de `species/[id]` (fetch API), `robots.ts`, `sitemap.ts`.
2. Copie les overlays de `mobile/app/**` dans `src/app/**`.
3. Lance `next build` avec `MOBILE_BUILD=1` : `output: 'export'`, `trailingSlash: true`,
   `images.unoptimized`, sans `headers()`/rewrites, `NEXT_PUBLIC_MOBILE_BUILD=1` inliné.
4. Restaure **toujours** l'arborescence (bloc `finally`, SIGINT/SIGTERM, journal
   `mobile/.build-journal.json`). Après un `kill -9` : `node scripts/build-mobile.mjs --restore`
   (le build suivant restaure aussi automatiquement). Ne pas lancer `next dev` en même temps.
5. Post-traite `out/` : écrit `out/index.html` (amorce), injecte la CSP en `<meta>` (MOB-16, W4-08 :
   construite par `src/lib/csp.ts`, avec les hachages SHA-256 des scripts inline de chaque page, sans
   `'unsafe-inline'` ni `'unsafe-eval'` pour les scripts ; voir `docs/DEPLOY.md` § 10) et un script de
   normalisation d'URL en tête de chaque page, vérifie la présence des 6 locales.

Le build web (`npm run build`, sans `MOBILE_BUILD`) est **inchangé** : même `output: 'standalone'`,
mêmes en-têtes de sécurité, mêmes routes.

## 3. Routage dans l'app

### Locales : `localePrefix: 'always'`

Sans serveur, pas de middleware next-intl. Dans le bundle mobile, `i18n/routing.ts` passe en
`localePrefix: 'always'` : chaque page vit sous `/<locale>/…` (`/fr/`, `/en/`…). Les liens next-intl
(`Link`, `useRouter`) produisent donc directement des chemins exportés.

### Amorce `out/index.html` et repli SPA de Capacitor

Capacitor sert `index.html` **racine** pour toute URL sans extension (démarrage, rechargement,
navigation « dure »). L'amorce :

- `/` et toute route inconnue → « Aujourd'hui » (`/<locale>/mes-animaux/`, `APP_HOME`) : l'app n'a pas de page d'accueil commerciale
  (`(marketing)/page.tsx` exclue de l'export, remplacée par un renvoi pour les liens internes vers `/`) ;
- langue : locale mémorisée (`localStorage['captivia.locale']`), sinon langue du téléphone, sinon `fr` ;
- `/<chemin>` sans locale → préfixé par cette locale ;
- routes dynamiques web → routes à query (ci-dessous), en conservant la query et le hash ;
- recharge `/<locale>/<page>/index.html`, puis le script injecté rétablit l'URL canonique
  (`history.replaceState` vers `/<locale>/<page>/`) **avant** l'hydratation du routeur Next.

La navigation côté client (RSC `*.txt` exportés, qui ont une extension) n'est pas concernée.

### Routes dynamiques → routes à query (choix retenu)

| Web | App |
| --- | --- |
| `/mes-animaux/<id>` | `/mes-animaux/detail?id=<id>` |
| `/mes-animaux/<id>/carnet` | `/mes-animaux/carnet?id=<id>` |
| `/species/<id>` | `/species?id=<id>` |
| `/mes-animaux/<id>/affiche` | `/mes-animaux/affiche?id=<id>` (étiquette de médaille : `&modele=etiquette`) |
| `/animal-public/<slug>` (lien partagé sans langue : celle de l'appareil) | `/animal-public?slug=<slug>` |
| `/communaute/publication/<id>` | `/communaute/publication?id=<id>` |
| `/communaute/u/<pseudo>` | `/communaute/u?handle=<pseudo>` |
| `/communaute/decisions/<id>` | `/communaute/decisions?id=<id>` (la page liste lit le paramètre) |
| `/communaute/theme/<id>` | `/communaute/theme?id=<id>` |
| `/communaute/messages/<pseudo>` | `/communaute/messages?handle=<pseudo>` (la page liste lit le paramètre) |

Pourquoi : les identifiants (animaux privés, 1 500+ espèces) ne sont pas connus au build ; le pré-rendu
exhaustif est impossible (animaux) ou coûteux et fragile (espèces × 6 locales, API requise au build).
Les pages à query (`mobile/app/**/page.tsx`) **réutilisent telles quelles** les pages web dynamiques en
leur passant `params` lus dans la query (`useQueryRouteParams`, `src/lib/platform.ts`). Les routes
`[id]`/`[slug]` ne sont exportées qu'avec un paramètre factice `_` (overlays `layout.tsx` avec
`generateStaticParams`), uniquement pour satisfaire `output: 'export'`.

Les liens existants `href={`/mes-animaux/${id}`}` **fonctionnent déjà** dans l'app : le fichier RSC
n'existe pas, Next bascule en navigation dure, et l'amorce redirige vers la route à query (coût : un
rechargement du shell local). Pour une navigation instantanée, utiliser les helpers
`animalDetailPath(id)`, `speciesPath(id)`, `publicAnimalPath(slug)` de `src/lib/platform.ts`
(chemin web inchangé, chemin à query dans l'app).

## 4. Couche plateforme (`src/lib/platform.ts`)

- `isNative()` / `getPlatform()` : détection Capacitor ; `IS_MOBILE_BUILD` : bundle mobile.
- `openExternal(url)` : http(s) uniquement. Sur natif, Capacitor confie toute navigation vers un hôte
  externe au système (Safari / navigateur par défaut / app Amazon) : les liens Amazon ne s'ouvrent
  **jamais** dans la WebView (MOB-36). Les `<a target="_blank">` suivent le même chemin.
- `tokenStorage` : sur le web, strictement `localStorage` ; sur natif, écriture double
  `@capacitor/preferences` (persistant, hors stockage WebView purgeable par iOS) + miroir `localStorage`
  pour les lecteurs synchrones (`api.ts`). `AuthContext` attend `tokenStorage.hydrate()` au démarrage
  natif. Évolution prévue (W6-04) : Keychain / Keystore chiffré.
- `useIsNative()` : `isNative()` lu après l'hydratation (le HTML exporté est celui du web).
- **Hors ligne** : les pages sont embarquées, sans service worker ; les données déjà lues viennent du même
  cache IndexedDB que sur le site, branché dans `src/lib/api.ts` (voir
  [`frontend/docs/OFFLINE.md`](../frontend/docs/OFFLINE.md)).

Tout ce qui suit est **sans effet sur le web** : garde-fous `isNative()` / `IS_MOBILE_BUILD`, plugins
importés dynamiquement (`import('@capacitor/…')`), donc absents du bundle web.

### 4.1 Plugins (Capacitor 7)

| Plugin | Version | Usage |
| --- | --- | --- |
| `@capacitor/app` | 7.1.x | `appUrlOpen`, `getLaunchUrl`, `appStateChange`, `appRestoredResult`, `backButton`, `minimizeApp` (`NativeBridge`) |
| `@capacitor/camera` | 7.0.x | photo d'animal : appareil photo ou galerie (`usePhotoPicker`) |
| `@capacitor/local-notifications` | 7.0.x | rappels de soins (`src/lib/local-reminders.ts`) |
| `@capacitor/push-notifications` | 7.0.x | push natif FCM / APNs (`src/lib/native-push.ts`, § 7.3) |
| `@capacitor/preferences` | 7.0.x | session (`tokenStorage`), réglage et dernière liste des rappels |
| `@capacitor/filesystem`, `@capacitor/share` | 7.1.x, 7.0.x | tout fichier produit par l'app : carnet, affiche, export du compte, dépenses, plan d'habitat (`src/lib/save-file.ts`) ; lien et QR code (`src/lib/share.ts`) |
| `@capacitor/status-bar` | 7.0.x | icônes de la barre du système accordées au thème (`src/lib/native-appearance.ts`) |
| `@revenuecat/purchases-capacitor` | 11.x | achats intégrés (W6-08) |

Versions vérifiées avec `npm view <plugin>@7 version` (dernières 7.x). Après tout ajout : `npx cap sync`.

**Règle** : ne jamais renvoyer un plugin d'une fonction `async` ni le mettre dans une promesse. C'est un Proxy qui répond
à `then` : la promesse attend alors un appel natif qui n'existe pas et ne se résout jamais. Déstructurer le module importé au
point d'usage. `src/lib/__tests__/native-startup.test.ts` et `e2e/native/` le vérifient avec le vrai code de Capacitor.

`saveOrShareFile(blob, nom)` (`src/lib/save-file.ts`) est la seule façon de remettre un fichier : téléchargement sur le web,
feuille de partage dans l'app, où un lien `download` et l'impression restent sans effet.

### 4.2 Liens sortants (W6-05, MOB-36)

`ExternalLink` (`src/components/ui/ExternalLink.tsx`) remplace tout `<a target="_blank">` vers un autre
site : sources Wikipédia / GBIF / PubMed, crédits photo et licences, boutiques (`rel="sponsored"`),
gestion de l'abonnement, liens des pages légales. Web : `target="_blank" rel="noopener noreferrer"`
(+ jetons passés en `rel`). Natif : le clic passe par `openExternal` (navigateur du système, jamais la
WebView). `NewTabPageLink` (`src/components/NewTabPageLink.tsx`) ouvre une page du site à côté d'un
formulaire (CGU, confidentialité à l'inscription) : nouvel onglet sur le web, page publique du site
(`NEXT_PUBLIC_SITE_URL`) dans le navigateur du système sur natif. Ne plus écrire `target="_blank"` à la main.

### 4.3 Photos (W6-05, MOB-17)

`usePhotoPicker` (`src/components/usePhotoPicker.ts`) : sur le web, l'`<input type="file">` reste
inchangé ; sur natif, `Camera.getPhoto({ source: Prompt })` propose « Prendre une photo » ou
« Choisir dans la galerie » (libellés traduits, `photoPicker.*`), redimensionne à 1 600 px côté natif,
puis la compression existante `src/lib/image.ts` (JPEG 0,82, refus > 10 Mo) s'applique. Accès refusé :
message traduit invitant à l'autoriser dans les réglages. `saveToGallery: false` (rien n'est écrit
dans la galerie).

**Android peut fermer l'app** pendant la prise de vue. La destination de la photo (`target` : animal, nouvel animal,
publication, avatar) est notée avec le compte et l'heure avant l'ouverture de l'appareil photo
(`src/lib/pending-photo.ts`). Au redémarrage, `appRestoredResult` rend la photo à l'écran qui l'attendait, si le même compte
est connecté et si la note a moins d'une heure.

**iOS** : textes d'autorisation (appareil photo, lecture et ajout aux photos) dans
`mobile/ios-template/App/<langue>.lproj/InfoPlist.strings`, posés par `npm run ios:prepare`. L'ajout aux photos sert à
« Enregistrer l'image » dans la feuille de partage : sans ce texte, iOS arrête l'app.

**Android** : aucune permission à déclarer. Le plugin passe par l'intent caméra du système et le
Photo Picker (Android 11+, sinon `ACTION_OPEN_DOCUMENT`) ; `READ_/WRITE_EXTERNAL_STORAGE` ne servent
qu'avec `saveToGallery: true`. Ne **pas** déclarer `android.permission.CAMERA` : déclarée, elle devrait
être demandée à l'exécution, sans quoi l'intent caméra échoue. Option : le service
`ModuleDependencies` du README du plugin pour installer le Photo Picker rétroporté.

### 4.4 Pont natif (`src/components/native/NativeBridge.tsx`)

Monté **une fois** par `NativeMount` (`src/app/[locale]/layout.tsx`), chargé seulement dans l'export mobile,
actif seulement si `isNative()` :

- `appUrlOpen` et `App.getLaunchUrl()` (lien ouvert à froid, traité une seule fois) →
  `mapWebUrlToAppRoute` → `router.push` (§ 8.5) ;
- rappels locaux puis push natif : synchronisation après la connexion (invité compris), à chaque
  retour au premier plan (`appStateChange`) et après tout changement d'un soin ou d'un réglage
  (`src/lib/care-events.ts`), annulation à la déconnexion, notification touchée (locale ou distante)
  → le soin dans l'agenda (§ 7) ;
- explication préalable (`NotificationPrimer`) avant la demande de permission système (§ 7.1) ;
- **bouton retour Android** (`backButton`) : ferme d'abord une fenêtre modale ouverte (Échap), sinon
  `history.back()` si la WebView a un historique, sinon met l'app en arrière-plan (`App.minimizeApp()`), comme Android
  le fait pour ses propres apps ;
- **thème** (`src/lib/native-appearance.ts`) : icônes des barres du système, fond de la fenêtre et fin de l'écran de
  lancement suivent `<html data-theme>`, donc le choix fait dans l'app.

### 4.5 Bord à bord (Android 15 et 16)

`targetSdk 36` impose l'affichage sous les barres du système. La page garde ses marges `env(safe-area-inset-*)`.
`MainActivity` laisse les WebView récentes (140 et plus) les renseigner ; pour les plus anciennes, qui ne les
connaissent pas, elle réserve elle-même la place et consomme les marges. Ne **pas** activer
`android.adjustMarginsForEdgeToEdge` : les marges seraient comptées deux fois.

## 5. CORS (backend)

Ajouter les origines de la WebView à `CORS_ORIGIN` (Render), séparées par des virgules :

```
CORS_ORIGIN=https://captivia.net,https://www.captivia.net,https://captivia-app.netlify.app,capacitor://localhost,https://localhost
```

- iOS : `capacitor://localhost` (`server.iosScheme`) ;
- Android : `https://localhost` (`server.androidScheme`).

Aucune modification du code backend n'est nécessaire (liste déjà lue depuis la variable).

## 6. Achats intégrés (RevenueCat)

`@revenuecat/purchases-capacitor` (v11, compatible Capacitor 7) est branché : `src/lib/purchases.ts`
(configure / logIn / logOut suivant la session, offering, achat, restauration, attente du webhook) et
paywall `src/components/purchases/NativePaywall.tsx` (page abonnement, modale du deuxième animal). Clés
publiques au build : `NEXT_PUBLIC_REVENUECAT_IOS_KEY`, `NEXT_PUBLIC_REVENUECAT_ANDROID_KEY` (sans clé :
achat désactivé, message propre). Produits, offerings, webhook et sandbox : **`docs/PAYMENTS.md`**. Aucun
lien vers un paiement web dans l'app (règle 3.1.1). Xcode : ajouter la capacité *In-App Purchase*.

## 7. Notifications locales

`@capacitor/local-notifications` (W6-06) : rappels de routines, médicaments, vaccins, RDV et
rappels personnels programmés sur l'appareil, fonctionnent hors ligne. Icône Android `ic_stat_captivia` (silhouette blanche sur fond transparent, versionnée dans
`mobile/android/app/src/main/res/drawable-*/`, § 11.2), couleur `#2F5D46` (`capacitor.config.ts`). Android 13+ :
demander `POST_NOTIFICATIONS` ; Android 14+ : `SCHEDULE_EXACT_ALARM` seulement si nécessaire. Le push
distant (FCM/APNs, W6-07) complète ces rappels : § 7.3.

### 7.1 Fonctionnement (`src/lib/local-reminders.ts`)

- **Source** : la liste `reminders` de `GET /users/me/agenda?reminders=1` sur les **30 prochains
  jours** (invités compris). Le serveur y donne l'instant exact et le texte de chaque rappel : reports,
  heures calmes, rendez-vous à l'avance et vaccins à J-30 compris. L'app la programme telle quelle et
  ne calcule aucune heure.
- **Identifiants stables** : FNV-1a de l'identifiant du rappel, entier 31 bits ; un même rappel garde
  le même numéro d'une synchronisation à l'autre (il est remplacé, jamais dupliqué). Collision
  (rarissime) : identifiant libre suivant, dans l'ordre chronologique. Les numéros 1 et 2 sont
  réservés (invitation à rouvrir l'app, essai).
- **Limite du système** (`PENDING_LIMIT`) : 64 notifications en attente sur iOS ; 450 sur Android, sous
  les 500 alarmes permises par app. Au-delà, les plus proches sont programmées et la dernière place
  invite à rouvrir l'app, une minute après le dernier rappel : la suite se programme à ce moment-là.
- **Annulation** : à chaque synchronisation, les rappels Captivia en attente (marqués
  `extra.kind = 'captivia-agenda'` ou mémorisés) qui ne font plus partie du plan sont annulés ; les
  autres notifications ne sont pas touchées.
- **Hors ligne** : la dernière liste connue (Preferences, propre au compte) est reprogrammée ; les
  rappels passés en sont retirés. Une session refusée (401/403) ne reprogramme rien.
- **Déclencheurs** (`NativeBridge`) : connexion ou essai invité, retour au premier plan, soin créé,
  coché, reporté, modifié ou supprimé, réglage changé, bouton des paramètres. Déconnexion : tout est annulé et la liste oubliée.
- **Permission** (une seule autorisation système pour les rappels locaux et le push natif) : jamais
  au lancement à froid. Une **explication préalable** (`NotificationPrimer` : « Être prévenu à
  l'heure des soins ? », boutons « Activer les rappels » / « Plus tard ») est proposée **une seule
  fois par appareil** : (1) à la création du premier soin (routine, médicament, vaccin, rendez-vous ;
  événement `captivia:care-scheduled` émis par `api.ts`) ; (2) juste après une connexion faite
  pendant l'exécution, s'il y a au moins un soin à rappeler. Seul « Activer » ouvre la boîte de
  dialogue du système ; « Plus tard » ne demande rien. (3) Le bouton « Activer les rappels sur ce
  téléphone » des paramètres de notifications demande directement (action explicite). Refusée dans
  les réglages : jamais redemandée, la carte explique comment la rétablir.
- **Couper les rappels** (paramètres de notifications → « Sur cet appareil », carte native qui
  remplace le Web Push dans l'app) : tous les rappels programmés sont annulés et plus rien n'est
  programmé jusqu'à réactivation.
- **Essai** : le bouton « Envoyer un essai » des paramètres fait sonner ce téléphone, même sans push
  natif (`sendTestReminder`).
- **Clic** sur un rappel : `localNotificationActionPerformed` → le soin dans l'agenda, au jour voulu
  (`localReminderRoute`, `src/lib/care-link.ts`).
- **Android** : canal `captivia-reminders-v2` (importance haute, nom traduit, **visibilité privée** :
  sur l'écran verrouillé, « contenu masqué » — le titre d'un rappel peut contenir le nom d'un
  médicament, sa dose ou le nom du vétérinaire), `allowWhileIdle`. La visibilité d'un canal existant
  ne pouvant plus être modifiée par une app, l'ancien canal `captivia-reminders` (visibilité
  publique) est supprimé à chaque synchronisation (`deleteChannel`) et les rappels sont reprogrammés
  sur le nouveau : pas de doublon dans les réglages. Le texte complet reste affiché une fois le
  téléphone déverrouillé.
- **iOS** : rien à forcer ; l'affichage des aperçus sur l'écran verrouillé est un réglage de
  l'utilisateur (*Réglages → Notifications → Afficher les aperçus* : « Si déverrouillé » masque le
  texte des rappels, push compris).

### 7.2 Permissions Android

| Permission | Déclarée par | Pourquoi |
| --- | --- | --- |
| `POST_NOTIFICATIONS` | manifeste du plugin (fusionné) | Android 13+ : afficher les rappels ; demandée à l'exécution (§ 7.1) |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` | manifeste du plugin | reprogrammer les rappels après un redémarrage |
| `INTERNET` | app | API et photos |
| `ACCESS_NETWORK_STATE` | bibliothèques Google (fusionné) | état du réseau, mention « Hors ligne » |
| `com.google.android.c2dm.permission.RECEIVE` | Firebase (fusionné) | recevoir un push ; sans effet sans `google-services.json` |
| `com.android.vending.BILLING` | RevenueCat (fusionné) | achat de Premium par Google Play |
| `CAMERA`, stockage, localisation, contacts | **absentes** | l'appareil photo et la galerie du système suffisent (§ 4.3) |
| `SCHEDULE_EXACT_ALARM` | **non utilisée** | voir ci-dessous |

Liste relevée sur l'APK construit (`aapt2 dump badging`). La contrôler de nouveau après l'ajout d'un plugin.

`SCHEDULE_EXACT_ALARM` n'est **pas** déclarée : un rappel de soin à quelques minutes près reste utile,
et Google Play réserve les alarmes exactes aux réveils et agendas (déclaration et justification
exigées ; `USE_EXACT_ALARM` est interdite hors de ces catégories). Sans elle, le plugin bascule de
lui-même sur `setAndAllowWhileIdle` (alarme inexacte compatible Doze). À reconsidérer seulement si des
retards importants sont constatés sur appareil (et alors la demander à l'utilisateur, jamais
`USE_EXACT_ALARM`).

iOS : aucune clé `Info.plist` pour les notifications locales ; la permission est demandée par
`requestPermissions()` au moment décrit au § 7.1.

### 7.3 Push natif FCM / APNs (W6-07)

**Choix** : **Firebase Cloud Messaging pour les deux plateformes**, iOS compris (FCM relaie vers
APNs avec la clé `.p8` téléversée dans Firebase). Un seul fournisseur gratuit (FCM n'a ni quota
payant ni facturation), un seul jeton par installation, une seule clé côté serveur. L'API appelle
l'**API HTTP v1** directement (assertion JWT RS256 signée avec la clé du compte de service, sans
SDK Firebase Admin : aucune dépendance ajoutée). Sans `FCM_SERVICE_ACCOUNT_JSON`, le canal natif est
désactivé (journal « info » au démarrage), comme le Web Push sans clés VAPID.

**Interrupteur de build** : `NEXT_PUBLIC_NATIVE_PUSH=1` (build mobile ; variable GitHub `NATIVE_PUSH`
pour `mobile.yml`), à poser **seulement** quand les projets natifs contiennent la configuration
Firebase (§ 7.3.1 à 7.3.3). Sans lui, l'app n'appelle jamais `PushNotifications.register()` : sur
Android, cet appel fait planter l'app si `google-services.json` manque (Firebase non initialisé).
`mobile.yml` échoue si `NATIVE_PUSH=1` sans le secret `GOOGLE_SERVICES_JSON_BASE64`.

**Ce qui part en push** : les mêmes rappels que le Web Push (scheduler W3-02 : routines, médicaments,
vaccins, rendez-vous, types personnalisés) et la notification de test. `PushDispatcher` envoie sur
tous les canaux actifs du compte (navigateurs abonnés **et** installations de l'app), une fois par
appareil. Canaux, heures calmes et repli par e-mail : [AGENDA-ET-RAPPELS.md](AGENDA-ET-RAPPELS.md).

**Anti-doublon avec les rappels locaux (§ 7.1)** : un rappel n'est retenu côté serveur que si l'app
programme **réellement ce rappel-là, à cet instant-là** (revue de sécurité W6-07, constat 1). Après
chaque synchronisation réussie depuis le réseau, l'app envoie `localRemindersUntil` (fin de
l'horizon de 30 jours, ou instant du dernier rappel programmé si la limite du système est atteinte) et
`localRemindersAsOf` (`generatedAt` de l'agenda programmé, horloge serveur). Le serveur ne pousse
**pas** à cet appareil un rappel qui remplit toutes ces conditions (`localReminderFor`,
`coveredLocally`) :

- il figure dans la liste `reminders` de `GET /users/me/agenda?reminders=1`, que l'app programme
  telle quelle : même calcul que le serveur, pour les cinq sources (rendez-vous à J-N, vaccins à J-30,
  rappels personnels compris), reports et heures calmes appliqués ;
- l'instant où il sonne précède `localRemindersUntil` ;
- ni le soin, ni les réglages de rappel n'ont **changé depuis** `localRemindersAsOf` (une routine
  créée depuis le site pendant que l'app est en arrière-plan part donc en push).

Sans `localRemindersAsOf`, aucune couverture n'est retenue : un doublon vaut mieux qu'un oubli.
Valeur bornée à 31 jours côté serveur. L'app se resynchronise après un changement de fuseau ou de
réglages.

**Cycle de vie du jeton** (`src/lib/native-push.ts`) :

- enregistré (`POST /users/me/device-tokens`) seulement si la permission est accordée, après chaque
  synchronisation des rappels (lancement avec session, retour au premier plan, soin changé, bouton des
  paramètres) : `lastSeenAt` reste à jour ;
- rafraîchi : nouvel événement `registration` → renvoyé avec `previousToken` (l'ancien est supprimé) ;
- retiré : déconnexion (`/auth/logout` avec `deviceToken` + `DELETE`), « Couper les rappels sur ce
  téléphone », permission retirée dans les réglages, logout-all, suppression du compte, purge des
  invités, réponse `UNREGISTERED` / `INVALID_ARGUMENT` (jeton) de FCM, 270 jours sans
  réenregistrement (maintenance). `SENDER_ID_MISMATCH` ne purge **pas** : c'est presque toujours une
  clé de compte de service d'un autre projet Firebase (erreur de configuration, RUNBOOK § 4.7) ;
- invalidé auprès de FCM / APNs (`PushNotifications.unregister()`) à chaque retrait côté app, y
  compris à la déconnexion **forcée** (session expirée ou révoquée : `auth:logout`) et hors ligne :
  si le `DELETE` n'a pas abouti, FCM répond `UNREGISTERED` au prochain envoi et le serveur purge la
  ligne. La reconnexion (ou la réactivation des rappels) appelle `register()`, qui fournit un nouveau
  jeton ;
- un jeton enregistré par un autre compte (téléphone prêté, déconnexion hors ligne) lui est retiré ;
  le compte qui le reprend reste plafonné à 10 installations (les moins récemment vues partent).

**Notification touchée** : `pushNotificationActionPerformed` → `data.communityPostId` → publication
de la communauté (`communityPostPath`), `data.communityMessageFrom` (pseudo) → la conversation
(`communityConversationPath`), `data.careShareId` → `/mes-animaux/garde`, sinon le soin dans l'agenda (`pushNotificationRoute`). Au premier
plan, la notification est affichée aussi
(`presentationOptions` de `capacitor.config.ts`).

**Contrat API** (JWT, invités compris, 30 requêtes / min / IP) :

| Route | Corps | Réponse |
| --- | --- | --- |
| `POST /users/me/device-tokens` | `{ token, platform: "android"\|"ios", locale?, localRemindersUntil?: ISO\|null, localRemindersAsOf?: ISO, previousToken? }` | `200 { enabled, platform, lastSeenAt }` (`enabled` : FCM configuré côté serveur) |
| `DELETE /users/me/device-tokens` | `{ token }` | `200 { success: true }` (idempotent) |
| `POST /auth/logout` | `{ refreshToken, endpoint?, deviceToken? }` | `200` |

`token`, `previousToken`, `deviceToken` : 32 à 512 caractères `[A-Za-z0-9_:-]` (CHECK SQL
identique) ; champ inconnu → 400. `localRemindersUntil` sans `localRemindersAsOf` : aucune
couverture retenue.

#### 7.3.1 Projet Firebase (gratuit, une fois)

1. <https://console.firebase.google.com> → **Ajouter un projet** (« captivia »), Google Analytics
   **désactivé** (inutile, et il ajouterait une collecte à déclarer).
2. **Android** : *Ajouter une application* → Android, nom de package `app.captivia` → télécharger
   **`google-services.json`**. Le placer dans `frontend/mobile/android/app/google-services.json`
   (**jamais commité** : `.gitignore`). Le gabarit Capacitor applique le plugin Gradle
   `com.google.gms.google-services` dès que ce fichier existe. CI : secret
   `GOOGLE_SERVICES_JSON_BASE64` (`base64 -w0 google-services.json`), écrit par `mobile.yml` avant le
   build (sans lui, l'APK se construit sans push).
3. **iOS** : *Ajouter une application* → iOS, bundle ID `app.captivia` → télécharger
   **`GoogleService-Info.plist`**, l'ajouter dans Xcode au groupe `App` (cible cochée). Non commité.
4. **Clé APNs** : developer.apple.com → *Certificates, IDs & Profiles* → *Keys* → **+** → cocher
   *Apple Push Notifications service (APNs)* → télécharger `AuthKey_<KEYID>.p8` (une seule fois ;
   la ranger dans le coffre de l'équipe, jamais dans le dépôt). Firebase → *Paramètres du projet* →
   *Cloud Messaging* → *Configuration de l'application Apple* → **Clé d'authentification APNs** →
   téléverser le `.p8` avec le **Key ID** et le **Team ID**. Une clé `.p8` sert en développement et
   en production, et n'expire pas.
5. **Compte de service pour l'API** : Firebase → *Paramètres du projet* → *Comptes de service* →
   *Générer une nouvelle clé privée* (JSON). Sur Render : `FCM_SERVICE_ACCOUNT_JSON` =
   `base64 -w0 captivia-firebase-adminsdk-xxxx.json` (et facultativement `FCM_PROJECT_ID`) ; voir
   `docs/DEPLOY.md`. Supprimer le fichier local ensuite. Rotation : `docs/RUNBOOK.md`.

#### 7.3.2 Android

- `variables.gradle` : `firebaseMessagingVersion` (défaut du plugin 24.1.0) peut rester tel quel.
- `AndroidManifest.xml` et `res/values/colors.xml` portent déjà l'icône, la couleur (`#2F5D46`) et le canal par défaut
  des notifications affichées par Firebase. Le canal `captivia-reminders-v2` (visibilité privée) est créé par l'app
  (§ 7.1) et l'API l'indique dans chaque message (`android.notification.channel_id`).
- Il ne manque que `google-services.json` (§ 7.3.1).

#### 7.3.3 iOS (Xcode)

1. Cible *App* → *Signing & Capabilities* → **+ Capability** → **Push Notifications**, puis
   **Background Modes** → cocher **Remote notifications**. (developer.apple.com : l'identifiant
   `app.captivia` doit avoir *Push Notifications* coché ; les profils sont régénérés.)
2. Ajouter **FirebaseMessaging** (Swift Package Manager : `https://github.com/firebase/firebase-ios-sdk`,
   produit `FirebaseMessaging` ; ou CocoaPods : `pod 'FirebaseMessaging'` dans `ios/App/Podfile`).
3. `AppDelegate.swift` (gabarit posé par `npm run ios:prepare`) confie déjà le jeton **APNs** à Firebase et transmet à
   Capacitor le jeton **FCM**, celui que l'API utilise. Sans le paquet ou sans `GoogleService-Info.plist`, il ne fait rien.
4. `PrivacyInfo.xcprivacy` : FirebaseMessaging embarque son propre manifeste ; vérifier le rapport
   de confidentialité Xcode (*Generate Privacy Report*). App Privacy : l'identifiant d'appareil
   (jeton push) est une donnée « Identifiants → ID de l'appareil » liée au compte, finalité
   « Fonctionnalité de l'app », sans suivi (`docs/store/declarations-confidentialite.md`).

#### 7.3.4 Vérifier sur appareil

0. Build mobile avec `NEXT_PUBLIC_NATIVE_PUSH=1` (après 7.3.1 à 7.3.3), puis `npx cap sync`.
1. API avec `FCM_SERVICE_ACCOUNT_JSON` : journal `Push natif actif (FCM HTTP v1, projet …)`.
2. App installée, connecté, permission accordée : une ligne `DeviceToken` apparaît
   (`platform`, `lastSeenAt`).
3. *Paramètres → Notifications* (site ou app) → **notification de test** : reçue app fermée et app
   ouverte ; toucher → l'app s'ouvre (fiche de l'animal pour un rappel).
4. Désinstaller l'app puis renvoyer un test : FCM répond `UNREGISTERED`, la ligne est supprimée.
5. Se déconnecter : la ligne disparaît ; « Couper les rappels sur ce téléphone » aussi.

## 8. Universal Links / App Links (W6-09)

- Servir `/.well-known/apple-app-site-association` et `/.well-known/assetlinks.json` depuis le site web
  (déjà exclus du middleware dans `src/proxy.ts`). `assetlinks.json` : empreintes SHA-256 de la clé
  d'upload **et** de Play App Signing.
- iOS : capability *Associated Domains* `applinks:<domaine>` ; Android : `intent-filter` `autoVerify`.
- Dans l'app : `App.addListener('appUrlOpen', …)` (`@capacitor/app`) → convertir l'URL web en route de
  l'app (mêmes règles que l'amorce, ex. `/fr/animal-public/<slug>` → `/fr/animal-public?slug=<slug>`)
  puis `router.push`.

### 8.1 Fichiers d'association (site web)

Route handlers `src/app/.well-known/apple-app-site-association/route.ts` et
`src/app/.well-known/assetlinks.json/route.ts` (`force-static`), contenu construit par
`src/lib/app-links.ts` **au build** à partir de :

| Variable (Netlify) | Défaut | Fichier |
| --- | --- | --- |
| `APPLE_TEAM_ID` | — | `apple-app-site-association` |
| `IOS_BUNDLE_ID` | `app.captivia` | `apple-app-site-association` |
| `ANDROID_PACKAGE_NAME` | `app.captivia` | `assetlinks.json` |
| `ANDROID_SHA256_CERT_FINGERPRINTS` | — | `assetlinks.json` (liste séparée par des virgules) |

- Valeur manquante ou mal formée (Team ID ≠ 10 caractères majuscules, empreinte ≠ 32 octets…) :
  **404** `text/plain`, `Cache-Control: no-store` — jamais un fichier invalide qu'Apple ou Google
  mettrait en cache.
- Sinon : **200** `application/json`, `Cache-Control: public, max-age=3600`, sans redirection (exigé
  par Apple). `src/proxy.ts` laisse passer `/.well-known/*` sans préfixe de locale.
- Chemins confiés à l'app (`APP_LINK_PATHS` de `src/lib/app-links.ts`, chacun avec et sans préfixe de
  langue) : `/mes-animaux`, `/mes-animaux/*`, `/garde`, `/animal-public/*`, `/species/*`, `/especes`, `/agenda`,
  `/agenda/*`, `/depenses`, `/habitat`, `/guide`, `/dangers`, `/guides`, `/jeu`, `/jeu/habitat`, `/jeu/dangers`, `/jeu/qui-suis-je`, `/parametres/notifications`, `/communaute`,
  `/communaute/*`, `/community/decisions/*`, `/reset-password`, `/verifier-email`, `/confirmer-adresse`.
  L'accueil du site, les pages légales, la connexion et l'abonnement réglé sur le site restent dans le navigateur.
- `src/lib/__tests__/mobile-routes.test.ts` échoue si cette liste, l'`intent-filter` du manifeste Android ou
  cette section divergent, et si une page ajoutée sous `src/app/[locale]` n'est ni connue de l'app
  (`STATIC_ROUTES`, `DYNAMIC_ROUTES`) ni déclarée comme restant dans le navigateur.
- Écartés de l'export mobile (`scripts/build-mobile.mjs`).

Contrôle local :

```bash
APPLE_TEAM_ID=ABCDE12345 ANDROID_SHA256_CERT_FINGERPRINTS="AA:BB:…" npm run build
cd .next/standalone/frontend && PORT=3000 node server.js &
curl -sI http://127.0.0.1:3000/.well-known/apple-app-site-association   # 200, application/json
curl -s  http://127.0.0.1:3000/.well-known/assetlinks.json
```

### 8.2 iOS : Associated Domains

1. developer.apple.com → *Identifiers* → `app.captivia` : cocher **Associated Domains**.
2. Xcode → cible App → *Signing & Capabilities* → **+ Capability → Associated Domains** :
   `applinks:captivia.net`. Le fichier
   `App.entitlements` est versionné avec le projet iOS.
3. Apple récupère le fichier via son CDN à l'installation :
   `https://app-site-association.cdn-apple.com/a/v1/captivia.net`. En développement,
   `applinks:captivia.net?mode=developer` + *Réglages → Développeur → Associated Domains
   Development* contournent le cache.

### 8.3 Android : intent-filter `autoVerify`

Versionné dans `mobile/android/app/src/main/AndroidManifest.xml`, sur `MainActivity` : domaine
`captivia.net`, un `<data>` par chemin de `APP_LINK_PATHS` (`path` ou
`pathPrefix`), puis les mêmes en `pathPattern="/..…"` pour le préfixe de langue. La liste attendue est
produite par `androidPathData()` ; après un ajout, le test affiche les lignes à recopier.

`www.captivia.net` et `captivia-app.netlify.app` n'y figurent pas : ils redirigent vers `captivia.net`, or Android refuse une
redirection sur `assetlinks.json` (et, avant Android 12, un seul hôte en échec annule tous les autres).

Vérification sur appareil : `adb shell pm verify-app-links --re-verify app.captivia` puis
`adb shell pm get-app-links app.captivia` (état `verified`), ou l'API
`https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://captivia.net&relation=delegate_permission/common.handle_all_urls`.

### 8.4 Empreintes SHA-256 (Play App Signing)

Avec Play App Signing, Google re-signe l'app : l'empreinte à déclarer est celle de la **clé de
signature de Google**, plus celle de la **clé d'upload** (builds installés hors Play : tests internes,
`bundletool`).

1. Play Console → l'app → *Tester et publier → Configuration → Intégrité de l'application* → onglet
   **Signature de l'application** : copier « Empreinte du certificat SHA-256 » de la **clé de signature
   de l'application** et de la **clé d'importation** (la page propose aussi un extrait
   « Digital Asset Links JSON » à recouper).
2. À défaut (avant la première publication), clé d'upload locale :
   `keytool -list -v -keystore upload-keystore.jks -alias upload` → ligne `SHA256:`.
3. `ANDROID_SHA256_CERT_FINGERPRINTS` = les deux valeurs séparées par une virgule (format
   `AA:BB:…:FF`, ou 64 caractères hexadécimaux), puis redéployer le site.
4. Clé de debug (`~/.android/debug.keystore`, mot de passe `android`) : seulement sur un site de
   test, jamais en production.

### 8.5 Réception dans l'app (`src/lib/deep-links.ts`)

`mapWebUrlToAppRoute(url, { locale })` (fonction pure, testée) :

| URL du site | Route de l'app |
| --- | --- |
| `/mes-animaux/<id>`, `/en/mes-animaux/<id>` | `/fr/mes-animaux/detail/?id=<id>`, `/en/…` |
| `/mes-animaux/<id>/carnet` | `/<locale>/mes-animaux/carnet/?id=<id>` |
| `/mes-animaux/<id>/releves` | `/<locale>/mes-animaux/releves/?id=<id>` |
| `/mes-animaux/<id>/affiche` | `/<locale>/mes-animaux/affiche/?id=<id>` |
| `/species/<id>` | `/<locale>/species/?id=<id>` |
| `/garde#<jeton>` (lien de garde) | `/<locale>/garde/`, fragment conservé |
| `/animal-public/<slug>` (QR) | `/<locale>/animal-public/?slug=<slug>` |
| `/reset-password?token=…`, `/verifier-email?token=…`, `/confirmer-adresse?token=…` | même page, seul `token` conservé |
| `/especes?q=…&groupe=…`, `/agenda`, `/depenses?animal=…`, `/parametres/…`, `/login`… | même page |
| chemin inconnu, identifiant invalide | accueil de l'app `/<locale>/mes-animaux/` |
| autre domaine, schéma non http(s), identifiants dans l'URL | `null` : lien ignoré |

Sans préfixe, la locale courante de l'app est utilisée. Domaines acceptés : hôte de
`NEXT_PUBLIC_SITE_URL` (`captivia.net`), l'ancienne adresse `captivia-app.netlify.app` (liens déjà envoyés,
QR codes imprimés), et leurs variantes `www.`. Les routes produites ont
la barre finale de l'export statique (`trailingSlash`).

## 9. Checklist stores

- [ ] Comptes organisation Apple / Google actifs, contrats et fiscalité (W6-01).
- [ ] `NEXT_PUBLIC_API_URL` de production au build ; `CORS_ORIGIN` mis à jour.
- [ ] Icônes et splash (`npm run assets:mobile`, § 11), captures 6,9" / 6,5" et Play (`npm run screenshots:store`), fiches en six langues (`docs/store/`, `npm run store:check`, puis `node scripts/check-store-texts.mjs --release` avant la saisie) (W6-10) : sources prêtes ; logo définitif (D-15) à substituer.
- [ ] `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`
      (`npm run ios:prepare`) ; permissions Android minimales (§ 7.2).
- [ ] `PrivacyInfo.xcprivacy` (§ 12), App Privacy, Data Safety, questionnaire d'âge Apple, IARC (`docs/store/`) (W6-11) : réponses rédigées, saisie dans les consoles à faire.
- [ ] Suppression de compte dans l'app **et** page web publique (`/suppression-compte`).
- [ ] Liens Amazon via `openExternal`, mention d'affiliation, app déclarée dans Associates Central.
- [ ] Sandbox IAP testée (paywall conforme livré, clés RevenueCat au build) (W6-08).
- [ ] Compte de démo rempli pour la relecture, aucun « bientôt disponible » (W6-13).
- [ ] TestFlight + test fermé Play.
- [ ] Signature : keystore (secrets `ANDROID_KEY*`, § 10) et certificats iOS (fastlane match, § 13) en secrets CI, jamais dans le dépôt (W6-12).
- [ ] Universal / App Links : `APPLE_TEAM_ID` et `ANDROID_SHA256_CERT_FINGERPRINTS` (Play App Signing +
      upload) sur Netlify, *Associated Domains* et `intent-filter autoVerify` en place (§ 8).
- [ ] Aucune `SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM` (§ 7.2).
- [ ] Push natif (W6-07, § 7.3) : projet Firebase, `google-services.json` (secret CI `GOOGLE_SERVICES_JSON_BASE64`),
      `GoogleService-Info.plist`, clé APNs `.p8` téléversée dans Firebase, capacités *Push Notifications* et
      *Background Modes → Remote notifications*, `AppDelegate` (FirebaseMessaging), `FCM_SERVICE_ACCOUNT_JSON` sur Render,
      puis seulement `NEXT_PUBLIC_NATIVE_PUSH=1` (variable GitHub `NATIVE_PUSH`) au build mobile.

### À vérifier sur appareil réel (non couvert par jest / Playwright)

**Android : suivre [TEST-TABLETTE.md](TEST-TABLETTE.md)**, qui prépare l'ordinateur, lance `npm run tablet:check`
(parcours, pages, 3D, jeux, retour, rotation, liens, hors ligne) et liste ce qui se vérifie à l'œil.

- Liens sortants (source GBIF, crédit photo, boutique) : ouverture dans Safari / Chrome, retour à
  l'app intact ; CGU depuis l'inscription : page du site, formulaire conservé.
- Photo : feuille « Prendre une photo / Choisir dans la galerie », refus puis autorisation dans les
  réglages, orientation, poids après compression. Android : app tuée par le système pendant la prise
  de vue (options pour développeurs, « Ne pas conserver les activités ») : la photo revient à l'animal.
- Rappels : explication proposée au premier soin créé ou après connexion / essai invité (pas au
  lancement), boîte système seulement sur « Activer », rappels reçus app fermée, en mode avion, après
  redémarrage (Android) ; 64 au plus avec une routine horaire ; « Couper » vide la liste ; clic → fiche ;
  retard toléré sans alarme exacte (Doze).
- Push natif (§ 7.3.4) : notification de test reçue app fermée / ouverte, une seule notification par
  rappel (pas de doublon local + distant), toucher → fiche, jeton retiré à la déconnexion.
- Liens universels : lien de réinitialisation et QR public ouverts depuis Mail / Gmail / l'appareil
  photo, à froid et app ouverte ; lien d'un autre domaine ignoré.
- Hors ligne : mode avion, app relancée à froid : « Aujourd'hui », agenda et fiche d'un animal ouverts plus tôt,
  mention datée ; un enregistrement est refusé et la saisie reste ; après déconnexion, plus rien à relire.
- Bouton retour Android : modale fermée, puis historique, puis app en arrière-plan.
- Partage : carnet, export du compte, plan d'habitat ; feuille refermée sans message d'erreur.
- Bord à bord (Android 14, 15 et 16, gestes et trois boutons) : rien sous les barres, champ de saisie visible au-dessus du
  clavier, icônes lisibles quand le thème de l'app diffère de celui du téléphone, pas d'éclair blanc au lancement.

## 10. CI (W6-12)

`.github/workflows/mobile.yml` : **`workflow_dispatch` uniquement** (une construction native est longue et ne sert
qu'à préparer une version).

| Job | Rôle | Condition |
| --- | --- | --- |
| `export` | `npm ci`, tests, `npm run build:mobile`, contrôle de l'arborescence web, artefact `mobile-web-bundle` (`out/`) | toujours |
| `android` | `cap sync android`, `./gradlew assembleDebug` → artefact **`captivia-android-debug-apk`** | toujours |
| `android-release` | `bundleRelease` signé par Gradle avec la clé d'upload → artefact `captivia-android-release-aab` | **désactivé par défaut** : entrée `android_bundle` ; sans les 4 secrets, le job réussit en annonçant qu'il s'arrête (aucun échec) |
| `ios` | `cap add ios` (SPM) et `ios:prepare` si le projet est absent, puis **`cap sync ios` seulement** (aucun build ni signature) | entrée `ios`, runner macOS |

Entrées : `api_url`, `site_url` (défaut `https://captivia.net`), `version_name`, `android_bundle` (défaut `false`), `ios`
(défaut `false`). Le `versionCode` est le numéro du run : il augmente à chaque lancement.

**Variables GitHub** (facultatives) : `SENTRY_DSN`, `MEDIA_BASE_URL`, `COMMUNITY_ENABLED`, `NATIVE_PUSH`,
`REVENUECAT_IOS_KEY`, `REVENUECAT_ANDROID_KEY`, `REVENUECAT_ENTITLEMENT_ID`.

**Secrets du job `android-release`** (Settings, Secrets and variables, Actions) :

| Secret | Contenu |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | keystore d'**upload** : `base64 -w0 upload-keystore.jks` |
| `ANDROID_KEYSTORE_PASSWORD` | mot de passe du keystore |
| `ANDROID_KEY_ALIAS` | alias de la clé d'upload |
| `ANDROID_KEY_PASSWORD` | mot de passe de la clé |

Avec Play App Signing, Google garde la clé de signature : la clé d'upload peut être remplacée en cas de perte
(Play Console, Intégrité de l'application).

Lancer un build : onglet *Actions*, workflow *Mobile*, *Run workflow*. L'APK de debug se télécharge dans les
artefacts du run (7 jours) et s'installe par `adb install`.

## 11. Icônes, splash et icône de notification (W6-10)

### 11.1 Sources et génération

Les sources sont versionnées dans `frontend/mobile/assets/` ; elles viennent du **logo provisoire** (D-15,
`public/brand/captivia-mark.svg`) recoloré avec les jetons de la direction artistique (mousse `#2F5D46`, papier
`#F6F3EC`, encre sombre `#121714`).

| Fichier | Taille | Usage |
| --- | --- | --- |
| `icon-only.png` | 1024², opaque, plein cadre | iOS, icône « classique » Android |
| `icon-foreground.png` / `icon-background.png` | 1024² | icône adaptative Android (motif réduit dans la zone sûre de 66 %) |
| `splash.png` / `splash-dark.png` | 2732² | écran de lancement iOS clair / sombre (Android affiche l'icône sur la mousse `#2F5D46`, sans image) |
| `store/play-icon-512.png` | 512² | icône haute résolution de la Play Console |

```bash
cd frontend
npm run assets:mobile:sources   # (re)génère ces PNG avec sharp, de façon reproductible
npm run assets:mobile           # @capacitor/assets : icônes et splash natifs
```

`assets:mobile` lance `npx @capacitor/assets generate --assetPath mobile/assets --iosProject mobile/ios/App
--androidProject mobile/android` (les projets natifs sont sous `mobile/`, pas aux emplacements par défaut de
l'outil). Il télécharge `@capacitor/assets` à la volée ; rien n'est ajouté aux dépendances. Relancer après chaque
changement du logo, puis relire le diff avant de le commiter : l'outil ajoute aux icônes adaptatives une marge de 16,7 %
(`<inset>`) qui rétrécit le motif, à retirer, et des images `drawable*/splash.png` inutiles, ignorées par git.

**Logo maître (D-15)** : quand le designer livre le logo définitif, remplacer le motif dans
`scripts/brand-mark.mjs` (constantes `LEAF_*`) **ou** déposer ses PNG dans `mobile/assets/` sans relancer
le script ; régénérer ensuite les icônes et les manifestes du site avec `npm run assets:web`
(voir `public/brand/README.md`).

### 11.2 Icône de notification Android

`mobile/android/app/src/main/res/drawable-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_stat_captivia.png` (24, 36, 48, 72 et
96 px) : silhouette blanche, nervures évidées, fond transparent (Android ne retient que le canal alpha et la teinte
avec `iconColor`, `capacitor.config.ts`).

Le nom `ic_stat_captivia` correspond à `plugins.LocalNotifications.smallIcon`. `@capacitor/assets` ne le touche pas
(il écrit les `mipmap-*` et les `drawable-*/splash.png`).

### 11.3 Fiches store et captures

Voir `docs/store/` (`README.md` pour l'ordre des opérations). `npm run store:check` contrôle les longueurs
(titre et sous-titre 30, description courte 80, mots-clés 100, description 4 000, notes de version 500) et la règle
d'écriture ; `npm run screenshots:store` produit les captures (API simulée, rien dans le dépôt).

## 12. Déclarations de confidentialité et d'âge (W6-11)

- `docs/store/declarations-confidentialite.md` : tableau des données réellement collectées (code et registre),
  saisie pas à pas de **App Privacy** (Apple) et de **Sécurité des données** (Google), suppression de compte, points
  de vigilance.
- `docs/store/classification-age.md` : questionnaire d'âge Apple, IARC Google, public cible, et ce que change le volet
  social à venir.
- `frontend/mobile/ios-template/PrivacyInfo.xcprivacy`, posé par `npm run ios:prepare`.
  Il déclare `UserDefaults` (`CA92.1`, Preferences) et `FileTimestamp` (`C617.1`, Filesystem), l'absence de suivi,
  et les types de données de la fiche App Privacy. Après le premier archivage, contrôler *Generate Privacy Report*
  (les SDK embarquent leurs propres manifestes).
- Android : `allowBackup="false"` dans le manifeste versionné, la session ne part pas dans la sauvegarde de Google.

## 13. À venir (non installé) : fastlane et `@sentry/capacitor`

Rien de ce qui suit n'est dans les dépendances ni dans le workflow aujourd'hui.

**fastlane** (distribution, W6-12 puis W6-13) :

- `frontend/fastlane/Fastfile` avec deux couloirs `beta` : `android` (`gradle` `bundleRelease`, puis `upload_to_play_store`
  vers la piste *interne*, avec un compte de service Google : secret `PLAY_SERVICE_ACCOUNT_JSON`) et `ios` (`match`
  pour les certificats et profils, `build_app`, `upload_to_testflight`).
- iOS : **`fastlane match`** (dépôt privé chiffré pour les certificats, secret `MATCH_PASSWORD`) plus une clé d'API App
  Store Connect (secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_BASE64`), jamais d'identifiants Apple personnels en CI.
  Runner macOS (minutes facturées dix fois plus cher) : à lancer à la demande seulement.
- Numéro de build iOS : `CURRENT_PROJECT_VERSION` dérivé de `github.run_number`, comme le `versionCode` Android.
- Les fiches `docs/store/` pourront alimenter `fastlane/metadata` (`deliver` / `supply`) ; d'ici là, copier-coller.
- Il remplacerait alors le job `android-release` (signature par Gradle) ; le garde « secrets absents » reste valable.

**`@sentry/capacitor`** (rapports de plantage natifs, MOB-43) :

- `npm i @sentry/capacitor`, puis initialisation dans le pont natif, avec le même DSN et les mêmes filtres que le web
  (`sendDefaultPii: false`, `scrubSentryEvent` de `src/lib/sentry-scrub.ts`, traces à 10 %), projet **région UE**,
  « ne pas stocker les adresses IP » activé.
- Source maps du bundle exporté (`out/`) et symboles natifs (dSYM iOS, mapping R8 Android) envoyés par `sentry-cli`
  dans le workflow (`SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` en secrets), puis `cap sync`.
- Déjà couvert par les déclarations (`CrashData`, `PerformanceData`, journaux de plantage et diagnostics Google) :
  pas de changement de fiche, mais vérifier le rapport de confidentialité Xcode après l'ajout du SDK.
