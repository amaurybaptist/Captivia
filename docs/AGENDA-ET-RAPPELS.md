# Agenda, rappels et suivi des soins

Un seul calcul dit ce qui est à faire et quand le rappeler. L'agenda, le calendrier iCalendar, les
notifications, les e-mails, les points et les rappels programmés sur le téléphone en découlent.

## 1. Moteur (`backend/src/common/`)

| Fichier | Rôle |
|---|---|
| `care-occurrences.ts` | Récurrences : jours et heures d'une routine, prises d'un traitement |
| `care-engine.ts` | Les cinq sources d'un compte, leurs rappels, la dernière injection de chaque vaccin |
| `delivery-window.ts` | Heures calmes : quand un rappel peut être donné |
| `timezone.ts` | Jours et heures dans le fuseau du compte (`User.timezone`, seule source) |
| `routine-names.ts` | Noms des routines recommandées dans les six langues |

Règles :

- Une heure est une heure murale du compte : « 08:00 » reste 08:00 au changement d'heure. Une heure
  qui n'existe pas (nuit du passage à l'heure d'été) est décalée d'une heure, jamais perdue.
- « Tous les 2 jours », « chaque semaine » et « tous les N jours ou mois » comptent depuis la date de
  départ. Un 31 du mois tombe le dernier jour des mois plus courts.
- Une routine « toutes les N heures » repart chaque jour de son heure de début : pas d'occurrence en
  pleine nuit pour une routine de 08:00. Un traitement « toutes les N heures » garde ses intervalles
  réels, nuit comprise.
- Un soin créé à 10 h ne doit rien pour 08:00 le jour même : ni agenda, ni rappel, ni oubli.
- Un vaccin est suivi par sa dernière injection (même animal, même nom sans tenir compte des accents
  ni de la casse) : une nouvelle injection retire l'ancienne échéance.
- Un animal archivé n'a plus de soins : ni agenda, ni calendrier, ni rappels, ni points.

Rappels d'un soin :

| Source | Quand |
|---|---|
| Routine, traitement, rappel personnel | À chaque occurrence |
| Rendez-vous | 08:00 à J-N (`reminderDays`), 08:00 le jour même, puis `reminderHours` heures avant |
| Vaccin | 08:00 à J-30, J-7 et le jour dû |

## 2. Statut d'un soin

`NotificationEvent` porte le statut, unique par compte, source et instant. Un rendez-vous porte le
sien (`VetAppointment.status`).

- `PUT /users/me/agenda/occurrences` : fait, ignoré, ou de nouveau à faire. Le soin est désigné par
  l'agenda (`type`, `sourceId`, `date`) ; il doit exister et appartenir au compte. Répéter un geste ne
  change rien. `snoozeMinutes` reporte le rappel, `null` annule ce report.
- `PUT …/occurrences/batch` : jusqu'à 100 soins, tout ou rien.
- Points et historique (`ActionLog`) sont écrits dans la même transaction, et repris si le geste est
  annulé. Seules les routines donnent des points, à moins de 24 h de l'heure prévue, et jamais plus de
  fois par jour qu'elles n'ont d'occurrences.
- Les soins restés à faire les sept derniers jours sont rendus à part (`missed`).
- Un événement est retrouvé par son instant. Quand le compte change de fuseau, ses événements suivent
  donc l'heure murale des soins, dans la même transaction (`grade/care-time-zone.ts`) : ce qui est fait
  le reste. Un traitement « toutes les N heures » rejoint la prise la plus proche.

Créer, modifier ou supprimer un soin passe par les routes de la fiche de l'animal (routines,
traitements, vaccins, rendez-vous) : l'agenda ne garde aucune copie.

## 3. Rappels

### Planificateur (`notifications-scheduler.service.ts`)

Une vérification par minute, **sans requête** tant que rien n'est dû : le prochain rappel est connu,
un changement fait sur cette instance est signalé (`care-changes.ts`), et un passage complet a lieu
toutes les 30 minutes et à minuit de chaque fuseau. La base peut donc se mettre en veille entre deux.

Un passage prend un verrou consultatif PostgreSQL (une seule instance travaille), génère les rappels
du jour des comptes nouveaux ou modifiés, réserve ceux qui partent, puis envoie hors transaction.

- **À l'heure** : un message par rappel.
- **Heures calmes** : le rappel attend leur fin. Un traitement sonne à son heure, sauf choix contraire
  (`medicationsAnytime: false`). Un rappel de rendez-vous n'attend jamais au-delà du rendez-vous.
- **Après un arrêt du serveur** : les 26 dernières heures sont rattrapées en un seul message par
  personne, avec la dernière occurrence de chaque soin. Une prise est rappelée au plus tard à la
  moitié de l'intervalle avec la suivante, et six heures au plus.
- **Sans objet** : soin supprimé, modifié, déjà fait, animal archivé, rendez-vous annulé : rien ne part.
- **Échec** : nouvel essai après 1, 2, 4 puis 8 minutes, cinq essais au plus, sans renvoyer à un
  appareil déjà atteint.

### Canaux

| Canal | Condition |
|---|---|
| Web Push | Clés VAPID, navigateur abonné |
| Push natif (FCM, APNs) | [MOBILE.md § 7.3](MOBILE.md#73-push-natif-fcm--apns-w6-07) |
| Rappel programmé sur le téléphone | Liste `reminders` de l'agenda : le serveur ne pousse pas à un appareil qui a programmé ce rappel depuis le dernier changement |
| E-mail | Adresse **vérifiée**, serveur SMTP configuré |

- Canal choisi : `push` (défaut), `email` ou `both`. Tant que l'adresse n'est pas vérifiée, le push
  remplace l'e-mail.
- Repli : si le push n'atteint aucun appareil, un e-mail part vers l'adresse vérifiée, sauf refus
  (`emailFallback: false`).
- Un seul e-mail par personne et par passage. Au-delà de 30 e-mails de routines en 24 h, les routines
  n'en envoient plus ; traitements, vaccins et rendez-vous partent toujours.
- `GET /users/me/notification-capabilities` dit si un canal peut joindre le compte
  (`reachability.reachable`) : à montrer avant de promettre un rappel.
- Textes des rappels en six langues (`reminder-labels.ts`). Un intitulé saisi librement ne met jamais
  de lien dans un e-mail.

Un service push ou SMTP peut accepter un message puis perdre la réponse : dans ce cas rare, un rappel
peut arriver deux fois.

### Réglages (`NotificationPreference`)

`types` et `typeSchedules` ne concernent que les **rappels personnels** (« Bain », sans animal). Une
routine se met en pause sur la fiche de l'animal. L'ancienne plage « 08:00–22:00 », que l'écran
envoyait sans que personne l'ait choisie, n'est pas appliquée.

## 4. Calendrier iCalendar

`GET /users/me/agenda.ics?token=…` : 7 jours passés, 84 jours de soins courants, 400 jours de
rendez-vous et de vaccins, avec une alerte sur ces deux derniers (`alarms=0` pour les retirer). Le
jeton est personnel, révocable et stocké haché.

## 5. Écrans

| Écran | Adresse | Rôle |
|---|---|---|
| Aujourd'hui | `/mes-animaux` | Soins du jour à cocher, oubliés, repères de santé, sept jours à venir, note du jour |
| Agenda | `/agenda` | Vue Liste, ou Mois avec `?vue=mois&jour=AAAA-MM-JJ` ; filtres `animal`, `type`, `periode` dans l'adresse |
| Rappels | `/parametres/notifications` | Où ils arrivent, essai, canal, heures calmes, délai de report, fuseau, rappels personnels |
| Grade | `/parametres/grade` | Points, barème, prochain grade |

Les anciennes adresses `/agenda/calendrier`, `/parametres/notifications/avance` et
`/parametres/grade/rapports` redirigent, dans le navigateur comme dans l'app (`lib/deep-links.ts`).

- Le code partagé par les écrans est dans `frontend/src/components/care/` : `useAgenda` (lecture,
  relecture au retour sur l'onglet), `useCareActions` (cocher, passer, reporter, annuler), `CareRow`,
  `CareFormDialog` (ajout et modification), `CareFeedback` (confirmations avec « Annuler »).
- « En retard » vient de `late`, « aujourd'hui » de `today` : l'écran ne recalcule ni l'un ni l'autre.
- Un geste s'affiche tout de suite, puis s'enregistre. Un échec remet l'ancien état et le dit.
- « Reporter » ne concerne que le rappel : le soin reste à faire, à son heure. Un rendez-vous ne se
  reporte pas ainsi : on en change la date.
- Une notification ouvre `/agenda?…&action=done|snooze` (`lib/care-link.ts`, repris dans
  `public/sw.js`) : le geste est fait à l'ouverture, avec la même annulation. Les boutons ne sont
  proposés que pour un soin qui se coche (routine, traitement, rappel personnel) : un vaccin se note au
  carnet, un rendez-vous s'annonce des jours à l'avance. Un soin hors de la période affichée ouvre la
  vue Mois à son jour.
- Les noms de routines recommandées suivent la langue de l'écran (`?locale=`), les rappels celle du compte.
- Une période jamais lue (réseau coupé) affiche une erreur, jamais une liste vide.
- Si aucun rappel ne peut arriver, un bandeau le dit sur Aujourd'hui et sur l'Agenda, avec le geste
  qui convient à l'appareil (`useReachability.ts`). « Masquer » vaut un mois.
- Si l'heure de l'appareil diffère de celle du compte, `TimeZonePrompt` propose de la suivre. Rien ne
  change sans réponse.

## 6. Configuration du serveur

| Variable | Rôle |
|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push. Paire générée par `npm run vapid:generate` dans `backend/`, à enregistrer dans les secrets de l'hébergeur |
| `FCM_SERVICE_ACCOUNT_JSON` | Push natif |
| `MAIL_HOST` et suivantes | E-mail ; sans elles, rien ne part et l'adresse ne compte pas comme joignable |
| `REMINDERS_ENABLED=false` ou `NOTIFICATIONS_SCHEDULER_ENABLED=false` | Met les envois en pause |

Le planificateur est toujours arrêté si `NODE_ENV=test`. `NotificationsSchedulerService.health`
donne l'heure du dernier passage : plus de 35 minutes sans passage est une panne.

Sur un iPhone ou un iPad, le Web Push demande iOS 16.4 et l'ajout du site à l'écran d'accueil.

## 7. Tests

`DATABASE_URL` choisit la base ; jamais celle de production.

```sh
npm --prefix backend test -- --runInBand src/common src/agenda src/grade src/notifications src/routines
npm --prefix backend test -- --runInBand test/agenda.e2e-spec.ts test/care-status.e2e-spec.ts test/notifications.e2e-spec.ts test/events-hardening.e2e-spec.ts
```

`grade.service.spec.ts` compare sur 400 jours, changements d'heure compris, l'agenda, les rappels
programmés par l'app, ceux du serveur et le flux iCalendar : toute divergence fait échouer la suite.

Côté écran : `npx jest src/components/care src/app/__tests__ src/lib/__tests__` dans `frontend/`, puis
le parcours complet avec `npx playwright test e2e/smoke/animals.spec.ts e2e/smoke/tools.spec.ts`.
