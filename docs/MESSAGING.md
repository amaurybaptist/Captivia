# Captivia — message et textes de référence

> Source : `docs/PRODUCT.md` (vision, offre, ton), `frontend/docs/DESIGN.md` § 2 (voix). Ce document
> fixe **les mots** : landing, fiches stores, textes de l'app. Les textes de la landing en vivent
> dans `frontend/messages/<locale>.json` (namespace `landing`) ; toute évolution du message passe
> d'abord ici.
>
> Rédigé en français, puis traduit (anglais complet ci-dessous ; fiches stores dans les 6 langues).

## 0. Règles d'écriture

1. **On parle à quelqu'un qui aime ses animaux**, pas à un développeur ni à un acheteur de
   logiciel. On écrit ce que la personne vit (« c'était quand, le dernier vermifuge ? »), pas ce
   que l'application contient.
2. **Des faits plutôt que des adjectifs** : « rappel par notification ou par e-mail », « serveurs
   à Francfort », « 1 animal gratuit ». Aucun chiffre inventé (ni nombre d'utilisateurs, ni note,
   ni durée « en 2 minutes »).
3. **Les titres donnent envie, ils ne décrivent pas la section.** Interdits à l'écran : les mots
   de travail (« promesse », « preuve », « fonctionnement », « réassurance », « piliers »,
   « entonnoir », « carnet de terrain vétérinaire », « ce qui vous attend derrière la
   connexion »), les formulations méta (« découvrez ce que propose l'application »), les listes de
   fonctionnalités en jargon, les superlatifs creux et les mots bannis de DESIGN.md § 2.
4. **Test de relecture** : une marque grand public sérieuse (Doctolib, Petcube) écrirait-elle
   cette phrase sur sa page d'accueil ? Sinon, on la réécrit.
5. Vouvoiement, phrases courtes, verbes d'action, pas d'émoji ni de points d'exclamation.
6. Santé : jamais « soigne » ni « guérit » ; Captivia aide à ne rien oublier et à savoir quand
   consulter.

## 1. L'idée en une phrase

**Captivia se souvient de tout ce qui compte pour vos animaux et vous prévient au bon moment.**

Version longue (présentation, dossier presse) : *Captivia est le carnet de santé et l'agenda de vos
animaux. Vous y notez vaccins, traitements, pesées et rendez-vous ; l'application vous prévient
à chaque échéance et vous explique, sources à l'appui, ce que chaque espèce demande.*

## 2. Accroche

| Usage | Texte |
| --- | --- |
| Titre principal (landing) | **Vous les aimez. Captivia se souvient du reste.** |
| Sous-titre | Le carnet de santé et les rappels de vos animaux. Vous notez une fois le vaccin, le traitement ou le changement d’eau ; Captivia vous prévient quand la date revient. |
| Ligne de réassurance sous le bouton | Sans compte, sans carte bancaire. Gratuit pour un animal. |
| Variante courte (bannière, réseaux) | Leur santé, leurs rendez-vous, leurs habitudes. Au même endroit. |

## 3. Quatre raisons d'adopter Captivia, et ce qui les prouve

L'ordre est celui de la visite : d'abord ce qu'on ne trouve pas ailleurs, et qu'on peut essayer sans compte.

| Ce que vit la personne | Titre | Ce qui le prouve (montré sur la landing) |
| --- | --- | --- |
| « Quelle taille de terrarium, quelle température ? Je vais acheter au hasard. » | **Voyez son terrarium ou son aquarium avant de l'acheter.** | Deux vraies scènes de l'atelier d'habitat (gecko léopard, néons) et leurs chiffres, lus dans les données sourcées de l'atelier ; un lien ouvre la même cuve, sans compte. |
| « Le vétérinaire me demande la date du dernier vaccin, je ne la retrouve pas. » | **Tout ce que le vétérinaire vous demandera, déjà noté.** | Aperçu réel du carnet : vaccins datés avec la prochaine échéance, courbe de poids tracée à chaque pesée, carnet imprimable. |
| « J'oublie le vermifuge une fois sur deux. » | **Le bon rappel, au bon moment.** | Aperçu réel de l'agenda (frise des soins) : statut de chaque soin (fait, à faire, en retard), rappel par notification ; par e-mail et dans l'agenda du téléphone avec un compte gratuit. |
| « Sur les forums, chacun dit le contraire. » | **Des réponses sourcées, pas des on-dit.** | Aperçu d'une fiche espèce : statut Liste rouge UICN, alimentation, sources citées ; ses valeurs sont celles de la vraie fiche. |

Le reste tient en une ligne chacun, sous « Et aussi », avec ce qu'il faut pour s'en servir (« Sans
compte » ou « Compte gratuit »). Une ligne n'apparaît que si la fonction est livrée : un interrupteur
chacune, dans `frontend/src/lib/shipped-features.ts`, qui commande aussi le tableau de l'offre et le pied
de page. Un test refuse un interrupteur ouvert sans sa page, et l'inverse.

| Titre | Texte | Interrupteur | Accès |
| --- | --- | --- | --- |
| **Est-ce dangereux pour lui ?** | Chocolat, raisin, lis : cherchez un aliment ou une plante, voyez quoi faire et qui appeler. | `dangers` | sans compte, `/dangers` |
| **Vous partez quelques jours ?** | Un lien montre les soins du jour à la personne qui garde votre animal. Elle les coche, sans créer de compte. | `sitter` | compte gratuit |
| **Et s’il se perd ?** | Un avis avec sa photo, le dernier lieu connu et le moyen de vous joindre : une page à partager, une affiche à imprimer. | `lost` | compte gratuit |
| **Connaissez-vous ses besoins ?** | Des questions et des photos, avec une explication après chaque réponse. | `quiz` | sans compte, `/jeu` |
| **Qu’est-ce qui cloche ?** | Un habitat en 3D contient des erreurs courantes. Trouvez-les, puis voyez pourquoi. | `habitatGame` | sans compte, `/jeu/habitat` |
| **Dangereux ou pas ?** | Un aliment, une plante, un animal : à vous de trier, la réponse suit avec sa source. | `dangerSort` | sans compte |
| **Qui suis-je ?** | Un animal à deviner, indice après indice. | `whoAmI` | sans compte |
| **L’eau est-elle bonne ?** | Notez la température, le pH ou l’humidité, et comparez-les à ce qu’il faut à votre animal. | `readings` | sans compte |
| **Et le budget ?** | Croquettes, litière, vétérinaire : le total du mois et de l’année. | `expenses` | sans compte |
| **La communauté** | Des photos, des questions et des réponses entre passionnés. Le carnet de santé, lui, reste privé. | `NEXT_PUBLIC_COMMUNITY_ENABLED` | « Bientôt » tant qu'il n'est pas `true`, un lien ensuite |

### Trois foyers, puis le papier

Juste sous l'accroche, la personne se reconnaît : un gecko, un aquarium, un vieux chien, trois faits
chacun (`landing.profiles`). Puis l'objection la plus courante, « un carnet papier me suffit », en quatre
réponses (`landing.paper`) : il ne prévient pas, il reste dans un tiroir, il ne répond pas, il se perd.

### Ce qu'on n'annonce pas

- **Une app sur un store où elle n'est pas** : Android et iOS sont nommés un par un, quand leur
  fiche est en ligne (`NEXT_PUBLIC_PLAY_STORE_URL`, `NEXT_PUBLIC_APP_STORE_URL`). Sans aucune fiche,
  Premium « arrivera avec l'application mobile » : ni date, ni prix, ni « bientôt disponible ».
- **Un chiffre recopié** : tailles et températures des aperçus sont lues dans les données de l'atelier.
- **Une date figée** : les aperçus parlent en jours relatifs (« hier », « dans 6 jours »).

## 4. Objections et réponses

| Objection | Réponse courte (landing) | Réponse développée (support, FAQ) |
| --- | --- | --- |
| **« C'est payant ? »** | Gratuit pour un animal, carnet complet compris. | Sans compte ou avec un compte gratuit, vous suivez un animal avec tout : carnet de santé, rappels, agenda, fiches. Premium sert à suivre plusieurs animaux ; il se souscrit dans l'application mobile (achats intégrés), mensuel ou annuel, et son tarif est affiché avant tout achat. Tant que l'app n'est pas publiée, on dit qu'il arrivera avec elle. Tarifs de référence : 5,99 €/mois ou 29,99 €/an (`docs/PAYMENTS.md`), localisés par les stores : **ne pas les écrire sur la landing**. |
| **« Et mes données de santé ? »** | Le carnet de votre animal ne regarde que vous. | Carnet privé par défaut ; une page ou un lien ne se partage que sur décision de la personne, qui peut l'arrêter à tout moment. Serveur et base de données à Francfort (Allemagne). Aucune donnée vendue ou louée, aucun cookie publicitaire. Suppression du compte et des données à tout moment (page « Supprimer mon compte »). |
| **« Encore une app ? »** | Une seule, pour tous vos animaux et tout leur suivi. | Captivia remplace le carnet papier, les post-it sur le frigo, les alarmes du téléphone et les onglets de forum ouverts. Elle fonctionne sans compte au départ : on juge sur pièce, on ne s'inscrit qu'ensuite. |
| « Ça remplace le vétérinaire ? » | Non : vous arrivez en consultation avec l'historique complet. | Captivia aide à ne rien oublier et indique ce qui doit amener à consulter ; le diagnostic reste celui du vétérinaire. |
| « Et si je crée un compte plus tard ? » | Votre animal et son carnet vous suivent. | Passage invité → compte sans perte : l'animal et tout son carnet sont rattachés au nouveau compte. |

## 5. FAQ (landing)

1. **C'est vraiment gratuit ?** — Oui, pour un animal : carnet de santé, rappels, fiches
   et atelier d'habitat compris. Premium devient utile quand vous suivez plusieurs animaux.
   *App publiée* : il se souscrit dans l'application mobile, et son tarif y est affiché avant tout
   achat. *Sinon* : il arrivera avec l'application mobile, qui n'est pas encore publiée.
2. **Faut-il créer un compte ?** — Non. Vous commencez tout de suite, sans compte. Le carnet est
   alors effacé après 90 jours sans visite (`GUEST_RETENTION_DAYS`). Un compte gratuit le garde et vous le
   rend sur un autre appareil.
3. **Quels animaux puis-je suivre ?** — Chiens, chats, lapins et rongeurs, oiseaux, reptiles,
   amphibiens, poissons, chevaux, volailles… Les fiches s'appuient sur GBIF, la base mondiale de
   la biodiversité, et s'enrichissent régulièrement. Un banc de poissons tient dans un seul carnet.
4. **Captivia remplace-t-il mon vétérinaire ?** — Non, et ce n'est pas son rôle. Captivia vous aide
   à ne rien oublier et à arriver en consultation avec un historique complet. Les fiches santé
   indiquent ce qui doit vous amener à consulter.
5. **Où sont stockées les données de mon animal ?** — Sur un serveur et une base de données situés
   à Francfort, en Allemagne. Elles ne sont ni vendues ni louées, et vous pouvez les supprimer à
   tout moment.
6. **Sur quels appareils fonctionne Captivia ?** — Sur ordinateur, tablette et téléphone, dans le
   navigateur. *Tant que l'app iOS n'est pas publiée* : sur iPhone, les notifications demandent d'ajouter
   Captivia à l'écran d'accueil, avec un compte pour y retrouver son carnet. *Par store en ligne* : l'app existe aussi pour Android et iOS, avec le même compte.

## 6. Micro-copies des boutons et liens

| Contexte | Texte | Destination |
| --- | --- | --- |
| Bouton principal (haut de page, offre) | **Commencer gratuitement** | `/mes-animaux` (l'app propose l'essai sans compte) |
| Bouton principal (bas de page) | **Ajouter mon premier animal** | `/mes-animaux` |
| Lien secondaire | J'ai déjà un compte | `/login` |
| Sous le bouton principal | Sans compte, sans carte bancaire. Gratuit pour un animal. | — |
| Offre, colonne Premium | Tarif affiché dans l'app avant tout achat ; sans app publiée : À venir, avec l'application mobile | — |
| Atelier, en tête de la visite | Ouvrir l'atelier, sans compte | `/habitat` |
| Invité → compte (dans l'app) | Sauvegardez vos données : créez un compte, rien n'est perdu. | `/register` |
| Recherche d'espèce | Rechercher · Ex. gecko léopard | fiche espèce |

## 7. Sections de la landing (titres publiés)

| Ordre | Titre affiché | Rôle (note interne, jamais affichée) |
| --- | --- | --- |
| 1 | Vous les aimez. Captivia se souvient du reste. | accroche + aperçu réel de l'écran « Aujourd'hui » |
| 2 | Un gecko, un aquarium, un vieux chien : et chez vous ? | trois foyers : on s'y reconnaît |
| 3 | Et pourquoi pas un carnet papier ? | pourquoi pas le papier |
| 4 | Son habitat, son carnet, ses rappels. | atelier d'habitat, 3 aperçus réels (carnet, agenda, fiche), puis « Et aussi » |
| 5 | Du chat du salon au gecko du terrarium. | diversité des espèces, photos |
| 6 | Gratuit pour un animal. Premium quand la famille s'agrandit. | offre Sans compte / Gratuit / Premium ; lignes de `src/lib/offer.ts`, les mêmes que la page Abonnement |
| 7 | Le carnet de votre animal ne regarde que vous. | confiance : vie privée, lieu des données, aucun cookie publicitaire |
| 8 | Une espèce en tête ? | recherche de fiches (fonction réelle, secondaire) |
| 9 | Les questions qu'on nous pose | FAQ |
| 10 | Commencez par celui qui dort sur le canapé. | dernier appel à l'action |

## 8. Fiches stores (même idée, formats contraints)

Titre ≤ 30 caractères (App Store et Google Play), sous-titre ≤ 30 (App Store), description courte
≤ 80 (Google Play). Longueurs comptées en caractères Unicode.

| Langue | Titre | Sous-titre | Le carnet de santé et les rappels de vos animaux. Vous notez une fois le vaccin, le traitement ou le changement d’eau ; Captivia vous prévient quand la date revient. |
| --- | --- | --- | --- |
| fr | Captivia : santé des animaux (28) | Carnet, vaccins et rappels (26) | Le carnet de santé de vos animaux, avec les rappels au bon moment. (66) |
| en | Captivia: Pet Health Log (24) | Vaccines, care and reminders (28) | Your pets' health record, with reminders right when they're due. (64) |
| es | Captivia: salud de mascotas (27) | Cartilla, vacunas y avisos (26) | La cartilla de salud de tus animales, con avisos en el momento justo. (69) |
| de | Captivia: Tiergesundheit (24) | Impfungen, Pflege, Erinnerung (29) | Das Gesundheitsheft Ihrer Tiere – mit Erinnerungen genau zur rechten Zeit. (74) |
| it | Captivia: salute animali (24) | Libretto, vaccini e promemoria (30) | Il libretto sanitario dei tuoi animali, con promemoria al momento giusto. (73) |
| pt | Captivia: saúde dos animais (27) | Boletim, vacinas e lembretes (28) | O boletim de saúde dos seus animais, com lembretes na hora certa. (65) |

Noms à garder partout, en allemand : le carnet est le **Gesundheitsheft** (« Heft » en rappel), la
fiche espèce l'**Artenporträt** (pas « Steckbrief », qui désigne aussi un avis de recherche). En
portugais, le carnet est le **boletim**.

Description longue (Google Play / App Store), français :

> Vous les aimez. Captivia se souvient du reste.
>
> Vaccins, vermifuges, pesées, visites chez le vétérinaire : notez-les une fois, Captivia vous
> prévient le moment venu.
>
> • Un carnet de santé complet : vaccins, traitements, pesées avec courbe, comptes rendus de
> visite, photos. Imprimable et partageable avant la consultation.
> • Des rappels qui tombent juste : soins du jour, traitements, rappels de vaccin et rendez-vous à
> prendre, par notification ou par e-mail, et dans l'agenda de votre téléphone.
> • Des fiches espèces sourcées : alimentation, habitat, comportement, santé, réglementation, avec
> leurs sources (Wikipédia, GBIF, Liste rouge UICN, CITES).
> • Bientôt : une communauté pour partager les photos de vos animaux et poser vos questions.
>
> Gratuit pour un animal, sans compte pour commencer. Premium pour suivre plusieurs animaux.
> Vos données de santé restent privées, hébergées à Francfort (Allemagne), jamais vendues.

## 9. English translation (reference)

- **One-liner** — Captivia remembers everything that matters for your pets and tells you when it's
  time.
- **Headline** — You love them. Captivia remembers the rest.
- **Sub-headline** — Your pets’ health record and reminders. Write down a vaccine, a treatment or a water change once; Captivia tells you when it’s due again.
- **Under the button** — No account, no credit card. Free for one pet.
- **Four reasons** — See the terrarium or the aquarium before you buy it. / Everything your vet will
  ask for, already written down. / The right reminder, right on time. / Sourced answers, not hearsay.
- **And there's more** — Is it dangerous for your pet? / Away for a few days? / What if your pet goes
  missing? / Do you know what they need? / The community (coming soon until it opens).
- **Objections** — *Is it paid?* Free for one pet, full health record included; Premium (in-app,
  monthly or yearly, price shown before purchase) is for several pets. *What about my pet's
  health data?* Your pet's record is nobody's business but yours: private by default, server and
  database in Frankfurt (Germany), never sold or rented, no advertising cookies, delete at any
  time. *Yet another app?* One app for all your pets and all their care, and you can try it
  without signing up.
- **Buttons** — Start for free · Add my first pet · I already have an account.
- **Sections** — A gecko, an aquarium, an old dog: who lives with you? /
  Why not a paper notebook? / Their home, their record, their reminders. / From the sofa cat to the
  terrarium gecko. / Free for one pet. Premium when the family grows. / Your
  pet's record is nobody's business but yours. / Got a species in mind? / Questions people ask us
  / Start with the one asleep on the sofa.

En portugais, le carnet de santé d'un animal est un **boletim** (« boletim de saúde »), le mot des
documents vétérinaires au Portugal ; « caderno » ne désigne que le cahier de papier.

Les traductions complètes (es, de, it, pt) des textes publiés sont dans `frontend/messages/`.
