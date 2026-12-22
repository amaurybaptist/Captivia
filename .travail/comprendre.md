# Lot « comprendre » : notes

## Ce que le lot apporte

- Thème « Comprendre son animal » : 182 questions (61 faciles, 63 moyennes, 58 difficiles), six langues.
- « Qui suis-je ? » : 110 espèces, six indices puis la photo, six langues.
- Fonctions pures testées : question du jour pour mes animaux, énigme du jour, partie libre, comparaison des réponses par langue, résultat, texte de partage.
- Aucun écran : rien ne change pour l’utilisateur tant que le contenu n’est pas branché. Marche à suivre : `docs/JEU-ANIMAUX.md`, « Brancher le thème ».

## Décisions

- Pas de source, pas de question. Chaque citation est retrouvée mot pour mot par `python3 frontend/scripts/check-companions.py --online`. Hors ligne, les tests contrôlent les empreintes.
- Les urgences renvoient toujours au vétérinaire ou au centre antipoison. Ni dose, ni diagnostic.
- Les noms d’espèces suivent ceux que l’application affiche déjà ; les autres noms courants sont acceptés comme réponses.
- Quand un nom de lieu donnerait la réponse dans une langue, il est remplacé par un repère géographique exact.
- Les six banques, leurs images, les écrans, le schéma et les migrations ne sont pas modifiés. Seul fichier existant complété : `docs/JEU-ANIMAUX.md`.

## Ce qui reste

- Ajouter la catégorie `companions` au catalogue, aux types et, pour les parties classées, au serveur.
- `check-quiz-content.py` attend 200 questions et une image par question : laisser ce thème à `check-companions.py`.
- L’application n’a pas de page « dangers » : sans `dangersPath`, le lien mène à la fiche.

## À regarder à la relecture

- Les relecteurs et les joueurs d’essai étaient des agents, pas des enfants, des vétérinaires ni des locuteurs natifs.
- Noms usuels sans source consultée dans certaines langues, surtout en portugais (conure, rainette de White, dendrobate) et en italien (hérisson africain, grenouille cornue).
- Fiches de l’application à harmoniser : longévité du néon bleu (5 à 8 ans ou 2 à 5 ans) et du caméléon casqué (6 à 8 ans ou 3 à 6 ans).
- Quelques longévités viennent de parcs zoologiques ou de sites d’éleveurs.
- Espèces presque identiques à une espèce non listée : mygale à genoux rouges, poisson-clown, conure, grenouille cornue, grenouille tomate.
- Le nom de fichier des photos contient le nom anglais de l’animal.
- Ajouter une question change l’ordre des questions du jour. Ajouter une énigme demande une nouvelle ligne dans `DAILY_EDITIONS`.

Aucune variable d’environnement, aucune donnée personnelle, aucun changement à reporter dans le plan, les textes légaux ou le runbook.
