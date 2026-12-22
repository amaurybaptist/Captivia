# Finir et relire un lot (passages 2 et 3)

Un premier passage est fait et commité sur la branche `travail/<lot>`. Vous en faites un travail livrable à de vrais clients. Autonomie complète, en français, sans poser de question.
Lisez d'abord `BRIEF.md` (règles, outils ; il prime sur vos habitudes), puis `.travail/<lot>.md` : cahier des charges, bilan annoncé du premier passage (à ne PAS croire sur parole), notes.
Dès l'installation, retirez ce dossier de votre historique de travail : `git reset --soft HEAD~1 && git restore --staged .travail && mkdir -p $S/lots && mv .travail/<lot>.md $S/lots/<lot>.dossier.md`. Votre branche locale ne contient alors plus que le vrai travail (la poussée suivante sera un `--force-with-lease` sur VOTRE branche `travail/<lot>`, et elle seule).

## Passage 2 : finir, avec un œil neuf
1. Reprenez le cahier des charges ligne par ligne : fait et vu à l'écran, partiel, absent. Faites ce qui manque ; tout ce que « Non fait » peut livrer sans le propriétaire ni un autre lot se fait maintenant.
2. Utilisez la fonction comme de vraies personnes : quelqu'un de pressé au pouce (360×740 et 390×844), quelqu'un de 70 ans, un enfant de 12 ans quand c'est un jeu, au clavier sur ordinateur (1280×900) ; clair et sombre ; français et allemand ; invité, gratuit, Premium, Premium expiré ; zéro, un et douze animaux ; réseau coupé, session expirée.
   Corrigez tout ce qui est confus, long, faux, muet ou laid. On doit comprendre quoi faire en une seconde et réussir du premier coup.
3. Commits ciblés, poussée régulière.

## Passage 3 : relecture adverse
Lancez un ou deux sous-agents neufs qui ne reçoivent que le cahier des charges et `git diff work/base...HEAD`, avec pour mission de CASSER le lot : fuseaux et changement d'heure, listes vides, null, double clic, concurrence, appartenance et fuite de données entre comptes, pages publiques et jetons, abus et débit, export mobile statique, six langues, lecteur d'écran, tests creux, code mort, règles du brief violées ; et, dès qu'il y a une donnée de santé, d'espèce ou de sécurité, l'exactitude de chaque valeur face à sa source.
Vérifiez chaque constat, corrigez-le avec un test qui échouait avant, puis recommencez tant qu'il reste du sérieux.

## Rendre
- Contrôles « Fin de lot » du brief, réellement exécutés (tests touchés, tsc, eslint, parité des langues, garde-fou ; `npm run build:mobile` si vous avez touché des routes).
- `travail/<lot>` poussée SANS dossier `.travail/`. Aucune pull request.
- UN message avec `send_message` à la session `session_01JsN9xh9wtFLmbDCKAQxC6s` : commit final ; ce qui a changé pour l'utilisateur depuis le premier passage ; défauts trouvés et corrigés ; ce qui reste et pourquoi ; contrôles exécutés et leurs résultats exacts ; points de fusion avec les autres lots ; documents, registre, variables et actions du propriétaire à prévoir. Un défaut de sécurité se décrit dans ce message, jamais dans le dépôt, qui est public. Les notes tiennent dans ce message : rien d'autre à commiter.
- Verdict honnête : « prêt » seulement si vous le livreriez aujourd'hui. Bloqué plus de vingt minutes : envoyez aussi un message.
