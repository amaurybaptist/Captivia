# Réveil à l'échéance, même si Render dort (option désactivée)

Ce package est **indépendant** du front, de Netlify et du déploiement Render. Il ne contient
ni compte utilisateur, ni adresse e-mail, ni type de soin, ni accès direct à la base. Il ne
réveille l'API que pour la prochaine échéance annoncée ou pour un filet de réconciliation
horaire. Il n'est pas en production après la simple fusion de la PR.

Le service Render demeure responsable de l'envoi réel (Web Push / SMTP / push natif si
configuré), du calcul de l'heure réelle, des autorisations, des suppressions, de la version des
rappels, des heures calmes et de la déduplication. Si Render est indisponible plutôt que simplement
en veille, ce mécanisme n'est pas un service d'envoi de remplacement.

## Activation manuelle, après accord du propriétaire

1. Vérifier que le compte Cloudflare peut utiliser Workers Free et les Durable Objects SQLite.
   Ne pas choisir de formule payante. Revoir les sous-traitants et conditions RGPD avant publication.
2. Depuis ce dossier, déployer avec Wrangler officiel dans le compte choisi, seulement lors de
   l'activation approuvée. Le fichier `wrangler.toml` initialise un objet SQLite unique et
   conserve `SCHEDULER_ENABLED=false`. L'origine d'exemple n'est pas une API accessible.
3. Définir `BACKEND_URL` comme origine HTTPS exacte de l'API Render, sans chemin. Générer
   deux secrets distincts et aléatoires (32 octets minimum), jamais dans Git ou les logs :
   `AUTOMATION_SECRET` (Worker → API), `SCHEDULER_SECRET` (API → Worker).
   Utiliser les secrets du Dashboard ou `wrangler secret put`. Poser les mêmes valeurs
   dans Render et `SCHEDULER_URL=https://<worker>/schedule` dans Render.
4. Activer `SCHEDULER_ENABLED=true` dans les réglages Worker et le pont côté API selon
   la procédure d'exploitation. Ne jamais activer une adresse de preview vers la production.
   Le premier passage démarre lors d'une inscription authentifiée ou du filet horaire
   (minute 17 de chaque heure UTC). Ne pas lancer un service de ping en complément.
5. Contrôler sur compte de test : un rappel prévu après plus de 15 minutes sans visite,
   réception réelle sur téléphone verrouillé et Gmail, état final, report puis annulation,
   échec transport, coupure durable et reprise, doublons, quotas et fuseau horaire. Une
   confirmation HTTP du Worker atteste exclusivement la programmation, pas une livraison.
6. Si un test échoue, remettre `SCHEDULER_ENABLED=false` (aucun appel externe ni nouveau
   réveil ; un ancien alarm peut encore se déclencher une fois et est neutralisé), retirer
   la configuration du pont côté Render, conserver les rappels locaux et revoir la cause.
   Ne pas effacer de données de soins.

## Contrat interne

- `POST /schedule` (Worker), `Authorization: Bearer <SCHEDULER_SECRET>`, JSON
  `{"nextWakeAt": 1800000000000}` : instant UTC en millisecondes, dans les prochaines 24 h
  (tolérance de 10 min pour un ancien événement proche). Un message reçu hors ordre ne peut
  jamais repousser un réveil. Réponse 202. Une ancienne demande peut provoquer un passage
  supplémentaire mais le serveur revalide les soins et l'envoi.
- `GET /health` (API, seulement pour préchauffer une échéance future connue, au plus 90 s avant) :
  ce test ne consulte pas Neon, et ne déclenche pas d'envoi.
- `POST /internal/automation/tick` (API choisie par la configuration fixe), HTTPS et
  `Authorization: Bearer <AUTOMATION_SECRET>`, JSON `{}`. Retour 200
  `{"nextWakeAt": <epoch-ms-ou-null>}` : l'API a fini son travail de planification et renvoie
  la prochaine échéance, ou `null` lorsqu'elle ne connaît pas la suivante. Réponse non-200,
  réponse invalide, redirection et timeout sont des échecs. Le Worker ne fournit pas son
  horloge comme heure de livraison : l'API se fonde sur son heure actuelle.

Le DO garde une seule alarme et un état technique transactionnel ; pendant un appel externe
(max. 120 s), un nouveau réveil plus proche peut être enregistré. Un bail persistant de 3 min
permet la reprise si l'objet s'arrête pendant un appel. Les échecs sont retentés après 1, 2, 4,
8, 16, 32 puis 60 minutes au maximum ; le filet horaire répare une alarme disparue. Cela ne
remplace pas les mesures de idempotence du serveur : une réponse perdue après un envoi peut
occasionner une nouvelle tentative. Un déplacement du prochain réveil vers l'avenir est décidé
par l'API et non par les messages de programmation reçus dans le désordre.

## Compatibilité et budget

L'offre Cloudflare gratuite SQLite comporte des plafonds partagés (100 000 requêtes/jour,
13 000 GB-secondes/jour, 5 M lectures et 100 000 écritures de lignes/jour, 5 GB de stockage).
Les alarmes et les écritures sont comptées et les dépassements peuvent interrompre le service.
Un objet inactif ne consomme pas de durée de calcul. Vérifier la consommation après activation.
Neon Free (100 CU-h/mois et mise en veille après 5 minutes) ne tolère pas un polling permanent.
À 0,25 CU, un contrôle horaire avec uniquement cinq minutes d'activité représente déjà environ
15,5 CU-h par mois de 31 jours ; les vraies échéances et scans ajoutent de l'activité. Un grand
nombre d'utilisateurs peut rendre l'offre gratuite insuffisante malgré l'alarme à l'échéance.
Ne pas promettre une heure exacte : reprise Render, horloge Cloudflare, quotas, réseau, permissions
et OS peuvent retarder ou empêcher la remise. Les rappels programmés sur le téléphone peuvent
rester ponctuels sans dépendre de ces services tant que les permissions et l'horizon le permettent.

Documentation officielle :
- [Cloudflare Alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)
- [Cloudflare Durable Objects Pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Render Free](https://render.com/docs/free)
- [Neon Plans](https://neon.com/docs/introduction/plans)

## Test local

`npm test` (Node 22+, sans installation ni réseau). Simulation de l'état transactionnel et du transport HTTP.

Test optionnel du véritable runtime local Workerd/SQLite, avec transport HTTP intégralement
simulé (aucune clé ni compte Cloudflare requis, aucune publication) :

```bash
npm install --no-save --package-lock=false miniflare@4.20260730.0
node scripts/runtime-smoke.mjs
```

Après autorisation, tester également en environnement isolé, puis la réception mail/push
avant toute activation de production. Les tests locaux ne prouvent pas la réception réelle.
