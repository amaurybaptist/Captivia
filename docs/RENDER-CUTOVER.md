# Bascule de Captivia — interface web portable

Ce document décrit une procédure de bascule réversible. Il ne contient aucun secret et ne constitue pas une autorisation de changer les DNS ou d'engager des frais.

## Architecture et contraintes

- L'interface Next.js autonome est construite avec `frontend/Dockerfile`. La base et le serveur applicatif de production existants restent en place.
- Les services de staging utilisent une base indépendante et un secret JWT indépendant ; jamais d'URL de connexion ni de secret de production sur un frontend.
- Le candidat de secours doit pointer via `NEXT_PUBLIC_API_URL` vers l'origine HTTPS publique du serveur applicatif de production, et `NEXT_PUBLIC_SITE_URL` vers `https://captivia.net`. Le candidat reste `CONTEXT=deploy-preview` (noindex) jusqu'à la validation de bascule ; activer `CONTEXT=production` par un nouveau build uniquement avant la publication définitive.
- Ne pas élargir CORS à `*` ni ajouter d'origine temporaire à la production simplement pour contourner les tests. Les origines officielles `https://captivia.net` et `https://www.captivia.net` doivent être autorisées par le serveur existant.
- L'hébergement gratuit Render est une solution de prévalidation/secours, pas une garantie de disponibilité de production. Vérifier les quotas partagés d'heures, transfert et builds, le temps de réveil et les coûts (https://render.com/docs/free). Ne pas créer de services payants sans accord explicite. Ne pas automatiser de ping de maintien en éveil.
- Les mises à jour automatiques restent désactivées sur les instances de secours pendant les tests.

## Contrôles avant bascule

1. Vérifier l'ID exact du commit testé et le déploiement `live` du candidat. Contrôler les routes d'accueil, de connexion, du catalogue, les politiques CSP et noindex.
2. Sur staging uniquement, vérifier la création du compte invité, l'ajout d'un animal, les routines, les mesures, le carnet imprimable et l'agenda. Tester aussi le parcours de compte permanent et les fonctionnalités dépendantes du stockage, des emails, des notifications et du paiement dans une configuration sûre. Aucun compte réel en staging.
3. Vérifier la santé de l'API officielle et de Neon sans modifier les données ; contrôler la compatibilité des versions et l'existence d'une sauvegarde récente restaurable. Ne pas lancer de migrations ou de seed depuis le frontend. Ne pas considérer un snapshot seul comme une sauvegarde externe.
4. Recenser les variables publiques de production et vérifier leur conformité (notamment les mentions légales et le domaine canonique). Lire la configuration sans exporter ou recopier de secret.
5. Contrôler la capacité et la marge de quota du candidat et de l'API ; si le risque de suspension est trop élevé, demander une décision budgétaire avant le transfert.
6. Sur Render, déclarer le domaine officiel sur le frontend candidat uniquement, vérifier l'allocation de domaines et relever les valeurs DNS indiquées dans le tableau de bord. N'effectuer aucune bascule vers le frontend staging.
7. Chez le fournisseur DNS faisant autorité, relever l'intégralité des enregistrements web actuels (types, noms, valeurs, TTL) et préserver les autres enregistrements, notamment email et vérifications. Vérifier l'accès administratif et préparer un retour arrière. Ne pas changer les serveurs de noms inutilement.

## Bascule (après validation/autorisation)

- Vérifier que le candidat utilise le serveur officiel, pas le serveur staging. Promouvoir la configuration web de production et attendre que ce déploiement soit `live`.
- Mettre à jour uniquement les enregistrements web apex et www avec les valeurs fournies par Render. Contrôler les éventuels AAAA et CAA incompatibles, sans modifier les autres services.
- Vérifier la propagation et les certificats TLS pour les deux noms. Le test doit porter sur le vrai domaine et non seulement sur l'adresse onrender.com.
- Vérifier la page d'accueil, une navigation, la consultation du catalogue, la connexion et les données du compte appartenant au testeur (avec son accord), les parcours essentiels et la cohérence des liens. Surveiller les codes HTTP, la latence et les quotas. Ne pas tester avec les identifiants d'autres utilisateurs.
- Ne pas désactiver ou supprimer Netlify avant validation complète et confirmation de la stratégie de retour arrière.

## Retour arrière

Si TLS, authentification, cohérence des données ou fonctions critiques échouent, rétablir les enregistrements web précédents depuis le relevé, si l'hébergement précédent est disponible. Ne pas restaurer une base ancienne pour annuler une simple bascule frontend : cela risquerait de perdre des écritures récentes. Vérifier de nouveau la résolution DNS et le site. Si l'ancien hébergement est suspendu, prévoir un plan d'urgence avant la bascule.

Documentation fournisseur : https://render.com/docs/custom-domains et https://render.com/docs/configure-other-dns.
