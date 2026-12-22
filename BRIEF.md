# Brief commun aux lots (à lire en entier)

Captivia : app de suivi pour propriétaires d'animaux (NestJS + Prisma / Next.js 16 + next-intl + Capacitor).
Le propriétaire a donné carte blanche pour terminer l'application. Vous livrez un lot complet, au niveau d'un produit fini :
chaque écran touché doit être clair, beau, rapide, utilisable au pouce sur un téléphone de 360 px et au clavier sur ordinateur.

## Espace de travail
- `S=/tmp/claude-0/s/846822313995/scratchpad`. Votre lot vit UNIQUEMENT dans `$S/lots/<lot>` (branche locale `lot/<lot>`).
  Ne modifiez jamais `/home/user/Captivia`, `$S/wt`, ni l'espace d'un autre lot. Vous êtes seul sur cette machine. Poussez UNIQUEMENT sur votre branche `travail/<lot>` (`git push origin HEAD:refs/heads/travail/<lot>`), sans jamais ouvrir de pull request ni pousser ailleurs ; aucun autre appel qui écrit sur un service externe.
  Production : GET anonymes seulement. Aucun nom, e-mail ou information du propriétaire dans une requête externe.
- Règles du dépôt : `AGENTS.md`, `frontend/docs/DESIGN.md`, `docs/MESSAGING.md` § 0 (à lire avant d'écrire un écran ou un texte).
- `work/base` est la base commune de tous les lots (déjà en avance sur `main`) : comparez avec `git diff work/base...HEAD`. Le dépôt est PUBLIC : n'écrivez ni dans un commit, ni dans un fichier, ni dans un message de commit la description d'une faille ou d'un défaut de sécurité, ni aucune donnée personnelle.
- Bases : `postgresql://captivia:captivia@localhost:5432/captivia_test_<lot>?schema=public` pour les tests, `captivia_lot_<lot>` pour l'app lancée. Les deux sont migrées et contiennent le catalogue.
  Tests backend : `cd backend && DATABASE_URL=… JWT_SECRET='ci-test-secret-at-least-16-chars-long' NOTIFICATIONS_SCHEDULER_ENABLED=false REDIS_ENABLED=false $S/heavy npx jest <fichiers> --runInBand`.
- Machine de 4 cœurs : TOUTE commande lourde (jest, tsc, eslint, build) passe par `$S/heavy <commande>` (3 à la fois au plus). Lancez les tests des fichiers touchés, pas toute la suite ;
  découpez ce qui dépasse 2 minutes. Dépendances déjà installées par `setup.sh`.
- Voir l'app : `$S/dev <lot> start` (site 33NN, API 31NN, SMTP factice, arrêt automatique après 12 min) puis `$S/dev <lot> stop` dès que vous avez fini de regarder.
  Navigateur : playwright depuis `$S/lots/<lot>/frontend` (`chromium.launch({executablePath:'/opt/pw-browsers/chromium'})`, locale fr-FR). Compte : `POST /auth/register` avec
  `{"email","password","acceptTerms":true,"ageConfirmed":true}` ; session = clés localStorage `token`, `refreshToken`, `user` ; Premium : `update "User" set "isPremium"=true,"emailVerifiedAt"=now()` dans VOTRE base.
  Regardez vos écrans (390×844 et 1280×900, clair et sombre) avec l'outil Read sur les captures : on ne livre pas un écran qu'on n'a pas vu. Captures dans `$S/lots/<lot>-shots/`, hors du dépôt.
- Ne tuez que vos propres processus, par PID.

## Règles qui font rejeter un lot
- `backend/prisma/schema.prisma` et `prisma/migrations/` : INTERDIT d'y toucher (sauf consigne du lot). Le schéma a déjà tout ce qui est prévu : lisez les commentaires des champs neufs.
- Textes : jamais en dur ; `frontend/messages/<l>.json` dans les SIX langues (fr vous, de Sie, es tú, it tu, pt-PT, en), vraies traductions idiomatiques, indentation 2, LF final. Clés neuves regroupées dans des espaces de noms cohérents.
  Interdits : « ! », émojis, superlatifs, « Découvrez », « en quelques clics », « simplement / facilement », « IA », « Veuillez / Vous devez », « soigne / guérit », message brut d'API, vocabulaire interne. Phrases courtes, concrètes, chaleureuses.
- Style : jetons et composants de `@/components/ui` seulement (garde-fou grep d'AGENTS § 4) ; `min-h-11`, focus visible, statut jamais porté par la couleur seule ; un seul bouton primaire par zone ; pas de carte dans une carte ; toute page commence par `SectionHeader`.
  `globals.css` et `AppShell.tsx` appartiennent au lot « coquille » : besoin d'une classe → fichier css à côté du composant.
- Export mobile statique (AGENTS § 2.7), sécurité et appartenance (§ 2.8), jamais de donnée de santé, de prix, de loi ou de source inventée (§ 2.4, § 6). Jamais de test ou de lint désactivé ou affaibli (un test qui décrit l'ancien comportement voulu se réécrit, en disant pourquoi).
- Fichiers d'autres lots : ne les modifiez que si votre lot ne peut pas fonctionner sans, au minimum, et notez-le. `docs/PLAN-PRODUCTION.md`, `docs/legal/**`, `docs/RUNBOOK.md` : n'écrivez pas dedans, listez ce qu'il faut y changer dans vos notes (données personnelles, durées, variables d'environnement, décisions).
  Les autres documents de votre domaine se mettent à jour avec le code.
- Tests : chaque comportement neuf ou corrigé a un test qui échouerait sans la correction (backend jest unitaire + e2e, frontend jest). `frontend/jest.config.ts` permet `jest.unmock('next-intl')` pour lire les vrais textes.
- Commentaires de code : rares, en français, la raison plutôt que la description. Aucun identifiant de modèle, aucune mention d'outil.
- Commits locaux réguliers et ciblés : `git add <fichiers> && $S/commit.sh "feat(domaine): message en français"` (ajoute l'auteur et la ligne de co-auteur). `git checkout frontend/AGENTS.md` avant chaque commit si `next dev` l'a modifié.

## Fin de lot
1. `$S/heavy npx tsc --noEmit` et eslint sur les fichiers touchés (front et/ou back), tests touchés verts, `npx jest src/lib/__tests__/i18n-parity.test.ts` : aucune anomalie (sur un espace créé avant 14 h 25, seules les clés `habitatStudio.*` et `learnNav.quiz` peuvent rester signalées), garde-fou de style vide, rien de non commité.
2. `$S/lots/<lot>.notes.md` : ce qui change pour l'utilisateur, décisions prises, ce qui reste et pourquoi, documents à mettre à jour, variables, points à regarder de près à la relecture.
3. Serveur du lot arrêté.

## Avant de rendre
- Une refonte visuelle complète est en préparation et s'appliquera ensuite à tous les écrans (jetons, polices, composants). Soignez la fonction, les parcours, les textes, la justesse et l'accessibilité ; restez sur les composants existants et ne passez pas de temps sur la décoration.
- `travail/<lot>` poussée, rien de non commité. Notes du lot dans `$S/lots/<lot>.notes.md` ET dans un DERNIER commit séparé « chore: notes du lot » sous `.travail/<lot>.md` (il sera retiré à la fusion ; pas de détail de sécurité dedans).
