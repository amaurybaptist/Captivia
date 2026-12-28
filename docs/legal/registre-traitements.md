# Registre des activités de traitement — Captivia

> Registre tenu au titre de l'article 30 du RGPD (W2-08, LEG-09). Établi le 2026-10-03, mis à jour le 2026-12-22, **à partir du code** : chaque durée de conservation renvoie au mécanisme qui l'applique réellement.
> Les mentions `[À COMPLÉTER]` relèvent du propriétaire (D-01). Ce document doit être relu par un professionnel du droit, comme les pages légales (W2-02).
> **Règle de mise à jour** : toute nouvelle donnée, tout nouveau prestataire et toute modification d'une durée de conservation (constantes de `backend/src/maintenance/maintenance.constants.ts`, `GUEST_RETENTION_DAYS`, `retention-days` des workflows) doit être reportée ici, dans `docs/RUNBOOK.md` (« Purge et rétention ») et dans la politique de confidentialité (`frontend/src/content/legal/`).

## 0. Identification

| Rubrique | Valeur |
|---|---|
| Responsable du traitement | `[À COMPLÉTER : raison sociale, forme juridique, SIREN, adresse]` (D-01) |
| Représentant légal | `[À COMPLÉTER]` |
| Contact « données personnelles » | `[À COMPLÉTER : adresse e-mail dédiée]` |
| Délégué à la protection des données (DPO) | `[À COMPLÉTER : désigné / non désigné — la désignation n'est pas obligatoire a priori : pas de suivi à grande échelle ni de données sensibles]` |
| Service | Captivia : application web (Next.js, Netlify), API (NestJS, Render, Francfort), base PostgreSQL (Neon, Francfort), applications mobiles Capacitor (non publiées) |
| Personnes concernées | Utilisateurs âgés d'au moins 15 ans (D-07), titulaires d'un compte ou invités ; opérateurs (administrateurs) ; personnes sans compte qui ouvrent un lien de garde (T15) ou écrivent au sujet d'un animal perdu (T16) ; tiers nommés par l'utilisateur (vétérinaire, personne à appeler) |

Les données saisies sur les **animaux** (carnet de santé, médicaments, vaccins…) ne sont pas des données de santé au sens de l'article 9 du RGPD : elles concernent des animaux. Elles restent des données personnelles car rattachées au compte d'une personne. Les champs libres (notes, motifs) peuvent néanmoins recevoir des informations sensibles : la politique de confidentialité invite à ne pas en saisir.

## 1. Vue d'ensemble

| N° | Traitement | Base légale (art. 6) | Conservation (résumé) |
|---|---|---|---|
| T1 | Comptes et authentification | Exécution du contrat (6.1.b) | Durée du compte ; jetons : voir §4 |
| T2 | Mode invité (« Essayer sans compte ») | Exécution du contrat (6.1.b) | 90 jours d'inactivité (purge automatique) |
| T3 | Animaux et carnet de santé | Exécution du contrat (6.1.b) ; lien public : consentement (6.1.a) | Durée du compte |
| T4 | Rappels de soins (e-mail et push) | Contrat (6.1.b) ; push : consentement (6.1.a) | Historique : 90 jours |
| T5 | Agenda des soins (flux ICS) | Exécution du contrat (6.1.b), à l'initiative de l'utilisateur | Jusqu'à la désactivation ou la suppression du compte |
| T6 | Abonnements in-app (RevenueCat, Apple, Google) | Contrat (6.1.b) ; obligations comptables (6.1.c) | Abonnement : durée du compte ; journal de paiement : `[À COMPLÉTER : 10 ans ?]` |
| T7 | Exercice des droits (export, suppression) | Obligation légale (6.1.c) | Aucune conservation après suppression (sauf T6, T8) |
| T8 | Sauvegardes chiffrées de la base | Intérêt légitime (6.1.f) : continuité du service | 30 jours (artefacts) + historique Neon |
| T9 | Journaux techniques, sécurité, limitation de débit | Intérêt légitime (6.1.f) | Mémoire : minutes ; journaux hébergeur : selon l'offre |
| T10 | Suivi des erreurs (Sentry) | Intérêt légitime (6.1.f) | 90 jours au plus |
| T11 | Contenu encyclopédique (GBIF, PubMed, Species+) | — (aucune donnée personnelle transmise) | Sans objet |
| T12 | Administration (rôle opérateur) | Intérêt légitime (6.1.f) | Durée du compte opérateur |
| T13 | Communauté (profil public, publications, abonnements, messages privés, modération) — désactivée tant que `COMMUNITY_ENABLED` ≠ `true` | Contrat (6.1.b) : CGU + règles de communauté ; modération : obligation légale (6.1.c, DSA) et intérêt légitime (6.1.f) | Contenus : jusqu'à leur suppression, le départ de la communauté ou la suppression du compte ; journal de modération et signalements traités : 365 jours ; conversations privées : 365 jours après le dernier message `[À VALIDER]` |
| T14 | Habitat et dépenses (relevés, projets de l'atelier, dépenses) | Exécution du contrat (6.1.b) | Durée du compte |
| T15 | Lien de garde | Exécution du contrat (6.1.b), à la demande de l'utilisateur ; gardien : intérêt légitime (6.1.f) à transmettre ce qu'il écrit | 90 jours après le dernier jour de garde |
| T16 | Avis de recherche et message relayé | Consentement (6.1.a) ; message : intérêt légitime (6.1.f) à retrouver l'animal | Avis : jusqu'au retrait, public 90 jours au plus sans réponse ; message : non conservé |
| T17 | Quiz classé | Exécution du contrat (6.1.b) | 7 jours, 30 jours ou 12 mois (§4) |
| T18 | Données gardées sur l'appareil (lecture hors ligne, réglages, brouillons, jeux) | Stockage nécessaire au service demandé (loi Informatique et Libertés, art. 82) | 30 jours pour le carnet ; déconnexion pour le reste |

## 2. Fiches de traitement

### T1 — Comptes et authentification

- **Finalité** : créer et gérer le compte, authentifier l'utilisateur, maintenir ses sessions, vérifier son adresse e-mail, réinitialiser son mot de passe, changer d'adresse, voir et fermer ses sessions.
- **Données** (`User`, `RefreshToken`, `EmailVerificationToken`, `EmailChangeToken`, `PasswordResetToken`) : adresse e-mail (normalisée), empreinte bcrypt du mot de passe, langue, fuseau horaire, rôle, indicateur premium, points et grade, version et date d'acceptation des CGU, date de vérification de l'e-mail, date de dernière activité (`lastActiveAt`), dates de création et de mise à jour. Pour chaque session : empreinte SHA-256 du refresh token (jamais le jeton en clair), famille de rotation, agent utilisateur (tronqué ; affiché à la personne sous la forme système et navigateur), dernière activité, dates d'expiration et de révocation. Jetons de vérification et de réinitialisation : empreinte SHA-256 et date d'expiration. Changement d'adresse : nouvelle adresse et empreinte du jeton (24 h de validité), avec un avis à l'ancienne adresse.
- **Base légale** : exécution du contrat (CGU acceptées à l'inscription, `termsVersion`).
- **Destinataires** : l'utilisateur ; hébergeurs (Render, Neon) ; prestataire e-mail pour les messages du compte : vérification, réinitialisation, changement d'adresse ou de mot de passe, suppression, fin ou incident d'abonnement (Brevo, si `MAIL_HOST` est configuré ; sinon aucun e-mail n'est envoyé).
- **Conservation** : durée du compte. Jetons : §4.

### T2 — Mode invité

- **Finalité** : permettre d'essayer le service sans compte (un animal), puis de convertir l'essai en compte sans perte (`POST /auth/upgrade`).
- **Données** : celles de T3 pour un animal, jetons de session (empreintes), agent utilisateur, abonnements push (Web Push et jetons de push natif de l’app). Aucune donnée d'identification directe (ni e-mail ni mot de passe).
- **Base légale** : exécution du service demandé.
- **Conservation** : jusqu'à la conversion en compte, la suppression par l'utilisateur, ou **90 jours sans activité** (`GUEST_RETENTION_DAYS`, `GuestPurgeService`, chaque jour à 03:17 UTC) : suppression en cascade de toutes les données de l'invité. L'échéance est affichée dans l'app ; si l'invité a autorisé les notifications, il est prévenu 14 jours puis 2 jours avant (`GuestExpiryNoticeService`).

### T3 — Animaux et carnet de santé

- **Finalité** : enregistrer et afficher les animaux de l'utilisateur et leur suivi (carnet de santé imprimable, routines, journal des actions, médicaments, vaccins, rendez-vous vétérinaires, mesures, reproduction, filiation, photos), l'exporter et reprendre un carnet exporté.
- **Données** (`Animal`, `AnimalHealthRecord`, `Routine`, `ActionLog`, `Medication`, `VetAppointment`, `Vaccination`, `AnimalMeasurement`, `BreedingRecord`) : nom, espèce, sexe, date de naissance, photos (adresses ou images importées), notes, groupe ou enclos, parents, type et numéro d'identification, stérilisation, signes particuliers, allergies, motif et date d'archivage ; actes, chaque soin coché (type, nom, heure), traitements, vaccins (lot, vétérinaire), rendez-vous (vétérinaire, lieu, motif), poids et tailles, événements de reproduction.
- **Lien public / QR code** (D-08) : désactivé par défaut, activé et révocable par l'utilisateur (consentement) ; la page publique n'expose que les champs choisis, sans données de santé. Numéro d'identification, allergies et signes particuliers n'y figurent jamais. L'avis de recherche relève de T16.
- **Export et reprise d'un carnet** : fichier JSON remis à l'utilisateur, sans identifiant de compte, lien public ni avis de recherche. Une personne à qui il le donne peut le reprendre dans son propre compte : c'est une nouvelle fiche, sans lien avec l'ancienne. Rien n'est échangé entre les deux comptes par Captivia.
- **Base légale** : exécution du contrat ; lien public : consentement.
- **Destinataires** : l'utilisateur ; toute personne disposant du lien public si l'utilisateur l'active ; hébergeurs.
- **Conservation** : durée du compte ; suppression immédiate avec le compte (cascade SQL), puis disparition des sauvegardes au bout de leur cycle (T8).

### T4 — Rappels de soins (e-mail et push)

- **Finalité** : rappeler à l'utilisateur les soins à effectuer (routines, médicaments, vaccins, rendez-vous), suivre les rappels faits ou non faits et attribuer les points.
- **Données** : préférences de notification (`NotificationPreference` : types, horaires, canal), événements de rappel (`NotificationEvent` : type, libellé, date prévue, statut, points, date d'envoi), abonnements Web Push (`PushSubscription` : adresse du service push du navigateur, clés de chiffrement), jetons de push natif de l'app (`DeviceToken`, W6-07 : jeton d'enregistrement Firebase Cloud Messaging de l'installation, plateforme Android / iOS, langue, fin de la couverture des rappels déjà programmés sur l'appareil et instant de l'état des soins programmés, dates de création et de dernier enregistrement), état de chaque envoi (`NotificationDelivery`). Contenu d'une notification : libellé du soin et nom de l'animal, identifiants techniques (rappel, animal, type de soin, instants, langue) pour ouvrir la bonne page et éviter un doublon. Un e-mail de repli part seulement vers une adresse vérifiée. Le libellé peut contenir le **nom d'un médicament et sa dose** (rappel de traitement) ou le **nom du vétérinaire** (rappel de rendez-vous) : sur Android, ces notifications (rappels locaux et push) passent par un canal à visibilité privée, leur contenu est **masqué sur l'écran verrouillé** ; sur iOS, l'affichage des aperçus sur l'écran verrouillé relève du réglage de l'utilisateur (*Afficher les aperçus*).
- **Base légale** : exécution du contrat ; notifications push : consentement donné par l'autorisation du navigateur ou du système du téléphone (demandée après une explication, jamais au lancement), retirable à tout moment (réglages du téléphone, « Couper les rappels sur ce téléphone », déconnexion). Exception : sur **Android 12 et versions antérieures**, l'autorisation d'afficher des notifications est accordée par défaut à l'installation de l'app : il n'y a ni boîte de dialogue système ni écran d'explication préalable, et le jeton de push est enregistré dès la première synchronisation des rappels d'un compte connecté. L'information passe alors par la politique de confidentialité et la carte « Sur cet appareil » des paramètres de notifications, d'où l'utilisateur peut couper les rappels (ou depuis les réglages Android).
- **Destinataires** : prestataire e-mail (Brevo) pour les rappels par e-mail ; service push de l'éditeur du navigateur (Google FCM, Mozilla autopush, Apple…) qui achemine un message chiffré (VAPID, `web-push`) ; app native : **Google Firebase Cloud Messaging** (sous-traitant, §3), qui relaie vers **Apple Push Notification service** pour iOS. Le message transite en clair chez ces services (TLS en transit) : il ne contient ni e-mail ni donnée de santé détaillée au-delà du libellé du soin (qui peut citer un médicament et sa dose ou le nom d'un vétérinaire, voir « Données »).
- **Conservation** : `NotificationEvent` : **90 jours après la date prévue** (job de maintenance, §4). Préférences : durée du compte. Abonnements push : jusqu'à la désinscription, la déconnexion de l'appareil, un refus du service push (404/410, supprimé aussitôt) ou la suppression du compte. Jetons de push natif : jusqu'à la déconnexion, la coupure des rappels sur l'appareil, le retrait de la permission, un refus de FCM (`UNREGISTERED`, jeton invalide : supprimé aussitôt), la suppression du compte ou la purge de l'invité, et au plus **270 jours** sans réenregistrement par l'app (job de maintenance). Export RGPD : section `appInstallations` (sans le jeton).

### T5 — Agenda des soins (flux ICS)

- **Finalité** : permettre à l'utilisateur de s'abonner, depuis son application d'agenda, au calendrier de soins de ses animaux.
- **Données** : empreinte SHA-256 du jeton du flux (`User.calendarToken`, jamais le jeton en clair) ; contenu du flux généré à la demande (noms des animaux, soins, dates), non stocké.
- **Base légale** : exécution du contrat, à l'initiative de l'utilisateur.
- **Destinataires** : l'application d'agenda choisie par l'utilisateur (Google Agenda, Apple Calendrier…), qui interroge le flux : elle agit pour le compte de l'utilisateur, pas comme sous-traitant de Captivia.
- **Conservation** : jusqu'à la régénération (l'ancien lien cesse de fonctionner), la désactivation ou la suppression du compte. Le jeton n'a pas d'expiration : le job de maintenance n'a rien à purger. Le jeton est masqué dans les journaux (`redactTokenInUrl`) et dans Sentry (`sentry-scrub.ts`).

### T6 — Abonnements in-app (RevenueCat, Apple, Google)

- **Finalité** : vendre et gérer l'abonnement Premium dans les applications mobiles (aucun paiement web : pas de Stripe), ouvrir le droit premium, conserver la preuve des transactions.
- **Données** : `Subscription` (source APPLE/GOOGLE, produit, statut, identifiant de transaction d'origine, échéance, renouvellement, environnement) ; `PaymentEvent` (fournisseur, identifiant et type d'événement, résultat, contenu de la notification RevenueCat, date de réception). L'identifiant d'utilisateur RevenueCat est l'identifiant interne Captivia (`User.id`) ; les `subscriber_attributes` ne sont pas stockés. Captivia ne reçoit aucune donnée de carte bancaire.
- **Base légale** : exécution du contrat ; obligations comptables et fiscales pour le journal de paiement.
- **Destinataires** : RevenueCat (sous-traitant) ; Apple et Google, qui encaissent le paiement en tant que **responsables de traitement distincts** (vendeur et marchand de référence de l'achat intégré).
- **Conservation** : `Subscription` : durée du compte (cascade). `PaymentEvent` : **jamais purgé par le job de maintenance** ; à la suppression du compte, `userId` passe à NULL (la notification ne contient pas d'e-mail, seulement l'identifiant interne devenu orphelin). Durée cible `[À COMPLÉTER : 10 ans (pièces justificatives comptables, art. L123-22 du Code de commerce) ou durée plus courte si les justificatifs comptables sont les relevés Apple/Google — à valider avec l'expert-comptable]`. Aucune purge automatique n'existe tant que cette durée n'est pas fixée.

### T7 — Exercice des droits

- **Finalité** : répondre aux demandes d'accès, de portabilité, de rectification et d'effacement.
- **Mise en œuvre** : export JSON complet et gratuit (`GET /users/me/export`, format 5, sans empreintes de mots de passe ni jetons ; animaux et carnet, relevés, dépenses, projets d'habitat, parties de quiz, liens de garde, sessions, changements d'adresse, abonnement ; section `community` : profil public, publications et URL des images, commentaires, réactions, signalements émis, blocages, décisions de modération reçues, abonnements, espèces suivies, publications enregistrées, animaux montrés, conversations non supprimées et messages envoyés) ; rectification dans le service ; suppression du compte en libre-service (`DELETE /users/me`, mot de passe exigé hors invité), en cascade sur toutes les données liées, sauf `PaymentEvent` (T6) et le journal de modération (T13, conservé sans lien vers le compte) ; les fichiers des images communautaires sont effacés du stockage juste après (un échec est repris par le job de maintenance).
- **Conservation** : la suppression est immédiate en base ; les données subsistent dans les sauvegardes jusqu'à leur expiration (T8). Les demandes reçues par e-mail sont conservées `[À COMPLÉTER : durée, par ex. 1 an pour la preuve de la réponse]`.

### T8 — Sauvegardes chiffrées

- **Finalité** : restaurer la base en cas d'incident.
- **Mise en œuvre** : workflow GitHub Actions `Database Backup` (`.github/workflows/backup.yml`), chaque jour à 03:17 UTC : `pg_dump` chiffré avec **age** (clé publique seule dans GitHub, clé privée hors ligne chez le propriétaire), déposé en artefact et, si les secrets `BACKUP_S3_*` sont posés, copié dans un bucket Cloudflare R2 privé. Historique et restauration à un instant donné de Neon selon l'offre.
- **Données** : toute la base.
- **Base légale** : intérêt légitime (continuité et intégrité du service).
- **Destinataires** : GitHub et, le cas échéant, Cloudflare R2 (stockage d'un fichier chiffré qu'ils ne peuvent pas lire) ; Neon.
- **Conservation** : artefacts **30 jours** (`retention-days: 30`) ; historique Neon : fenêtre de l'offre (`[À COMPLÉTER : durée de l'offre Neon souscrite]`). Une restauration réintroduit des données supprimées depuis : après restauration, rejouer les suppressions de comptes intervenues entre la sauvegarde et l'incident `[À COMPLÉTER : procédure à formaliser dans docs/RUNBOOK.md §3]`.

### T9 — Journaux techniques, sécurité et limitation de débit

- **Finalité** : sécuriser le service, prévenir les abus, diagnostiquer les incidents.
- **Données** : journaux HTTP JSON (pino) : méthode, chemin, statut, durée, identifiant de requête, adresse IP et agent utilisateur ; sont masqués l'en-tête `Authorization`, les cookies, les champs `password`, `token`, `email` et le paramètre `token` des URL. Compteurs de limitation de débit par adresse IP (en mémoire du processus, ou Redis s'il est activé), pendant la fenêtre de limitation. Aucune mesure d'usage par personne n'est tenue.
- **Base légale** : intérêt légitime.
- **Destinataires** : Render (journaux du service), Netlify (journaux d'accès du site).
- **Conservation** : compteurs de limitation : durée de la fenêtre (minutes à une heure) ; journaux Render et Netlify : rétention de l'offre souscrite (`[À COMPLÉTER : vérifier la durée de l'offre ; la politique annonce 12 mois au plus]`).

### T10 — Suivi des erreurs (Sentry)

- **Finalité** : détecter et corriger les erreurs.
- **Mise en œuvre** : actif seulement si `SENTRY_DSN` (API) ou `NEXT_PUBLIC_SENTRY_DSN` (site) est défini ; projet hébergé dans la **région UE** de Sentry (`docs/DEPLOY.md`). `sendDefaultPii: false` côté site ; nettoyage des jetons, mots de passe, codes et e-mails avant envoi (`backend/src/sentry-scrub.ts`, `frontend/src/lib/sentry-scrub.ts`) ; traces échantillonnées à 10 %.
- **Données** : pile d'appels, route, version, navigateur, identifiant de requête.
- **Base légale** : intérêt légitime.
- **Destinataire** : Functional Software, Inc. (Sentry), sous-traitant.
- **Conservation** : **90 jours au plus** (réglage de rétention du projet Sentry : `[À COMPLÉTER : vérifier le réglage]`).

### T11 — Contenu encyclopédique et sources externes

- GBIF, PubMed (NCBI) et Species+ (CITES) sont interrogés **par le serveur** avec des noms ou identifiants d'espèces uniquement (`backend/src/external/http/` : secrets retirés, aucun en-tête utilisateur transmis). Aucune donnée personnelle ne leur est communiquée : ce ne sont ni des sous-traitants ni des destinataires.
- Certaines images de produits (Open Pet Food Facts) et ressources sont chargées directement par le navigateur : la source voit l'adresse IP du visiteur, comme pour toute ressource web (mentionné dans la politique de confidentialité).
- Magasins en ligne (Amazon, zooplus…) : **aucune intégration**, des liens sortants seulement. Un lien affilié porte l'identifiant de Captivia, jamais celui d'une personne ; le magasin et la régie voient l'origine `https://captivia.net` et ce que tout site visité voit.

### T12 — Administration (rôle opérateur)

- **Finalité** : modérer et administrer le service (statut premium manuel, contenus et file de modération de la communauté — T13). Les opérateurs voient le pseudo des auteurs et le contenu signalé, jamais leur adresse e-mail.
- **Données** : compte opérateur (T1), rôle `OPERATOR` attribué uniquement en base par `npm run operator:set` ; e-mail vérifié obligatoire.
- **Base légale** : intérêt légitime (gestion du service).
- **Conservation** : durée du compte ; rétrogradation documentée (`docs/RUNBOOK.md` §5).

### T13 — Communauté (volet social)

- **Finalité** : permettre aux membres qui le choisissent de publier des photos et des questions sur leurs animaux, de commenter et d'aimer les publications, de suivre des membres et des espèces, de s'écrire en privé ; modérer ces contenus (signalements, masquage, suppression, suspension, recours) conformément au règlement (UE) 2022/2065 sur les services numériques (DSA) ; protéger les membres (blocage, limitation des abus).
- **Activation** : aucune donnée n'est créée sans activation explicite du profil public par l'utilisateur, qui accepte les règles de communauté (version et date enregistrées, `CommunityProfile.rulesVersion` / `rulesAcceptedAt`). Réservé aux comptes à e-mail vérifié (jamais aux invités) ayant confirmé l'âge minimal des CGU (15 ans, D-07) : case de l'inscription, ou confirmation à l'activation pour un compte antérieur (`ageConfirmedAt`). Le volet entier est désactivé tant que `COMMUNITY_ENABLED` ≠ `true`.
- **Données** :
  - profil public (`CommunityProfile`) : pseudo, avatar facultatif, présentation facultative (≤ 160 caractères), animaux que le membre choisit de montrer (`CommunityShownAnimal`, 6 au plus : nom, espèce, photo déjà publiée), choix de qui peut lui écrire, version et date d'acceptation des règles, date de confirmation de l'âge, suspension éventuelle — **jamais l'adresse e-mail** ;
  - publications (`CommunityPost`) : type, texte (≤ 2 000 caractères), catégorie d'espèce, images, et **si l'auteur le choisit** l'animal montré : seuls son nom et son espèce sont affichés, **aucune donnée du carnet de santé** (séparation vérifiée par un test automatisé) ;
  - commentaires (`CommunityComment`), « j'aime » (`CommunityReaction`), blocages (`CommunityBlock`) ;
  - abonnements à un membre (`CommunityFollow`) ou à une espèce (`CommunityTopicFollow`), publications enregistrées (`CommunitySavedPost`) : listes lues par le seul membre ; seuls les nombres d'abonnés et d'abonnements sont publics ;
  - messages privés (`CommunityConversation`, `CommunityConversationMember`, `CommunityMessage`) : les deux membres, texte (≤ 1 000 caractères), dates d'envoi, date de dernière lecture (jamais montrée à l'autre membre). **Le contenu n'est ni analysé à des fins de profilage, ni lu par l'équipe hors signalement** ; il n'est pas chiffré de bout en bout ;
  - signalements d'un message (`CommunityMessageReport`) : copie du message signalé et de trois messages précédents au plus, auteur du signalement, motif, précisions ;
  - images (`CommunityMedia`) : fichier ré-encodé en WebP, 1 080 × 1 920 px au plus, **sans aucune métadonnée** (EXIF, dont la géolocalisation GPS, XMP, IPTC retirés avant stockage) ; clé aléatoire, dimensions, poids ;
  - signalements (`CommunityReport`) : auteur du signalement, contenu visé, motif (liste fermée), précisions facultatives (≤ 500 caractères), statut ;
  - décisions de modération (`CommunityModerationAction`) : action, contenu ou compte visé, motif, exposé des motifs, caractère automatisé, opérateur, date de notification, recours (texte, issue) ;
  - activité (`CommunityNotification` : réponses, mentions, nouveaux abonnés et « j'aime » reçus), préférences d'activité et, si le membre l'active, notification sur l'appareil ;
  - signalements d'un membre (`CommunityUserReport`) : pseudo, présentation ou photo de profil visés, motif, précisions ;
  - date de modification d'une publication.
- **Base légale** : exécution du contrat (CGU et règles de communauté acceptées) pour le profil, les contenus, les réactions, les abonnements, les messages privés et les blocages ; obligation légale (DSA art. 16, 17 et 20 : traitement des signalements, exposé des motifs, recours interne) et intérêt légitime (sécurité de la communauté, lutte contre le spam) pour la modération et les limitations.
- **Destinataires** : les membres connectés (contenus publiés : pseudo, avatar, texte, images, nom et espèce de l'animal montré) ; pour un message privé, son seul destinataire, et les opérateurs s'il est signalé ; les opérateurs (T12) ; le stockage objet des images (Cloudflare R2, si `MEDIA_DRIVER=s3`) ; le prestataire e-mail (notifications de modération à l'auteur du contenu et à l'auteur du signalement ; alerte aux opérateurs, sans contenu ni pseudo) ; Firebase et Web Push si le membre active les notifications (celle d'un message privé n'en contient pas le texte) ; hébergeurs. Les images sont publiques pour qui connaît leur adresse (clé aléatoire non devinable).
- **Mesures** : modération décrite dans `docs/RUNBOOK.md` §9 ; masquage automatique au-delà de `COMMUNITY_HIDE_THRESHOLD` signalements distincts (défaut 3) de membres établis (e-mail vérifié, profil actif, compte d'au moins `COMMUNITY_REPORT_MIN_ACCOUNT_AGE_DAYS` jours, défaut 7), toujours revu par une personne sur recours ; décision notifiée à l'auteur du signalement (DSA art. 16(5)) ; notification motivée de chaque décision défavorable avec point de contact (`COMMUNITY_CONTACT_EMAIL`), recours interne gratuit pendant 6 mois, mention du règlement extrajudiciaire et de la voie judiciaire ; blocage entre membres (contenus masqués dans les deux sens) ; limites par compte (publications par heure, commentaires par minute, images par heure, signalements par heure, abonnements par heure, messages par minute, demandes de contact par jour) ; liens interdits pendant les 7 premiers jours d'un compte ; contrôle du type réel des fichiers (signature binaire), taille maximale (`MEDIA_MAX_BYTES`, 8 Mo par défaut).
- **Conservation** :
  - profil, publications, commentaires, réactions, blocages, images : jusqu'à leur suppression par l'utilisateur, son départ de la communauté (`DELETE /community/profile` : tout est effacé, fichiers compris), la suppression par un opérateur ou la suppression du compte ;
  - abonnements, publications enregistrées, animaux montrés : même règle ;
  - messages privés : une conversation appartient à ses deux membres. La supprimer la retire du côté de celui qui le fait ; elle est effacée pour les deux quand les deux l'ont supprimée, quand l'un quitte la communauté ou supprime son compte, ou **365 jours** après le dernier message `[À VALIDER : durée et règle d'effacement, avec un professionnel du droit]` ;
  - signalements d'un message : ouverts jusqu'à leur traitement, même si l'auteur du message quitte la communauté (la copie et le lien vers son compte servent à trancher) ; traités : **365 jours**, copie comprise `[À VALIDER]` ; effacés avec le compte de l'auteur du message ou du signalement ;
  - contenus masqués : conservés (visibles de leur seul auteur et des opérateurs) jusqu'à la décision de l'opérateur, la suppression par l'auteur ou celle du compte ;
  - images téléversées jamais rattachées à une publication ou un avatar : **24 heures** (job de maintenance, fichier compris) ;
  - signalements : ouverts jusqu'à leur traitement ; traités : **365 jours** ; supprimés avec le compte de leur auteur ; la cible d'un signalement est conservée après la suppression du contenu ;
  - activité : **90 jours** sans nouveauté ;
  - suspension de publication (`User.communitySuspendedUntil`) : jusqu'à son terme ou sa levée, conservée au départ de la communauté, supprimée avec le compte ;
  - pseudos abandonnés (`CommunityHandleHold`, clé du pseudo en minuscules) : **60 jours** (anti-usurpation), **183 jours** pour un pseudo retiré par un opérateur, puis purgés par le job de maintenance ; après la suppression du compte, sans lien vers lui ;
  - tentatives de téléversement, de publication, de réponse, de signalement et de modification (`CommunityUploadAttempt` : compte et date, limites horaires) : **24 heures** ;
  - journal des décisions de modération : **365 jours** (exposé des motifs, recours ouvert 6 mois), conservé après la suppression du contenu ou du compte, sans lien vers le compte (`subjectId` → NULL) `[À VALIDER : durée, avec un professionnel du droit]`.

### T14 — Habitat et dépenses

- **Finalité** : suivre l'eau et l'air d'un aquarium ou d'un terrarium, garder les plans dessinés dans l'atelier, connaître ses dépenses.
- **Données** : relevés (`EnvironmentReading` : date, mesures, part d'eau changée, note libre) ; projets (`HabitatProject` : nom, plan, animal facultatif) ; dépenses (`Expense` : montant, devise, catégorie, date, libellé libre, animal facultatif). Aucune donnée bancaire. Le brouillon de l'atelier et les plans essayés sans compte restent sur l'appareil (T18).
- **Base légale** : exécution du contrat.
- **Destinataires** : l'utilisateur ; hébergeurs. Rien n'est public.
- **Conservation** : durée du compte, 90 jours d'inactivité pour un invité ; inclus dans l'export. Relevés effacés avec l'animal ; projets et dépenses gardés sans l'animal.

### T15 — Lien de garde

- **Finalité** : donner à la personne qui garde l'animal les consignes et les soins du séjour, et prévenir le propriétaire de ce qui a été fait.
- **Données** (`CareShare`, `CareShareAnimal`, `CareShareEntry`) : nom de la garde, animaux et dates, consignes, prénom et téléphone du propriétaire, nom et téléphone du vétérinaire, soins cochés et mots du gardien, dernière ouverture, empreinte SHA-256 du jeton (jamais le lien en clair). Le nom du gardien n'est pas demandé.
- **Base légale** : exécution du contrat pour le propriétaire ; intérêt légitime pour ce que le gardien écrit, dont il est informé sur la page.
- **Destinataires** : toute personne ayant le lien, pendant les dates choisies ; le propriétaire (notification ou e-mail) ; hébergeurs. Le jeton est dans le fragment de l'adresse : il n'atteint ni les journaux de Netlify ni Sentry.
- **Conservation** : effacé avec ses mots et ses coches 90 jours après le dernier jour (`CARE_SHARE_RETENTION_DAYS`), ou dès que le propriétaire l'efface. « Arrêter » et « Nouveau lien » ferment l'accès aussitôt. Chez le gardien, une copie vit dans l'onglet (`sessionStorage`) jusqu'à sa fermeture.

### T16 — Avis de recherche et message relayé

- **Finalité** : aider à retrouver un animal perdu.
- **Données** : date et lieu de la disparition, message et moyen de contact choisis par le propriétaire, rendus publics à sa demande. Message d'une personne qui a vu l'animal : texte et, si elle le veut, un moyen de la joindre.
- **Base légale** : consentement du propriétaire (il choisit ce qui paraît et le retire) ; intérêt légitime pour le relais du message.
- **Destinataires** : toute personne ayant le lien ou le QR code ; le propriétaire et le prestataire e-mail pour le message.
- **Conservation** : l'avis cesse d'être public après 90 jours sans réponse du propriétaire et reste en brouillon dans la fiche ; il est effacé quand l'animal est retrouvé ou l'avis retiré. Le message relayé n'est **pas conservé** par Captivia. L'adresse IP sert une heure à la limite de débit (5 par heure et par IP, 10 par heure et par animal).

### T17 — Quiz classé

- **Finalité** : corriger une partie et tenir un classement. Les parties libres et les autres jeux ne quittent pas l'appareil.
- **Données** (`QuizRun`, `QuizRunAnswer`) : questions tirées, réponses, score, dates, compte. Publié : score, rang et pseudonyme dérivé de l'identifiant par HMAC (`QUIZ_ALIAS_SECRET`), sans nom ni e-mail.
- **Base légale** : exécution du contrat, si la personne choisit d'y jouer (compte requis).
- **Conservation** : §4 ; tout part avec le compte ; inclus dans l'export.

### Visite vétérinaire — extension du carnet de santé

- Finalité : autoriser explicitement un tiers en consultation à ajouter une vaccination sans compte professionnel.
- Données : empreinte SHA-256 du lien temporaire, animal concerné, expiration (30 min) ; nom déclaré du praticien, code-barres, photo d'étiquette JPEG réencodée localement sans métadonnées, date de saisie par lien, lot et dates. Le lien ne vérifie pas l'identité professionnelle.
- Accès : propriétaire authentifié ; le lien ne révèle que le prénom de l'animal et permet une seule saisie. Révocation par le propriétaire, expiration ou consommation atomique ; purge quotidienne des liens expirés. Les informations du vaccin restent privées et suivent la conservation du carnet (suppression avec la vaccination, l'animal ou le compte).
- OCR Tesseract et lecteur ZBar auto-hébergés sur l'API : image réencodée, fichier temporaire supprimé après lecture ; aucun service OCR externe. Le lot proposé est à confirmer.
- Registre professionnel : nom, adresse individuelle, pays, numéro d'inscription, référence du contrôle manuel, opérateur, dates de vérification/expiration/révocation et dernier usage. Base légale à valider avant ouverture et informer les professionnels. Le code e-mail est haché, valable 10 minutes, stocké dans le lien de visite, purgé avec celui-ci. Le prestataire SMTP existant transmet le code sans données sur l'animal. La vaccination conserve nom, numéro, pays et date de validation, sans e-mail du professionnel ; toute modification propriétaire retire le statut. Registre réexaminé annuellement ; suppression d'une fiche retirée sur demande selon les obligations de conservation à valider juridiquement. Le passeport officiel demeure distinct.

### Reprise des notifications après un arrêt

Confirmations génériques de visite, sans diagnostic ni acte dans le message.
`ClinicalVisitNotice` : identifiants compte/animal/notification, date et état des tentatives ;
`ClinicalVisitDelivery` : canal technique par appareil et heure d'acceptation. Suppression à la
confirmation ou à l'épuisement des essais, expiration après 26 h au prochain passage ; cascade
animal/compte. Données encore en attente exportées dans `clinicalVisitNotices` ; aucune adresse
stockée dans la file. Réservation récupérée à expiration, livraison au moins une fois ; doublon
possible si le fournisseur accepte juste avant un arrêt. Planificateur extérieur facultatif
Cloudflare : uniquement une échéance UTC et état technique de l'alarme, sans compte, e-mail,
identifiant de soin ni accès à la base ; traitement à activer après revue du sous-traitant.

### T18 — Données gardées sur l'appareil

- **Finalité** : rester connecté, lire son carnet sans réseau, retrouver ses choix et ses brouillons.
- **Données** : jetons de session et copie du profil ; base IndexedDB `captivia-offline` (carnets et soins, 30 jours au plus) ; pages publiques déjà ouvertes (Cache Storage) ; clés `captivia.*` et `captivia:*` (réglages, brouillons, jeux, liste de contrôle, adresse du flux d'agenda, identifiant du cabinet vétérinaire choisi ; cadrage des couvertures photo par animal, empreinte de référence et position/zoom ; la recherche de localité se fait dans les données locales) ; app mobile : rappels programmés et photo en attente d'enregistrement.
- **Conservation** : tout ce qui est personnel est effacé à la déconnexion et au changement de compte (`frontend/src/lib/device-data.ts`) ; restent le thème, la langue de l'app et l'invitation à installer. La liste est dans la politique de confidentialité, § « Cookies et stockage local ».
- **Destinataires** : aucun pour le choix du vétérinaire et les recherches dans sa page ; si l’utilisateur clique sur un lien cartographique externe, la localité recherchée est transmise au fournisseur de la carte. La loupe globale ouvre la page avec une localité dans l’URL, donc les journaux techniques habituels peuvent la contenir. Une personne qui utilise le même appareil sans que la session soit fermée voit ces données, comme le reste du compte.

## 3. Sous-traitants et destinataires

| Prestataire | Rôle | Données | Localisation | Garanties de transfert | DPA |
|---|---|---|---|---|---|
| Neon, Inc. (groupe Databricks) | Base PostgreSQL | Toute la base | Francfort (UE) ; société aux États-Unis | Clauses contractuelles types (CCT) / DPF selon certification | À signer |
| Render Services, Inc. | Hébergement de l'API, journaux | Toutes les requêtes API, journaux | Francfort (UE) ; société aux États-Unis | CCT / DPF | À signer |
| Netlify, Inc. | Hébergement du site (CDN) | Requêtes du site (IP, journaux d'accès) | CDN mondial ; société aux États-Unis | CCT / DPF | À signer |
| Brevo (Sendinblue SAS) — si `MAIL_*` configuré (D-06) | E-mails transactionnels et rappels | E-mail, langue, contenu des messages (noms d'animaux, soins) | UE (France) | Sans transfert hors UE annoncé | À signer |
| Functional Software, Inc. (Sentry) — si DSN configuré | Suivi des erreurs | Événements d'erreur nettoyés | Région UE du compte ; société aux États-Unis | CCT / DPF | À signer |
| RevenueCat, Inc. — si `IAP_ENABLED` | Gestion des achats intégrés | Identifiant interne, achats, statut d'abonnement | États-Unis | CCT / DPF | À signer |
| Cloudflare, Inc. (R2) — si `MEDIA_DRIVER=s3` (T13) ou `BACKUP_S3_*` (T8) | Stockage et diffusion des images de la communauté | Images ré-encodées sans métadonnées (clés aléatoires) ; sauvegardes chiffrées si `BACKUP_S3_*` est posé (T8) | Juridiction UE du bucket si choisie `[À COMPLÉTER]` ; société aux États-Unis | CCT / DPF | À signer avant `COMMUNITY_ENABLED=true` |
| GitHub, Inc. (Microsoft) | CI/CD, stockage des sauvegardes **chiffrées** | Dumps chiffrés (illisibles sans la clé privée), code | États-Unis | CCT / DPF | À accepter (DPA intégré aux conditions GitHub) |
| Apple Inc., Google LLC | Vente des achats intégrés ; services push | Achat (identité du payeur chez le store) ; messages push chiffrés | Monde | Responsables distincts (stores) / éditeurs de navigateur | Sans objet (conditions des stores) |
| Google LLC — Firebase Cloud Messaging, si `FCM_SERVICE_ACCOUNT_JSON` configuré (W6-07) | Acheminement des notifications de l'app (Android ; iOS via APNs d'Apple) | Jeton d'enregistrement de l'installation, titre et texte de la notification (libellé du soin, nom de l'animal), identifiants techniques | Monde ; société aux États-Unis | CCT / DPF (Firebase Data Processing and Security Terms) | À accepter dans la console Firebase (*Paramètres du projet → Confidentialité*) |
| Applications d'agenda de l'utilisateur | Lecture du flux ICS | Contenu du flux | Selon l'application | À l'initiative de l'utilisateur | Sans objet |
| GBIF, NCBI PubMed, Species+ (PNUE-WCMC) | Sources de contenu | Aucune donnée personnelle | — | — | Sans objet |

Aucune donnée n'est vendue, louée ni utilisée à des fins publicitaires. Pas de Stripe ni d'Amazon.

## 4. Durées de conservation et purges effectives

| Donnée | Durée | Mécanisme (code) | Fréquence |
|---|---|---|---|
| Compte et données liées (T1, T3, T4) | Durée du compte | Suppression en libre-service (`AccountService.deleteAccount`), cascade SQL | Immédiate |
| Comptes **inactifs depuis plus de 36 mois** | Aucune suppression automatique | Procédure manuelle avec préavis par e-mail (§6) | Revue `[À COMPLÉTER : annuelle ?]` |
| Invités inactifs | 90 jours sans activité (`GUEST_RETENTION_DAYS`) | `GuestPurgeService`, verrou consultatif `4731202611` | Quotidienne, 03:17 UTC |
| Jetons de réinitialisation du mot de passe | Validité 1 h ; supprimés dès l'expiration | `MaintenanceService` (+ purge à chaque nouvelle demande) | Quotidienne, 03:41 UTC |
| Jetons de vérification et de changement d'adresse e-mail | Validité 24 h ; supprimés **24 h après** leur usage ou leur expiration, pour répondre « déjà confirmée » à un lien ouvert deux fois | `MaintenanceService` | Quotidienne, 03:41 UTC |
| Refresh tokens (empreintes) | Validité 30 jours (≥ 90 jours pour un invité), rotatifs ; supprimés **30 jours après expiration ou révocation** | `MaintenanceService` (tous comptes) + purge opportuniste des jetons expirés du compte à chaque rotation | Quotidienne, 03:41 UTC |
| Événements de rappel (`NotificationEvent`) | **90 jours** après la date prévue | `MaintenanceService` | Quotidienne, 03:41 UTC |
| Abonnements push | Jusqu'à désinscription, échec 404/410 ou suppression du compte | `WebPushSender`, cascade | À l'événement |
| Jetons de push natif (`DeviceToken`, W6-07) | Jusqu'à déconnexion, coupure des rappels, refus FCM ou suppression du compte / de l'invité ; **270 jours** sans réenregistrement au plus | `DeviceTokensService`, `NativePushSender` (purge `UNREGISTERED`), cascade, `MaintenanceService` | À l'événement ; quotidienne, 03:41 UTC |
| Liens de garde, mots et coches (T15) | **90 jours** après la fin de la garde (`CARE_SHARE_RETENTION_DAYS`) | `MaintenanceService` ; effacement par le propriétaire | Quotidienne, 03:41 UTC ; à l'événement |
| Avis de recherche (T16) | Hors ligne après 90 jours sans réponse ; effacé au retrait | `lost-notice.policy.ts` | À la lecture ; à l'événement |
| Parties classées du quiz (T17) | Non terminées : **7 jours** après leur clôture ; terminées : **30 jours** ; meilleure partie de chaque niveau : tant qu'elle compte, **12 mois** au plus | `MaintenanceService` | Quotidienne, 03:41 UTC |
| Relevés, projets, dépenses (T14) | Durée du compte | Cascade SQL | Immédiate |
| Jeton du flux ICS | Jusqu'à régénération, désactivation ou suppression du compte | Remplacement de `User.calendarToken` | À l'événement |
| Communauté : contenus, profil, réactions, abonnements, enregistrements, blocages (T13) | Jusqu'à suppression par l'utilisateur, départ de la communauté, décision d'un opérateur ou suppression du compte | `CommunityDataService` (départ, suppression du compte : fichiers compris), cascade SQL | Immédiate |
| Communauté : images orphelines | 24 h (jamais rattachées) ; immédiat si le propriétaire est supprimé | `MaintenanceService` → `CommunityMediaService.purgeOrphans` (fichier puis ligne, 1 000 par exécution) | Quotidienne, 03:41 UTC |
| Communauté : messages privés | Suppression par les deux membres, départ ou suppression du compte de l'un ; sinon **365 jours** après le dernier message (`MESSAGE_RETENTION_DAYS`) `[À VALIDER]` | `CommunityMessagesService`, `CommunityDataService`, `MaintenanceService` | Immédiate ; quotidienne, 03:41 UTC |
| Communauté : signalements traités (messages compris), journal de modération | **365 jours** (`COMMUNITY_MODERATION_RETENTION_DAYS`) ; signalements ouverts : jusqu'à traitement | `MaintenanceService` | Quotidienne, 03:41 UTC |
| Communauté : activité | **90 jours** sans nouveauté (`ACTIVITY_RETENTION_DAYS`) | `MaintenanceService` | Quotidienne, 03:41 UTC |
| Journal de paiement (`PaymentEvent`) | `[À COMPLÉTER : 10 ans ?]` — **non purgé** | Aucun (obligations comptables) ; `userId` → NULL à la suppression du compte | — |
| Sauvegardes chiffrées | 30 jours | `retention-days: 30` (`backup.yml`) | Quotidienne |
| Compteurs de limitation de débit | Fenêtre de limitation | Expiration en mémoire / Redis | Continue |
| Journaux Render / Netlify | Rétention de l'offre | Hébergeur | `[À COMPLÉTER]` |
| Événements Sentry | 90 jours au plus | Réglage du projet Sentry | `[À COMPLÉTER]` |

Le job de maintenance (`backend/src/maintenance/`) supprime par lots de 1 000 lignes, au plus 50 000 lignes par table et par exécution (le reste part le lendemain), sous verrou consultatif `4731202612`, et journalise le nombre de lignes supprimées par catégorie. `MAINTENANCE_ENABLED=false` le suspend.

## 5. Mesures de sécurité

- **Transport** : HTTPS partout (Netlify, Render) ; en-têtes de sécurité `helmet` ; CORS limité aux origines déclarées.
- **Authentification** : mots de passe bcrypt (10 tours, 10 à 128 caractères) ; jeton d'accès JWT HS256 de 30 minutes ; refresh tokens opaques, rotatifs, stockés hachés, détection de réutilisation (révocation de la famille), révocation globale par `tokenVersion` (déconnexion de tous les appareils, changement ou réinitialisation du mot de passe).
- **Jetons à usage unique** (réinitialisation, vérification et changement d'e-mail, flux ICS, lien de garde) : stockés uniquement sous forme d'empreinte SHA-256, durée de vie courte, purge quotidienne.
- **Cloisonnement** : chaque ressource est filtrée par propriétaire (protection BOLA) ; rôle opérateur attribué uniquement en base, e-mail vérifié exigé.
- **Limitation de débit** : globale (throttler) et dédiée (connexion, réinitialisation, création d'invités : 5 par heure et par IP).
- **Communauté (T13)** : images contrôlées par leur signature binaire (JPEG, PNG, WebP seulement), taille et nombre de pixels bornés, ré-encodées en WebP sans métadonnées (EXIF/GPS) ; aucune route communautaire ne lit le carnet de santé ni l'adresse e-mail (test automatisé) ; texte stocké brut et affiché comme texte ; limites par compte ; blocage ; volet désactivable instantanément (`COMMUNITY_ENABLED=false`).
- **Validation** : DTO stricts (`whitelist`, `forbidNonWhitelisted`) ; appels sortants par un client unique (hôtes publics en HTTPS, taille et délai bornés, secrets retirés, disjoncteur).
- **Minimisation des journaux** : masquage des en-têtes d'autorisation, cookies, mots de passe, jetons et e-mails (pino) ; nettoyage Sentry ; aucun identifiant d'utilisateur en paramètre d'URL.
- **Base de données** : hébergement UE, chiffrement au repos et en transit (Neon), contraintes d'intégrité SQL (CHECK, clés étrangères en cascade).
- **Sauvegardes** : chiffrées avec age avant de quitter le runner ; clé privée hors ligne ; test de restauration documenté (`docs/RUNBOOK.md` §3.4).
- **Secrets** : variables d'environnement Render, Netlify et GitHub (jamais dans le dépôt) ; procédures de rotation (`docs/RUNBOOK.md` §4).
- **Conservation** : purges automatiques décrites au §4.
- **Violations de données** : évaluation par le propriétaire, notification à la CNIL sous 72 h si nécessaire, information des personnes en cas de risque élevé (`[À COMPLÉTER : registre des violations et contact]`).

## 6. Comptes inactifs depuis plus de 36 mois

Aucune suppression automatique : la décision reste humaine.

1. **Repérage** (requête en lecture seule, voir `docs/RUNBOOK.md`, « Purge et rétention ») : comptes non invités dont `lastActiveAt` remonte à plus de 36 mois, sans abonnement actif.
2. **Préavis** : e-mail à chaque titulaire annonçant la suppression dans un délai `[À COMPLÉTER : 30 jours]`, avec un lien de connexion et le lien d'export des données. Toute connexion pendant le délai met à jour `lastActiveAt` et annule la suppression.
3. **Suppression manuelle** à l'échéance, uniquement pour les comptes toujours inactifs (même cascade que la suppression en libre-service), puis consignation du nombre de comptes supprimés et de la date.

La durée de 36 mois (référence CNIL pour une inactivité prolongée) est à confirmer par le propriétaire et à inscrire dans la politique de confidentialité (`[À COMPLÉTER]`).

## 7. Accords de sous-traitance (DPA) à signer

- [ ] Neon — DPA (console Neon / site Neon) `[À COMPLÉTER : date de signature]`
- [ ] Render — DPA `[À COMPLÉTER]`
- [ ] Netlify — DPA `[À COMPLÉTER]`
- [ ] Brevo — DPA (inclus dans les conditions, à accepter dans le compte) dès la configuration de `MAIL_*` `[À COMPLÉTER]`
- [ ] Sentry — DPA, avec vérification de la région UE du projet `[À COMPLÉTER]`
- [ ] RevenueCat — DPA, avant `IAP_ENABLED=true` `[À COMPLÉTER]`
- [ ] GitHub — DPA (GitHub Data Protection Agreement, intégré aux conditions) `[À COMPLÉTER]`
- [ ] Cloudflare (R2, images de la communauté) — DPA (Cloudflare Data Processing Addendum), avant `COMMUNITY_ENABLED=true` `[À COMPLÉTER]`
- [ ] Apple (Paid Applications Agreement) et Google Play (Developer Distribution Agreement) : pas de DPA, conditions des stores à accepter (W6-01)

## 8. Points à décider ou compléter par le propriétaire

- Identité du responsable du traitement et contact (D-01) : variables `NEXT_PUBLIC_LEGAL_*`, contrôlées par `npm run legal:check` (`docs/DEPLOY.md` §5).
- Durée de conservation de `PaymentEvent` (avec l'expert-comptable) et, le cas échéant, purge à mettre en place.
- Confirmation des 36 mois d'inactivité, du délai de préavis et de la fréquence de revue des comptes inactifs ; mise à jour de la politique de confidentialité en conséquence.
- Rétention réelle des journaux Render / Netlify et des événements Sentry (la politique annonce 12 mois et 90 jours au plus).
- Durée de l'historique Neon (offre souscrite).
- Signature des DPA (§7) et registre des violations.
- Relecture par un professionnel du droit de la politique et des CGU du 2026-12-22 (achats intégrés, notifications de l'app, garde, avis de recherche et communauté y figurent désormais), puis `NEXT_PUBLIC_LEGAL_REVIEWED=true`.
- Base légale retenue pour ce qu'écrivent les personnes sans compte (T15, T16).
- **Communauté (T13), avant `COMMUNITY_ENABLED=true`** : faire relire les règles de communauté (version `2026-10`) et l'article 14 des CGU ; désigner le point de contact DSA (`COMMUNITY_CONTACT_EMAIL`) et le délai cible de traitement des signalements et des recours ; valider la durée de 365 jours du journal de modération, celle des messages privés et de leurs signalements, et l'effacement d'une conversation pour les deux membres au départ de l'un ; signer le DPA Cloudflare (R2) et choisir la juridiction UE du bucket ; prévoir la procédure de signalement aux autorités des contenus manifestement illicites (`docs/RUNBOOK.md` §9.2).
