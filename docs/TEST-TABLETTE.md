# Essai complet sur une tablette Android

Fichier maître pour une session de travail **lancée sur l'ordinateur où la tablette est branchée**. Il se suit
de haut en bas. Le script fait tout ce qui se mesure ; la liste de l'étape 5 couvre ce qu'il faut voir ou
entendre. À la fin, un rapport dit ce qui est réussi, échoué ou non testé.

## Règles

- **Jamais la production.** L'app de test parle à une API lancée sur l'ordinateur. Ne lancer aucune commande
  avec l'adresse de la base Neon ni celle de Render.
- **Données d'essai seulement** : animal « Rubis », compte `essai@example.com`. Aucune vraie adresse.
- **La tablette appartient à quelqu'un.** Ne rien désinstaller, ne rien effacer hors de l'app de test, ne pas
  parcourir ses photos ni ses messages. Prendre une photo d'un objet neutre pour l'essai de l'appareil photo.
- `app.captivia` est le même nom pour l'app de test et l'app publiée. **Si elle est déjà installée, demander
  avant d'aller plus loin** : l'installation échouerait ou remplacerait la sienne.
- Un échec se note et on continue. Un défaut se corrige ensuite, dans une branche, avec un test.
- Ce qui n'a pas été vu est « non testé », jamais « réussi ».

## 1. Préparer l'ordinateur

Se placer sur la branche à essayer, à jour, et noter son commit dans le rapport : `git rev-parse --short HEAD`.

Il faut Node 22, Docker, un JDK 21, le SDK Android 36 et `adb` (Android Studio les fournit), la variable
`ANDROID_HOME`, et `git`.

```bash
adb devices -l
```

La tablette doit apparaître avec `device`. `unauthorized` : accepter le message affiché sur la tablette.
Rien : activer le débogage USB (Paramètres → À propos → sept appuis sur « Numéro de build », puis Options pour
les développeurs), ou changer de câble.

```bash
adb shell pm list packages app.captivia
```

Aucune ligne attendue. Sinon, voir les règles.

## 2. API et base sur l'ordinateur

Depuis la racine du dépôt. La base est neuve et ne sert qu'à cet essai.

```bash
docker run -d --name captivia-tablette -e POSTGRES_USER=captivia -e POSTGRES_PASSWORD=captivia -e POSTGRES_DB=captivia -p 127.0.0.1:5439:5432 postgres:17-alpine
```

```bash
cd backend && npm ci && npm run build
```

```bash
export DATABASE_URL='postgresql://captivia:captivia@localhost:5439/captivia?schema=public'
npx prisma migrate deploy && npx prisma db seed
```

Dans un terminal qui reste ouvert, avec la même variable `DATABASE_URL` :

```bash
JWT_SECRET='essai-tablette-secret-de-32-caracteres' PORT=3001 CORS_ORIGIN='https://localhost' FRONTEND_URL='https://localhost' node dist/src/main
```

`curl http://localhost:3001/health` répond `"status":"ok"`. Sous Windows, passer par Git Bash ou WSL ; `adb` doit
alors être celui qui voit la tablette.

## 3. Construire et installer l'app de test

```bash
cd frontend && npm ci
NEXT_PUBLIC_API_URL=http://localhost:3001 NEXT_PUBLIC_SITE_URL=https://captivia.net npm run build:mobile
npx cap sync android
```

```bash
cd mobile/android && ./gradlew assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
```

La version de debug, et elle seule, accepte une API en HTTP sur `localhost`
(`mobile/android/app/src/debug/`). `adb reverse`, posé par le script, relie le port 3001 de la tablette à celui de
l'ordinateur.

`INSTALL_FAILED_UPDATE_INCOMPATIBLE` : une app signée autrement est présente. S'arrêter et demander.

## 4. Contrôle automatique

Tablette déverrouillée, écran allumé, branchée. Depuis `frontend/` :

```bash
npm run tablet:check -- --neuf --out ../../captivia-tablette
```

Environ dix minutes. Le script ouvre l'app comme au premier jour, crée Rubis, parcourt toutes les pages en
portrait clair et en paysage sombre (en allemand, la langue aux mots les plus longs), mesure l'atelier 3D, lance les
quatre jeux, ferme et rouvre l'app, essaie le bouton retour, la rotation, un lien `captivia.net`, coupe le réseau,
puis remet les réglages de la tablette. Il écrit `rapport.md`, `rapport.json`, `logcat.txt` et une capture par
contrôle.

- Un seul groupe : `--only atelier` (`parcours`, `pages`, `atelier`, `jeux`, `systeme`, `horsligne`).
- Plusieurs appareils : `--serial <id>`.
- `airplane-mode` refusé (Android 10 et avant) : le groupe `horsligne` échoue ; le refaire à la main.
- L'app ne répond pas au script : `chrome://inspect` dans Chrome, sur l'ordinateur, montre la même page.

**Regarder ensuite toutes les captures**, une par une. Le script voit un débordement ou une image cassée, pas une
page laide. Chercher : texte coupé ou trop petit, contenu sous la barre d'état ou la barre de navigation, grand vide,
deux éléments qui se chevauchent, photo mal cadrée, couleur illisible en sombre.

## 5. À voir et à entendre sur la tablette

`adb shell input tap X Y`, `adb exec-out screencap -p > vue.png` et `adb shell uiautomator dump` permettent d'en
faire une partie depuis l'ordinateur. Pour le reste, demander à la personne qui tient la tablette.

| N° | Faire | Attendu |
|---|---|---|
| 1 | Ouvrir l'app depuis son icône | Icône nette, écran de lancement de la bonne couleur, pas d'éclair blanc, même en thème sombre |
| 2 | Toucher un champ en bas d'un formulaire (soin, dépense, relevé) | Le clavier ne cache ni le champ ni « Enregistrer » |
| 3 | Fiche de Rubis → photo → appareil photo | Autorisation demandée à ce moment, photo droite, présente après fermeture de l'app |
| 4 | Même chose depuis la galerie | Photo reprise ; annuler ne change rien |
| 5 | Pendant la prise de vue : `adb shell am kill app.captivia`, puis valider la photo | L'app revient et retrouve la photo |
| 6 | Paramètres → Notifications → activer les rappels, puis « rappel d'essai » | Autorisation demandée, notification avec l'icône Captivia |
| 7 | Créer un soin dans quatre minutes, éteindre l'écran, poser la tablette | Elle sonne à l'heure ; sur l'écran verrouillé, le contenu est masqué |
| 8 | Depuis la notification : « Fait », puis sur une autre « Plus tard » | Le soin est coché, l'autre rappel revient |
| 9 | Même essai réseau coupé, app fermée | Le rappel sonne quand même |
| 10 | Carnet → Partager | Feuille de partage Android, fichier lisible une fois ouvert |
| 11 | Garde → créer un lien → Partager | Le lien part ; ouvert dans Chrome, la page de garde est complète |
| 12 | Page de garde → appeler | L'application Téléphone s'ouvre avec le numéro (ou Android dit qu'aucune app ne convient) |
| 13 | Fiche → Télécharger les données, puis « J'ai déjà un carnet Captivia » | Le sélecteur de fichiers Android voit le fichier, l'aperçu est juste, l'animal est créé ou la limite d'un animal est expliquée |
| 14 | Atelier : tourner d'un doigt, pincer, incliner à deux doigts, régler les trois « Dimensions », faire défiler la page un doigt sur la cuve, changer d'espèce dix fois | Fluide, la cuve reste visible pendant les réglages, pas de chauffe marquée, pas d'écran noir |
| 15 | Mettre l'app en arrière-plan dix minutes, revenir | Même page, scène 3D toujours visible |
| 16 | Écran partagé avec une autre app, puis fenêtre étroite | Mise en page correcte dans les deux tailles |
| 17 | Taille de police Android au maximum | Tout reste lisible et atteignable |
| 18 | TalkBack : ouvrir l'app, ajouter un soin, le cocher | Chaque bouton est nommé, l'ordre est logique, la confirmation est annoncée |
| 19 | Créer un compte `essai@example.com` depuis l'app, puis se déconnecter et se reconnecter | Rubis suit le compte ; après la déconnexion, rien de Rubis ne reste à l'écran |
| 20 | Supprimer le compte dans l'app | Retour à l'accueil, données absentes, la reconnexion est refusée |
| 21 | Bouton retour depuis « Aujourd'hui » | L'app passe en arrière-plan, sans se fermer ni boucler |
| 22 | Fiche d'un animal sans photo, thème clair puis sombre ; ajouter une photo | Le décor passe du jour à la nuit sans trou blanc ; la photo le remplace, tête entière, bord à bord en portrait |

**Ne peuvent pas réussir avec cette app** : achat Premium (produits et clés RevenueCat), notifications envoyées par le
serveur (Firebase), ouverture directe des liens `captivia.net` sans choisir l'app (empreinte de signature à publier),
e-mails (pas de SMTP local). Les noter « non testé », avec la raison.

## 6. Rapport

Compléter `rapport.md` avec les 22 lignes de l'étape 5 (réussi, échoué, non testé) et finir par :

1. le modèle, la version d'Android et celle de la WebView ;
2. les défauts, du plus gênant au plus léger, chacun avec sa capture et la façon de le reproduire ;
3. ce qui n'a pas été testé, et pourquoi.

Les captures et le journal restent sur l'ordinateur : le dépôt est public.

## 7. Ranger

```bash
adb reverse --remove-all
adb uninstall app.captivia
```

La seconde commande seulement si c'est cette session qui a installé l'app.

```bash
docker rm -f captivia-tablette
```
