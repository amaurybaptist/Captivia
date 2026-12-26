# Recette groupée — carnet, annuaire et notifications

**Statut :** préparation locale, non publié. Les PR 16 et 17 et les corrections sont à réunir sur
une seule branche en brouillon. Une PR individuellement fusionnable ou un aperçu « ready » n'est
pas une CI verte. Exécuter `npm run check` (PostgreSQL jetable, lint, unitaires, Playwright, build web
et export mobile), `db:drift` et les vérifications de sécurité. Documenter les résultats (SHA,
appareil, heure prévue/réelle, succès, échec ou non testé). Aucune mise en production avant accord.

## Préconditions / fournisseurs

- SMTP/Brevo et Web Push/VAPID ont été essayés sur le compte pilote le 26 décembre 2026 à 09:09
  (Europe/Brussels), push sur Android verrouillé et e-mail reçus. L'API était active, donc ce test
  ne constitue pas un essai pendant la veille. Authentifier le domaine expéditeur et vérifier
  l'adresse publique de réponse/modération avant ouverture ; Firebase/APNs restent à configurer
  et à tester séparément des PWA.
- Surveiller Render Free (veille après 15 min, réveil généralement autour d'une minute,
  750 h/mois), Neon (stockage/calcul/restauration), crédits Netlify et limites Brevo ; vérifier
  comptes et coûts avant activation. Vérifier la planification extérieure par exécution réelle
  et non simple succès HTTP. Pas de ping permanent pour simuler un serveur toujours actif ; pas
  de garantie à la minute exacte. Pas de souscription ni modification DNS automatique.
- La communauté reste `COMMUNITY_ENABLED=false` tant que deux opérateurs vérifiés, adresse de
  contact professionnelle, stockage S3/R2 et tests ne sont pas prêts. Deux buckets standard
  (public : photos ; privé : quarantaine, jamais de carnet), jeton Object Read & Write limité
  aux deux ; si juridiction UE, utiliser endpoint `.eu.r2.cloudflarestorage.com`. Le domaine
  public HTTPS et `NEXT_PUBLIC_MEDIA_BASE_URL` doivent correspondre (CSP et nouveau build).
  R2 : 10 Go-mois, 1 M écritures, 10 M lectures gratuits puis facturables ; sorties gratuites.
  [Tarifs R2](https://developers.cloudflare.com/r2/pricing/) et
  [jetons R2](https://developers.cloudflare.com/r2/api/tokens/).

## Recette réelle — base et comptes isolés

1. Créer uniquement des comptes A/B de recette (adresses dédiées et consentement pour envois),
   animaux et documents synthétiques. Vérifier inscription, permissions, refus puis réautorisation,
   caméra, QR et code OTP. Vaccin, traitement, rappel, visite : enregistrer, contrôler affichage
   agenda/carnet (pas de doublon), déplacer/annuler puis vérifier que l'ancien rappel ne part pas.
   QR expiré/réutilisé, compte B et URL directe ne doivent jamais donner accès au carnet A ni à sa
   photo médicale. Demande professionnelle non vérifiée reste déclarative.
2. Programmer un rappel à l'avenir avec notifications autorisées sur Samsung ; enregistrer
   l'échéance et le fuseau. Fermer tous les onglets Captivia, verrouiller l'appareil (ne pas
   confondre fermer avec forcer l'arrêt du navigateur), cesser les pings sur la seule instance de
   recette et observer >15 min sans trafic entrant. Confirmer l'arrêt d'instance dans les
   événements Render avant l'échéance ; ni GET `/health`, ni site ouvert pendant l'attente. La
   commande planifiée doit fonctionner indépendamment de l'instance ou la réveiller explicitement,
   enregistrer l'heure réelle et faire livrer le rappel sur téléphone verrouillé. Vérifier e-mail
   réel séparément et secours si push indisponible. Répéter hors ligne puis reconnecté, fuseau
   été/hiver, heures calmes et changement de préférence ; noter délais et limites sans promettre
   100 %. Si le serveur n'a pas dormi, test non concluant à refaire en recette.
3. Rejouer le même job, déclencher deux exécutions concurrentes, interrompre après réservation/avant
   envoi et après acceptation fournisseur. Aucun doublon ordinaire ; envoi externe et confirmation
   DB ne sont pas atomiques : documenter le risque résiduel. Vérifier état durable et tentatives,
   erreurs temporaires avec backoff, abonnement expiré invalidé, consentement retiré ou adresse
   changée avant reprise, et absence de données médicales dans logs/écran verrouillé. Une exécution
   vide réussit sans notification. Tester resynchronisation du carnet et nouveau rappel après
   consultation QR (notification propriétaire générique), y compris redémarrage entre écriture
   et livraison.
4. App native : tester hors connexion après synchronisation, redémarrage de l'appareil, économie
   d'énergie, modification, suppression et multi-appareils ; vérifier qu'une notification locale
   et un push distant ne produisent pas de doublon ordinaire. Tester iOS séparément.
5. Communauté (recette seulement, deux comptes + deux opérateurs dédiés) : photo test upload et
   affichage, likes/réponses/abonnements, demande DM (silencieuse par design) puis acceptation et
   nouveau premier message non lu ; notification facultative sans texte privé, blocage et suppression
   empêchent tout nouvel accès/envoi. Signaler, faire décider un opérateur, recours traité par
   l'autre ; test des alertes génériques aux modérateurs et des e-mails de décision/report, y
   compris panne temporaire et rattrapage de maintenance. Image masquée déplacée en privé,
   suppression vérifiée (purge CDN si besoin). Vérifier que le carnet médical n'est jamais visible et
   que l'opérateur ne voit que l'extrait signalé, pas toute conversation. Tester refus des invités de
   publier et compte non vérifié.
6. Vérifier maintenance après sommeil au passage d'une tâche quotidienne : relances des notifications
   de modération, anciens signalements et recours, purge selon RUNBOOK. Les événements sociaux restent
   en base/compteurs si push best-effort échoue ; ne promettre pas un push sur chaque like/DM. Les
   annonces de message sont groupées par conversation ; respecter heures calmes/consentement, ne
   pas relancer après lecture ou blocage. **Avant ouverture** : distinguer la relance d'un e-mail
   de décision initiale de celle d'un recours (actuellement non persistée séparément).

## Publication, vérification, retour arrière

- Avant publication : noter SHA main et identifiants des derniers déploiements sains Render/Netlify,
  vérifier sauvegarde chiffrée et capacité de restauration sur branche test. Migrations additives
  compatibles N-1, aucun changement destructif. Préparer configuration et limites, laisser drapeaux
  communautaires à false. Une CI/Security verte sur SHA exact et aperçu effectivement testé.
- Après accord/fusion : laisser `migrate-production` puis `deploy-api` s'achever, confirmer SHA/version
  réellement servie et `GET /health` + `/health/ready`, site Netlify exact, vérifier connexion/carnet/
  agenda et un rappel de recette. Surveiller logs/indicateurs de runs, dernier traitement réussi,
  retard et erreurs agrégées sans PII ; comparer compteurs avant/après, aucune hausse d'envoi anormale.
  Vérifier quotas et nettoyer données/abonnements/objets synthétiques, restaurer paramètres et
  permissions du pilote, désactiver planification spécifique de recette (pas celle de production).
- En cas d'incident : mettre en pause uniquement le déclencheur fautif pour éviter la tempête,
  conserver les échéances et états de livraison ; débrancher le volet communauté
  (`COMMUNITY_ENABLED=false`) plutôt que perdre ses données. Rollback Render Events/Deploys vers
  dernière image saine, Netlify Deploys → Publish deploy précédent (verrouille l'auto-publication).
  Vérifier `/health`, `/health/ready` ; conserver les migrations additives. Si restauration DB
  nécessaire, procédure RUNBOOK §3 et accord spécifique (pas d'écrasement). Ne rien fusionner d'autre
  avant correctif ; réactiver publication/configuration et planification seulement après réconciliation
  des événements déjà livrés, pour ne pas renvoyer en masse.

Références : [DEPLOY](DEPLOY.md), [RUNBOOK](RUNBOOK.md), [Render Free](https://render.com/docs/free),
[Cloudflare R2](https://developers.cloudflare.com/r2/buckets/public-buckets/),
[Neon Free](https://neon.com/docs/introduction/plans).
