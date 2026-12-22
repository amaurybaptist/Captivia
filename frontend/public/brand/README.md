# Logo Captivia — PROVISOIRE

`captivia-mark.svg` est un logo provisoire : feuille papier sur mousse (`#2F5D46`), pastille ambre, aux couleurs de `docs/DESIGN.md` § 3.1.
Il doit être remplacé par le logo maître 1024×1024 fourni par le designer (décision D-15, voir `docs/PLAN-PRODUCTION.md`).

Sa géométrie est dans `scripts/brand-mark.mjs`. Après un changement, depuis `frontend/` :

- `npm run assets:web` régénère ce fichier, le favicon, les icônes du site (`src/app/icon.png`, `src/app/apple-icon.png`, `public/icons/*`) et les manifestes par langue ;
- `npm run assets:mobile:sources` régénère les sources de l'app (`mobile/assets/`).

`public/badge.png` (silhouette blanche des notifications) ne dépend pas de la couleur.
