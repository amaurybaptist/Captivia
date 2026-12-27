# Logo Captivia — D-15

Le propriétaire a retenu la proposition n°14, le 26 décembre 2026 : patte corail, œil de reptile
turquoise et feuille vert vif, reliés en un signe circulaire. Le motif a été redessiné en SVG
vectoriel dans `src/components/ui/brand-mark.json` (source de la marque affichée et des icônes).
Le propriétaire a validé son redessin le 27 décembre 2026 : cercle plein, formes emboîtées, interstices
constants. `shapes` sert à partir de 33 px, `smallShapes` en dessous.
Aucun bitmap de la planche de propositions n'est ajouté au dépôt.

Depuis `frontend/` :

- `npm run assets:web` régénère `captivia-mark.svg` et `captivia-mark-small.svg`, les icônes web, le favicon, le badge et les manifestes ;
- `npm run assets:mobile:sources` régénère les sources Android/iOS, les ressources Android versionnées et l'icône Play.

Les icônes natives iOS seront générées dans le projet natif au prochain build mobile.
