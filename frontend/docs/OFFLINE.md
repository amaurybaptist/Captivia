# Hors ligne et app installable

Ce que Captivia montre sans réseau, ce qu'elle garde sur l'appareil, et comment ajouter une page ou une
donnée à cette liste.

## 1. Ce que voit la personne

| Situation | Affichage |
| --- | --- |
| Sans réseau, page déjà ouverte | La page et ses dernières données, avec « Hors ligne, données du 21 décembre à 18:05. » |
| Sans réseau, donnée jamais ouverte | « Hors ligne : ces informations n'ont pas encore été ouvertes sur cet appareil. » |
| Sans réseau, page jamais ouverte (site) | `/hors-ligne` : liens vers Aujourd'hui, Agenda, Espèces ; la page demandée s'ouvre au retour du réseau |
| Enregistrement sans réseau | Refusé : « Hors ligne : rien n'a été enregistré. Recommencez une fois le réseau revenu. » Le formulaire garde sa saisie |
| Réseau perdu pendant un enregistrement | « Connexion coupée pendant l'envoi. Vérifiez si c'est enregistré avant de recommencer. » : le serveur l'a peut-être reçu |
| Agenda gardé plus court que la période affichée | La mention ajoute « Agenda connu jusqu'au 30 décembre. » |
| Réseau présent, API arrêtée ou lente (plus de 5 s) | La copie, avec « Captivia ne répond pas, données du … » et « Actualiser » |
| Retour du réseau | La page se met à jour seule, sauf saisie en cours, fenêtre ouverte ou page défilée : bouton « Actualiser » |

Il n'y a **pas de file d'attente** : une pesée ou un soin noté sans réseau n'est jamais envoyé plus tard à
l'insu de la personne. Un carnet partagé et des rappels qui dépendent de l'état du serveur rendent un rejeu
différé dangereux (double prise, soin déjà coché par quelqu'un d'autre).

## 2. Deux couches

**Les données** — `src/lib/offline/`, branché dans `safeFetch` (`src/lib/api.ts`), donc commun au site et à
l'app Capacitor. Aucun écran n'a de code hors ligne à écrire.

| Fichier | Rôle |
| --- | --- |
| `policy.ts` | Liste blanche des routes GET conservées |
| `store.ts` | IndexedDB `captivia-offline`, magasin `reads` |
| `reads.ts` | Écriture et relecture d'une réponse, période d'agenda la plus proche, effacement |
| `status.ts` | État partagé : hors ligne, API injoignable, date de la plus ancienne copie affichée, écritures refusées |

**Les pages** (site seulement) — `public/sw.js` garde le HTML des écrans de l'app et les fichiers de
`/_next/static`. Ce HTML est public et identique pour tout le monde : la session n'y figure jamais. L'app
native n'enregistre aucun service worker, ses pages sont embarquées.

`src/components/offline/ConnectionBoundary.tsx`, posé par le layout `(app)`, affiche la mention, refuse à
voix haute les écritures et demande au service worker de garder la page ouverte.

## 3. Règles

1. **Réseau d'abord.** Une copie ne remplace jamais une réponse, même 4xx. Elle sert si la requête échoue,
   si un relais répond 502, 503 ou 504, ou après 5 s d'attente. Dans ce dernier cas, une copie plus ancienne
   que la dernière écriture réussie est écartée. Un corps coupé en route compte comme un échec. Une copie
   porte l'en-tête `X-Captivia-Saved-At` (`savedCopy` pour l'agenda) : elle ne prouve rien au serveur, les
   rappels locaux n'en tirent aucune couverture. Au lancement, un renouvellement de session de plus de 3 s
   se termine derrière l'app ouverte.
2. **Liste blanche.** Une route absente de `policy.ts` n'est pas écrite. Les adresses qui contiennent
   `token`, `link`, `share` ou `secret` sont toujours exclues.
3. **Un compte ne lit que ses données.** La clé porte l'identifiant du compte, lu dans le jeton de la
   requête. Lecture et écriture sont refusées si la session en cours n'est plus celle de ce compte ; une
   réponse arrivée après la déconnexion n'est pas enregistrée. Les lectures d'un compte se font en
   `no-store` : le cache HTTP du navigateur ne se vide pas à la demande.
4. **Effacement.** Fin de session, quelle qu'en soit la cause, ou connexion d'un autre compte par-dessus :
   toutes les données, les pages dont l'adresse cite un animal ou une espèce, les notifications affichées,
   les rappels programmés et les entrées `localStorage` de l'app. `src/lib/device-data.ts` liste les
   réglages de l'appareil qui restent (thème, invitation à installer…) : **toute autre clé `captivia.*` part**.
   Un effacement interrompu est repris au lancement suivant (`forgetLeftovers`). La page affichée est
   remontée, les autres onglets suivent. L'invité qui crée son compte garde tout : c'est le même compte.
5. **Durée et volume.** 30 jours, 160 réponses, 5 Mo par réponse (au-delà, gardée sans ses photos), 40 pages. Au-delà, les plus anciennes
   partent.
6. **CSP.** Une page est conservée avec ses en-têtes, CSP comprise, et avec les fichiers qu'elle cite
   (`BOOT_FILES`, chargés avant tout, compris) : une page et ses scripts viennent toujours de la même
   publication. S'il manque un seul fichier, la page n'est pas gardée et l'ancienne copie reste. Rien d'une
   autre origine n'est conservé.
7. **Jamais conservées** : page publique d'un animal, réinitialisation du mot de passe, vérification
   d'e-mail, flux internes de Next (RSC), réponses de l'API.

Les photos des animaux sont dans les réponses de l'API : elles se relisent avec elles. Les photos d'espèces
viennent d'autres sites : sans réseau, la silhouette les remplace. Le cadrage de couverture des photos
personnelles est un réglage local par animal (position, zoom, mode et empreinte de la référence
d’image) ; il ne modifie pas le fichier, n’est pas synchronisé et est effacé à la déconnexion.

## 4. Versions du service worker

- `next.config.ts` sert `/sw.js` sans cache : le navigateur compare le fichier à chaque visite, et la
  nouvelle version prend la main aussitôt (`skipWaiting`, `clients.claim`).
- Les fichiers de `/_next/static` portent un nom qui change avec leur contenu : une nouvelle publication
  n'écrase pas l'ancienne, et une page en ligne vient toujours du réseau.
- **`CACHE_VERSION`** : à changer si la forme des entrées change. Les caches d'une autre version sont
  effacés à l'activation.
- **Arrêt d'urgence** : `OFFLINE_ENABLED = false` puis publication. Les navigateurs effacent les pages
  conservées et le service worker n'intercepte plus rien ; les notifications continuent.
- En développement, `/sw.js?dev` ne traite que les notifications.
- Une page restée ouverte pendant une publication peut demander un fichier disparu : `ErrorNotice` la
  recharge, une fois par minute au plus.

## 5. Ajouter une page ou une donnée

- **Donnée** : ajouter le motif dans `policy.ts` (`ACCOUNT_PATHS` si la requête porte un jeton,
  `SHARED_PATHS` si elle est publique) et un cas dans `src/lib/offline/__tests__/offline.test.ts`. L'appel
  passe par `api.*` ou `authFetch`. Ne pas ajouter une route qui rend un jeton, un lien d'accès, une donnée
  d'autrui ou un résultat qui serait trompeur une fois vieilli (paiement, droits).
- **Réglage de l'appareil** (`localStorage`) : s'il doit survivre à la déconnexion, l'ajouter à
  `DEVICE_KEYS` (`src/lib/device-data.ts`). Rien de personnel n'y a sa place.
- **Page** : ajouter son premier segment à `KEPT_PAGES` (`public/sw.js`) et un cas dans
  `src/lib/__tests__/sw-offline.test.ts`. Elle est gardée à sa première ouverture ; `CORE_PAGES`
  (`src/lib/service-worker.ts`) liste celles gardées d'office.
- **Erreur d'un formulaire** : `errorKey(err)` (`src/lib/api-errors.ts`) rend déjà le bon message. Ne pas
  fermer une fenêtre ni vider une saisie avant la réponse de l'API.

Tests : `src/lib/offline/__tests__`, `src/lib/__tests__/sw-offline.test.ts`,
`src/components/offline/__tests__`, et dans un vrai navigateur, avec le vrai service worker et la vraie base :
`e2e/smoke/offline.spec.ts` (lecture), `offline-accounts.spec.ts` (rien d'un compte ne reste : tout le
stockage de l'appareil est relu) et `service-worker.spec.ts` (publications, coupures, stockage plein ou
refusé, arrêt d'urgence).

## 6. App installable (site)

- **Manifestes** : `public/manifest-<locale>.webmanifest`, générés par `npm run assets:web` depuis
  `messages/` (`pwa.*`, `nav.agenda`, `common.myAnimals`, `seo.speciesSearchTitle`). Fichiers statiques et
  non `app/manifest.ts` : une langue par fichier, sans route serveur, donc sans effet sur l'export mobile.
  `id` reste `/` (ancien `start_url`) : le changer installerait une seconde app à côté de la première.
- **Démarrage** : `start_url` ouvre « Aujourd'hui ». Pour les apps installées avant ce changement,
  `public/app-launch.js` y renvoie au premier écran si l'app s'ouvre sur la page d'accueil.
- **Icônes** : `scripts/brand-mark.mjs` (géométrie du logo) et `scripts/make-web-app.mjs`. Maskable : motif
  dans le disque central de 80 %. Les URL des quatre icônes du manifeste portent `?v=14` pour
  signaler le nouveau logo à l'app déjà installée, sans changer l'identifiant ni l'adresse de démarrage.
  Le navigateur peut demander de confirmer le changement d'icône.
- **Captures** de la fenêtre d'installation : `npm run screenshots:pwa` après
  `NEXT_PUBLIC_API_URL=http://127.0.0.1:4010 npm run build`, données fictives. À relancer quand
  « Aujourd'hui », l'agenda ou la fiche d'un animal change d'allure.
- **Couleur de la barre** : papier blanc ou sombre (`viewport.themeColor`), puis `theme-init.js?v=2` selon les trois palettes de l’app.
  L'URL versionnée renouvelle l'amorce sans effacer le carnet ou les pages hors ligne.
- **Invitation** (`src/components/install/InstallApp.tsx`) : en bas d'« Aujourd'hui », à partir du deuxième
  jour d'utilisation, pour un compte à l'adresse vérifiée, hors app installée. Refusée une fois, elle ne
  revient plus. « Compte » garde la proposition. Sur iPhone et iPad, où aucun navigateur ne propose
  l'installation, elle indique la marche à suivre.
