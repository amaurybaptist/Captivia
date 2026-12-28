# Captivia — Vision produit et message

> Source : propriétaire, 2026-10-02. Ce document fait foi pour le message (landing, stores, textes de l'app) et pour les règles d'accès. Les agents de design et de rédaction s'y réfèrent.

## Promesse
**L'application indispensable dès qu'on a un ou plusieurs animaux.** On y consigne tout, on est guidé et renseigné, on est prévenu des rendez-vous à prendre, et on en apprend plus sur ses animaux.

## Piliers
1. **Tout consigner** : carnet de santé (vaccins, traitements, pesées, rendez-vous vétérinaires, notes, photos), historique, carnet imprimable / partageable avec le vétérinaire. Annuaire des cabinets vétérinaires en Belgique, recherche par localité et contact direct (données ouvertes, non exhaustives). Un animal décédé ou confié s'archive : il quitte le quotidien et la limite de l'offre gratuite, son carnet reste lisible.
2. **Être guidé et averti** : rappels (soins, traitements, vaccins, rendez-vous à prendre), agenda des soins, abonnement calendrier, notifications.
3. **Apprendre** : fiches espèces et races sourcées (alimentation, habitat, comportement, santé, reproduction, réglementation).
4. **Partager (à venir)** : volet réseau social — photos de ses animaux, questions à la communauté, commentaires et réponses.

## Forme
- **Une vraie application**, mobile d'abord (Android / iOS via Capacitor), **pleinement utilisable sur PC** dans le navigateur (même app, navigation adaptée : barre d'onglets en mobile, barre latérale sur PC).
- **Une landing marketing** séparée de l'app, pensée comme un entonnoir (PC en priorité) : elle montre concrètement ce qu'il y a derrière la connexion (aperçus réels du carnet, de l'agenda, des fiches, de la communauté), puis mène à « Essayer sans compte ».
- **Direction artistique et message cohérents** entre landing, app web, app mobile et fiches stores (cf. `frontend/docs/DESIGN.md`). Vraies photos d'animaux et de nature sous licence libre vérifiée, jamais d'images générées.

## Accès et offre
| Profil | Animaux | Accès |
|---|---|---|
| **Invité** (sans compte, sur l'appareil) | **1** | App utilisable immédiatement ; invitation discrète à créer un compte pour sauvegarder / synchroniser. |
| **Compte gratuit** | **1** | Sauvegarde et synchronisation multi-appareils. |
| **Abonnement Premium** (in-app, RevenueCat ; pas de Stripe) | **Illimité** | Plusieurs animaux, page publique et QR, atelier d’habitat personnalisable et projets enregistrés, reproduction, accès vétérinaire temporaire et consultation professionnelle multi-actes. |

Passage invité → compte **sans perte de données** (l'animal et son carnet sont rattachés au nouveau compte).

### Céder un animal

Le fichier « Télécharger les données » d'une fiche se remet au nouveau foyer, qui l'ajoute depuis « Ajouter un animal », « J'ai déjà un carnet Captivia ». Il sert aussi à rétablir un animal supprimé.

- Toujours un nouvel animal, dans la limite de la formule, compte ou invité. L'aperçu dit ce qui sera repris et ce qui sera laissé de côté ; rien n'est créé avant la confirmation, puis tout l'est, ou rien.
- Repris : identité, soins réguliers, traitements, vaccins, pesées, rendez-vous, antécédents, reproduction (lisible sans Premium), relevés d'habitat, cent derniers soins, photo si elle est dans le fichier.
- Jamais dans le fichier : compte de l'ancien foyer, page publique, avis de recherche. Parents, dépenses et projets d'habitat ne suivent pas.
- Le format porte une version (`backend/src/animals/carnet-export.service.ts`, `backend/src/carnet-import`). Une rubrique qui change de forme l'augmente ; une rubrique ajoutée s'ajoute aux deux fichiers et au test aller-retour.

### Fin de Premium
Ce qui a été écrit appartient à la personne. Quand l'abonnement s'arrête :

- **tous les animaux restent**, avec leur carnet complet et leurs rappels, y compris ceux au-delà du premier ; seul l'ajout d'un animal est bloqué ;
- les **projets d'habitat** et le **suivi de reproduction** se lisent, s'exportent et se suppriment ; en créer ou en modifier demande Premium ;
- la **page permanente** et son QR code ne répondent plus (l'avis de recherche reste gratuit) ;
- la création d’un nouveau QR vétérinaire temporaire est réservée à Premium ; les QR déjà émis restent utilisables au maximum 30 minutes, révocables à tout moment. Les actes déjà consignés, leur provenance et leurs rappels restent accessibles dans le carnet gratuit ; la saisie manuelle, les visites, les traitements, les vaccins, les mesures et l’impression/export restent ouverts ;
- un e-mail et la page Abonnement disent ce qui reste, ce qui s'arrête et ce qui revient avec un nouvel abonnement.

Un paiement refusé n'est pas une fin d'abonnement : Premium reste ouvert pendant le délai de grâce du store et jusqu'au bout de la période payée (`docs/PAYMENTS.md`).

### Avis de recherche d'un animal perdu
Gratuit pour tout compte, et un avis ne reste jamais en ligne à l'insu de la personne :

- **Pendant 30 jours** après la publication, ou après la dernière confirmation, l'avis est public.
- **À 30 jours**, Captivia demande « Toujours perdu ? » : dans la fiche de l'animal, et par un seul e-mail (si l'envoi d'e-mails est configuré et l'adresse du compte vérifiée). « Oui » relance 30 jours ; modifier l'avis aussi.
- **À 90 jours sans réponse**, l'avis n'est plus public : son lien répond comme un lien inconnu (ou, avec Premium, montre la page permanente sans l'avis). Il reste en brouillon dans la fiche et revient en ligne d'un geste, avec le même lien.
- **« Retrouvé »** efface aussitôt la date, le lieu, le message et les coordonnées.

Le lien public ne porte pas de langue : chaque personne lit la page dans la sienne. Règle appliquée par `backend/src/animals/lost-notice.policy.ts` et la maintenance quotidienne.

### Accès vétérinaire (décision du propriétaire, 2026-12-28)

Premium permet d’inviter le vétérinaire pour consigner une consultation multi-actes via un lien privé temporaire, avec vérification professionnelle lorsqu’une identité contrôlée est disponible. Les filtres d’historique médical (catégorie, période, recherche) font également partie du suivi avancé Premium, sans masquer les actes au compte gratuit. L’accès à l’annuaire et aux soins essentiels, la saisie manuelle et l’historique des actes, quelle que soit leur provenance, restent gratuits. Ce dispositif n’est pas un passeport officiel. Aucune statistique avancée ni partage familial nouveau n’est annoncé comme livré.

### Décision D-16 (validée par le propriétaire le 2026-10-02)
Aujourd'hui le carnet de santé détaillé (soins, mesures, vaccins) est réservé au Premium dans l'API. Proposition alignée sur la promesse « on y consigne tout » : **le carnet complet est disponible pour l'animal unique de l'invité et du compte gratuit** ; le Premium débloque **plusieurs animaux** (+ éventuels extras : export avancé, partage vétérinaire, stockage photo étendu). Validé.

## Réseau social (volet à venir) — exigences à prévoir dès maintenant
- Publications (photos d'animaux), questions, commentaires, réactions ; profils publics minimalistes (pseudo, avatar, animaux montrés volontairement).
- Comptes requis pour publier (pas d'invité) ; âge minimal conforme aux CGU.
- Modération : signalement, masquage, blocage d'utilisateurs, file de modération opérateur, règles de communauté, conformité DSA (point de contact, motifs de retrait, recours).
- Stockage des médias : stockage objet (ex. Cloudflare R2, offre gratuite) avec redimensionnement et retrait des métadonnées EXIF (géolocalisation).
- Ne jamais mélanger les données de santé privées et le contenu public : partage explicite uniquement.

### Ce que fait le volet (décembre 2026, fermé par défaut)
- **Suivre** un membre ou une espèce (« thème »). Seuls les nombres d'abonnés et d'abonnements sont publics ; les listes ne sont lues que par le membre, qui peut retirer un abonné. Bloquer rompt le suivi dans les deux sens ; débloquer ne le rétablit pas.
- **Fil** « Pour tous » ou « Abonnements », **toujours par date**, de la plus récente à la plus ancienne. Ni score, ni recommandation calculée ; les membres proposés sont ceux qui ont publié récemment. L'écran des règles le dit (DSA, art. 27) : si l'ordre change un jour, ce texte change avec lui.
- **Recherche** dans les publications, les membres et les espèces ; `@pseudo` et `#mot` deviennent des liens, les seuls d'un texte de membre.
- **Enregistrer** une publication est privé : son auteur n'en sait rien.
- **Profil** : présentation de 160 caractères, jusqu'à 6 animaux choisis (nom, espèce, photo de leur dernière publication ; rien du carnet).
- **Messages privés**, à deux et en texte seul. On écrit directement à un membre qui nous suit ; sinon, le premier message est une demande, et un seul message part tant qu'elle n'est pas acceptée. Chacun choisit qui peut lui écrire : tous les membres, ceux qu'il suit, personne. Pas de « vu », pas de « en ligne ». Refuser une demande n'est pas annoncé à son auteur.
- **À qui appartient une conversation** : aux deux. La supprimer ne l'efface que de son côté ; quand les deux l'ont supprimée, ou quand l'un quitte la communauté ou supprime son compte, elle est effacée pour les deux.
- **L'équipe ne lit pas les messages** : elle voit celui qu'un membre signale, et trois messages avant lui au plus. Quitter la communauté n'efface pas ce signalement.

## Ton
Précis, chaleureux sans mièvrerie, factuel : des chiffres plutôt que des adjectifs (« 3 soins aujourd'hui », « dernière pesée il y a 12 jours »). Pas de superlatifs creux ni de jargon technique visible.

### Règle d'écriture (propriétaire, 2026-10-02)
Les textes affichés (landing, app, stores) doivent être **naturels, chaleureux, un peu marketing** — jamais la reformulation des consignes internes. Aucun mot de ce document ou des briefs (« promesse », « piliers », « entonnoir », « derrière la connexion », « carnet de terrain »…) ne doit apparaître tel quel à l'écran. Chaque titre doit donner envie plutôt que décrire la section ; test : « une marque grand public l'écrirait-elle sur sa page d'accueil ? ».
