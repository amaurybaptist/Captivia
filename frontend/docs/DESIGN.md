# Captivia — système visuel

Référence unique et finale du design de Captivia (web, app mobile Capacitor, landing), après la
refonte en quatre lots et la passe de finition d'octobre 2026. Toute entorse se justifie ici, dans
le journal des décisions (§ 10), avant d'être codée.

| Quoi | Où |
| --- | --- |
| Vision produit, offre, règle d'écriture | `docs/PRODUCT.md` (fait foi) |
| Mots publiés (landing, stores, boutons) | `docs/MESSAGING.md` |
| Jetons, styles de base, en-tête, pied, coquille de l'app | `src/app/globals.css` |
| Polices | `src/app/[locale]/layout.tsx` (`next/font/google`) |
| Composants | `src/components/ui/*` (barrel `@/components/ui`), `src/components/AppShell.tsx`, cadres `src/components/frames/*` |
| Photothèque et crédits | `src/content/photos.ts`, `public/images/CREDITS.md` |
| Garde-fous | § 9 (grep des motifs interdits, axe, CI) |

Sommaire : 1. Principes · 2. Voix et textes · 3. Jetons · 4. Architecture CSS · 5. Composants ·
6. Mises en page de référence · 7. Imagerie · 8. À ne pas faire · 9. Garde-fous · 10. Journal des
décisions.

---

## 1. Principes

Captivia est **l'app compagnon du quotidien avec ses animaux** : son centre est *l'animal de
l'utilisateur et sa journée* (soins du jour, prochains rendez-vous, alertes, dernière pesée) — ni
un catalogue, ni un site vitrine. L'accueil de l'app est un tableau de bord « Aujourd'hui »
(§ 6.2), les fiches d'espèces viennent en appui (« Bon à savoir »), la landing est une couche
séparée (§ 6.7).

1. **Un carnet, et l'endroit où vit l'animal.** Fond de papier, encre, et en tête d'écran l'animal
   (ou le décor de son milieu) sur une teinte douce. La hiérarchie vient de la typographie, de l'image
   et des teintes, pas d'ombres floues ni de cartes empilées.
2. **Précis avant d'être joli.** Chiffres, unités, dates, sources : « 28–32 °C », « 0,2 ml »,
   « GBIF 2435099 ». Les mesures sont en chiffres tabulaires.
3. **Le vivant en vrai.** Photos réelles sous licence libre, créditées ; sans photo, le décor de son
   milieu, vide : on ne montre jamais un animal qui n'est pas le sien. Jamais de dégradé + initiale, jamais d'image générée.
4. **Une action principale par zone.** Un seul bouton plein (`primary`) par carte ou en-tête.
5. **Accessible par construction.** AA partout (vérifié), focus visible au clavier, zones
   tactiles ≥ 44 px, statut jamais porté par la seule couleur, mouvement réduit respecté.
6. **Le sombre est une encre, pas un filtre.** Les composants lisent des jetons ; aucune classe ne
   porte de variante sombre Tailwind, et la palette Tailwind par défaut n'existe plus (§ 4).

## 2. Voix et textes

`docs/PRODUCT.md` fait foi ; `docs/MESSAGING.md` fixe les mots publiés.

**Ton** : précis, chaleureux sans mièvrerie, factuel — des chiffres plutôt que des adjectifs
(« 3 soins aujourd'hui », « dernière pesée il y a 12 jours »). Phrases courtes, verbes d'action. On
écrit ce que la personne vit ou gagne (« Captivia vous prévient la veille »), jamais ce que l'app
« offre ». Pas de jargon visible (« synchronisation API », « token », « jeton »).

**Règle d'écriture** (propriétaire, 2026-10-02) : aucun mot des briefs à l'écran (« promesse »,
« piliers », « entonnoir », « carnet de terrain », « derrière la connexion »…), aucune formule
méta ; chaque titre donne envie au lieu de décrire la section. Test : une marque grand public
l'écrirait-elle sur sa page d'accueil ?

**Offre, sans pression** : invité et compte gratuit = 1 animal, carnet complet (D-16) ; plusieurs
animaux = compte + Premium. La valeur avant le prix ; l'invité est invité à créer un compte « pour
sauvegarder », jamais bloqué ; le passage invité → compte se dit (« Kaa et son carnet seront
rattachés à votre compte »). Aucun prix codé en dur : le tarif vient des stores.

**Forme d'adresse, par langue** (vérifiée à la passe de finition) :

| Langue | Adresse | Exemple |
| --- | --- | --- |
| fr | vous | « Connectez-vous pour modifier votre mot de passe. » |
| en | you | « Keep their enclosure at 26–32 °C. » |
| de | Sie | « Prüfen Sie Ihre Verbindung. » |
| es | tú | « Comprueba la conexión y vuelve a intentarlo. » |
| it | tu | « Controlla la connessione e riprova. » |
| pt | você (forme « seu / Tente ») | « Verifique o formulário. » |

**Formulations interdites** (et leur remplacement) :

| Interdit | Pourquoi | Écrire plutôt |
| --- | --- | --- |
| « révolutionnaire », « ultime », « incroyable », « magique », « intelligent » | adjectifs creux | le fait chiffré : « rappel 15 min avant » |
| « Découvrez… », « Explorez… », « Plongez dans… » en accroche | cliché | le contenu lui-même : « Boa constricteur — 28–32 °C, 60–70 % » |
| « en quelques clics », « simplement », « facilement » | promesse invérifiable | la durée ou l'étape : « 3 champs à remplir » |
| sur-titres en capitales (« DÉCOUVRIR ») | bruit visuel | rien, ou un repère au-dessus du titre |
| émojis, points d'exclamation (« Merci ! ») | registre | — |
| « soigne », « guérit », conseils médicaux affirmatifs | responsabilité | « à signaler au vétérinaire si… » |
| « IA », « généré », « assistant » | aucune fonction ne le justifie | — |
| « Passez à Premium ! », « Débloquez tout », « Offre limitée » | pression commerciale | « Suivez plusieurs animaux, chacun avec son carnet » |
| « Vous devez… », « Veuillez… » | injonction | l'action : « Connectez-vous pour… », « Choisissez une espèce pour continuer » |
| « Email » (fr) | anglicisme typographique | « E-mail », « adresse e-mail » |
| message brut de l'API à l'écran | langue et jargon non maîtrisés | message traduit selon le statut (ex. 401 → « E-mail ou mot de passe incorrect ») |
| « Partenaire Amazon » ou autre programme sans lien affilié affiché | inexact | la mention accompagne les liens eux-mêmes, au conditionnel ailleurs (§ 10.5) |

**Unités et dates** : espace insécable avant `%`, `°C`, `g`, `ml` ; virgule décimale en
français ; plages au tiret demi-cadratin (`formatRange`, `src/lib/units.ts`). Dates par
`Intl.DateTimeFormat` dans la locale : « 21 sept. 2026 », « 8 oct. 2026, 14:00 », jour de frise
« mer. 30 sept. » — jamais « 21/09/2026 ». Les dates calendaires de l'API (minuit UTC) se formatent
en `timeZone: 'UTC'`. Valeur absente : « — » ou la ligne est masquée, jamais « - ».

## 3. Jetons

Définis sur `:root` (clair), redéfinis sous `:root[data-theme='natural']` (naturel) et `:root[data-theme='dark']` ; exposés en
utilitaires par `@theme inline` : `bg-paper`, `text-ink-2`, `border-line`… Ce sont les **seules**
couleurs disponibles (§ 4).

### 3.1 Couleurs

| Jeton | Utilitaire | Naturel (ancien clair) | Sombre | Usage |
| --- | --- | --- | --- | --- |
| `--paper` | `bg-paper` | `#F6F3EC` | `#121714` | fond de page, en-tête, rail |
| `--surface` | `bg-surface` | `#FFFDF8` | `#1A211D` | cartes, champs |
| `--sunken` | `bg-sunken` | `#EFEBE2` | `#222A25` | creux, survol, gabarits, planches |
| `--ink` | `text-ink` | `#1D2B24` | `#ECE8DE` | texte principal, filets « à l'encre » |
| `--ink-2` | `text-ink-2` | `#5B655E` | `#A9B0A8` | texte secondaire, placeholders |
| `--ink-3` | `text-ink-3` | `#80877F` | `#7C857D` | **non textuel** : icônes, silhouettes, puces (≥ 3:1) |
| `--line` | `border-line` | `#E2DCCF` | `#2B3430` | filet fin |
| `--line-strong` | `border-line-strong` | `#CDC5B4` | `#3A4540` | filet appuyé, emplacement de photo à remplir |
| `--line-field` | `border-line-field` | `#8C8576` | `#6B776F` | bordure de champ, bouton secondaire (≥ 3:1) |
| `--accent` | `bg-accent` | `#2F5D46` mousse | `#8CC5A2` | bouton principal, pastilles |
| `--accent-strong` | `bg-accent-strong` | `#234836` | `#A9D6BA` | survol du principal |
| `--accent-soft` | `bg-accent-soft` | `#E3ECE4` | `#1F3328` | élément sélectionné |
| `--accent-text` | `text-accent-text` | `#2F5D46` | `#8CC5A2` | liens, accent en texte |
| `--on-accent` | `text-on-accent` | `#FFFDF8` | `#10201A` | texte sur `accent` |
| `--ok` / `--ok-soft` | `text-ok`, `bg-ok-soft` | `#2F6B4F` / `#E2EEE6` | `#8CC5A2` / `#1E3127` | fait, conforme |
| `--warn` / `--warn-soft` | `text-warn`, `bg-warn-soft` | `#8A5A00` / `#F6EBD2` | `#E3B85C` / `#33291A` | à faire, attention, « À COMPLÉTER » |
| `--danger` / `-soft` / `-strong` | `text-danger`… | `#A63A2A` / `#F7E4DF` / `#8A2F21` | `#F08C7A` / `#3A211C` / `#F5A597` | retard, destruction, erreur |
| `--on-danger` | `text-on-danger` | `#FFFDF8` | `#1A0F0C` | texte sur `danger` |
| `--info` / `--info-soft` | `text-info`, `bg-info-soft` | `#2D5B7A` / `#E1EBF2` | `#8DBBDD` / `#1C2A35` | rendez-vous, information |
| `--focus` | `outline-focus` | `#2F5D46` | `#8CC5A2` | anneau de focus |
| `--scrim` | `bg-scrim` | encre 55 % | noir 70 % | fond de modale |
| `--iucn-ex` … `--iucn-ne` | (via `IucnBadge`) | couleurs officielles de la Liste rouge | idem | statut UICN uniquement |

**Clair lumineux** : même palette d'encres et d'états que Naturel, mais papier et surfaces blancs `#FFFFFF`,
creux `#F4F6F5`, filets `#DFE6E1` / `#C5D0C8`, bordure de champ `#7D8B82`,
icônes décoratives `#758178` et texte sur accent/danger blanc. Les fonds des panneaux par milieu sont blancs ;
les couleurs restent sur les illustrations, les filets et les accents. Naturel et Sombre conservent leurs teintes d'origine.
Un choix Clair explicite fixe aussi `color-scheme: only light` pour éviter l'inversion automatique du navigateur.

**Teintes par milieu** — `data-place` (`src/lib/place.ts`, `placeOf(kind)`) pose `--tint`, `--tint-line`
(qui remplace `--line`) et une `--ink-2` plus soutenue ; s'écrit `bg-tint` :

| `data-place` | Pour | Naturel (ancien clair) | Sombre |
| --- | --- | --- | --- |
| `dog` | chien | `#F6DFD1` | `#33211B` |
| `cat` | chat, rongeur, furet | `#E8E2EE` | `#2F2220` |
| `desert` | lézard, serpent, araignée, scorpion | `#F7E6C8` | `#2F261C` |
| `water` | poisson, aquarium | `#D9EAE4` | `#15292B` |
| `garden` | lapin, cheval, tortue, amphibien, insecte ; défaut | `#E4EAD4` | `#20291F` |
| `aviary` | oiseau | `#DCEAEF` | `#1B2733` |

Pour Clair : chien `#FDF7F4`, chat `#F9F7FB`, désert `#FDF9F1`, eau `#F4FAF8`, jardin `#F7FAF1`,
oiseau `#F5FAFC`.

La teinte dit **de qui** l'on parle, jamais un état. `bg-lamp` / `text-on-lamp` (jaune) : un soin **en
retard**, rien d'autre. Sur les douze fonds, `ink-2`, `accent-text`, `ok`, `warn`, `danger` et `info`
restent ≥ 4,6 en clair et ≥ 6,2 en sombre.

**Contrastes vérifiés** (script `palette.cjs` du lot 1, 250 paires, 0 échec ; axe en clair et en
sombre, § 9) — extraits :

| Paire | Clair | Sombre |
| --- | --- | --- |
| ink / paper · surface | 13,3 · 14,5 | 14,8 · 13,4 |
| ink-2 / paper · surface | 5,5 · 6,0 | 8,2 · 7,3 |
| accent-text / paper · surface · sunken | 6,8 · 7,4 · 6,4 | 9,2 · ≥ 8 · ≥ 7 |
| on-accent / accent · accent-strong | 7,4 · 10,1 | ≥ 8 |
| ok · warn · danger · info / leur `-soft` | 5,3 · 5,0 · 5,3 · 6,0 | 7,0 · 7,7 · 6,2 · 7,2 |
| ink-2 / ok · warn · danger · info · accent-soft, sunken | ≥ 4,9 | ≥ 6,0 |
| line-field / paper · surface (non-texte, min 3) | 3,3 · 3,6 | 3,9 · 3,5 |
| ink-3 / paper (non-texte, min 3) | 3,3 | 4,8 |
| UICN : CR blanc · EN noir · VU noir · LC noir · EW blanc | 5,1 · 8,3 · 16,6 · 9,7 · 12,4 | identiques |

Toute nouvelle paire texte/fond passe dans le script avant d'être utilisée.

### 3.2 Typographie

| Rôle | Police | Réglages |
| --- | --- | --- |
| Titres `h1-h3`, noms d'espèces, marque | **Fraunces** (variable) | `opsz` automatique, `SOFT 50`, `WONK 0`, 500-600 ; italique pour les noms latins |
| Interface, texte courant | **IBM Plex Sans** (variable) | 400 texte, 500 libellés et boutons, 600 emphase |
| Mesures, dates, doses, poids, identifiants | **IBM Plex Sans**, chiffres tabulaires | `.font-mono`, `time` et `code` posent `tabular-nums` ; plus de police à chasse fixe |

Chargées par `next/font/google` (auto-hébergées au build, compatibles avec l'export mobile et la
CSP `font-src 'self'`) : `font-display` (alias `font-serif`), `font-sans`, `font-mono`.

**Échelle 1,25, base 16 px** :

| Utilitaire | Taille | Usage |
| --- | --- | --- |
| `text-meta` | 12,8 | métadonnées, légendes, crédits, numéros |
| `text-ui` | 14 | interface dense, libellés de champ |
| `text-body` | 16 | texte courant (minimum pour un paragraphe) |
| `text-h4` | 20 | titre de carte |
| `text-h3` | 25 | titre de section secondaire, modale, section légale |
| `text-h2` | 26 → 36 (fluide) | titre de section |
| `text-h1` | 34 → 50 (fluide) | titre de page |
| `text-display` | 44 → 76 (fluide) | landing uniquement |

Noms latins : `<i lang="la">Boa constrictor</i>` (ou `.latin`) — Fraunces italique ; l'autorité
(« Linnaeus, 1758 ») reste en romain. Texte en langue étrangère (titres PubMed…) : `lang` posé.

### 3.3 Grille, espacements, rayons, élévation, mouvement

- **Conteneur** `.cv-container` : 1200 px max, gouttière 24 px (16 px sous 768 px), encoches
  comprises. **Grille** 12 colonnes (`md:col-span-7/5`, `lg:col-span-8/4` contenu/latéral).
- **Espacements** base 4 : 4 / 8 / 12 / 16 / 24 / 32 / 48 / 72 → Tailwind `1 / 2 / 3 / 4 / 6 / 8 /
  12 / 18`.
- **Rayons** : `rounded-control` 8 px (boutons, champs, badges, vignettes) et `rounded-card` 16 px
  (cartes, modales, en-têtes teintés) ; `rounded-full` réservé aux pastilles, aux avatars et aux cases
  de soin. `.cv-bleed` : l'en-tête d'un animal touche les bords de l'écran sous 640 px, sans arrondi.
- **Séparation par teintes et filets**, pas par ombres. `shadow-overlay` est réservé aux calques flottants
  (modale, menu) ; un filet gauche coloré s'écrit `shadow-[inset_3px_0_0_var(--warn)]`.
- **Mouvement** : 150 ms (`--dur-fast`, défaut des `transition-*`), 200 ms max, courbe `--ease` ;
  tout est coupé sous `prefers-reduced-motion`. Pas de déplacement au survol : les liens et
  lignes changent de couleur (`hover:text-accent-text`), les boutons de fond.
- **Focus** : anneau 2 px `--focus`, décalage 2 px, au clavier seulement (`:focus-visible`).
- **Zones tactiles** ≥ 44 px (`min-h-11`) ; `size="sm"` (36 px) remonte à 44 px au doigt. Lien court au
  milieu d'une mise en page serrée (fil d'Ariane, pseudo) : classe `cv-hit`, qui étend la zone à toucher sans
  rien déplacer. Vérifié par `e2e/smoke/shell.spec.ts`.

## 4. Architecture CSS (`src/app/globals.css`)

Couches, dans l'ordre : `theme, base, components, utilities, fields`.

1. **Jetons** (`:root`, puis `:root[data-theme='natural']` et `:root[data-theme='dark']`). Le choix mémorisé prime sur la préférence système (§ 10.8).
2. **Couleurs : jetons seulement** — `@theme { --color-*: initial; }` retire toute la palette
   Tailwind (`gray-*`, `emerald-*`, `white`…) : une classe de couleur brute ne produit plus rien.
   Restent les mots-clés `transparent`, `current`, `inherit`.
3. **Pont Tailwind 4** — `@theme inline` expose les jetons (`bg-paper`…), les polices, l'échelle
   typographique, les deux rayons, les durées et `shadow-overlay`.
4. **`base`** : typographie, liens soulignés dans un `<p>`, focus, champs de formulaire (44 px,
   bordure `--line-field`, flèche de `select` redessinée, `accent-color`), barres de défilement.
5. **`components`** : `.cv-container`, lien d'évitement, en-tête et menu marketing
   (`.site-header`, `.cv-language-select`), coquille de l'app (`.app-shell`), photos (`.cv-photo`,
   grain, bichromie, cartouche de crédit), sections différées de la landing (`.cv-deferred`),
   pied de page, texture papier (`.cv-texture`).
6. **`fields`** (après les utilitaires) : focus des champs en `--accent`, erreur (`aria-invalid`)
   en `--danger`, plancher de bordure ≥ 3:1.

Il n'y a plus ni pont « mode sombre », ni palette remappée, ni alias `--captivia-*`, ni
`tailwind.config.ts` (ignoré par Tailwind 4) : supprimés à la passe de finition (§ 10.5).

## 5. Composants

Import : `import { Button, Card, … } from '@/components/ui';`

### 5.1 Button — `ui/Button.tsx`

```tsx
<Button>Enregistrer</Button>                                  // primary (une seule par zone)
<Button variant="secondary">Annuler</Button>
<Button variant="quiet" size="sm">Modifier</Button>           // action de faible poids
<Button variant="danger" loading={deleting}>Supprimer</Button> // aria-busy + désactivé
<Link href="/register" className={buttonClasses({ variant: 'secondary' })}>Créer un compte</Link>
```
Tailles `sm` 36 px (44 au doigt), `md` 44, `lg` 48. `type="button"` par défaut. `iconStart` /
`iconEnd` décoratifs.

### 5.2 Field — `ui/Field.tsx`

```tsx
<Field label="Poids" hint="En grammes, pesée à jeun" error={errors.weight} required>
  <input type="number" inputMode="decimal" className="font-mono" />
</Field>
```
Relie `label`/`id`, pose `aria-describedby`, `aria-invalid`, `required`. Jamais de placeholder à
la place du libellé.

### 5.3 Card — `ui/Card.tsx`

`<Card as="section" title="Traitements" titleId="traitements" actions={…}>` — surface + filet +
rayon 16, **aucune ombre**. `place` : la carte prend la teinte d'un milieu, sans filet. `tone` : `surface` | `sunken` | `outline` ; `padding` : `none` | `sm` |
`md` | `lg` ; `interactive` pour une carte-lien. Jamais de carte dans une carte.

### 5.4 Badge, IucnBadge, IucnScale — `ui/Badge.tsx`

`<Badge tone="warn" dot>À faire</Badge>` (neutral | accent | ok | warn | danger | info) ;
`<IucnBadge category="VU" label={…} />` ; `<IucnScale category="EN" labels={…} />`. Échelle
officielle EX → LC (+ DD, NE), couleurs de la Liste rouge, libellés traduits par l'appelant.

### 5.5 EmptyState — `ui/EmptyState.tsx`

Un constat, **un bénéfice**, **une action**. `size="page"` : carte teintée ouverte par le décor de
`place` (à droite dès 1024 px) ; `inline` : fond creusé, `illustration` pour une silhouette.
`headingLevel={1}` pour une page introuvable.

### 5.5 bis PlaceScene — `ui/PlaceScene.tsx`

`<PlaceScene place="desert" photo={animal.photo} alt=… />` : la photo de l'animal, sinon le décor de son
milieu, de jour ou de nuit selon le thème (les deux images existent, une seule se télécharge). Le décor
est toujours décoratif (`alt=""`). `thumb` pour une vignette.

### 5.6 Skeleton — `ui/Skeleton.tsx`

`<SkeletonGroup label="Chargement du carnet…">` + `<Skeleton>` / `<SkeletonText>` à la forme du
contenu (`role="status"`, `aria-busy`). Préféré au `Spinner`.

### 5.7 SectionHeader

```tsx
<SectionHeader title="Boa constricteur" latin="Boa constrictor" authority="Linnaeus, 1758"
  marginNote="GBIF 2435099" marginLabel="Identifiant GBIF"
  description="Grand serpent constricteur d'Amérique centrale et du Sud."
  actions={<Button>Ajouter un animal de cette espèce</Button>} />
```
Titre Fraunces, binôme latin italique, repère (date, identifiant) au-dessus du titre ; aucun filet.
En-tête de **toute** page (app, légales, transparence, page publique), jamais dans une carte. Quand la
page parle d'un animal, d'une espèce ou d'un milieu, il se place dans un en-tête teinté : photo ou décor
d'abord sur téléphone, à droite dès 1024 px (fiche d'animal, fiche d'espèce, guide, communauté).

### 5.8 CareTimeline — signature « frise à l'encre »

`<ol>` chronologique, trait vertical continu, pastille dont **la forme** porte le statut (pleine
cochée = fait, anneau + point = à faire, losange = en retard, anneau = prévu, anneau barré =
sauté) et libellé écrit ; date en chiffres tabulaires (« mer. 30 sept. », colonne 7,25 rem en bureau, jamais
coupée), jour répété seulement au changement de jour. `background="paper"` hors carte. C'est la
mise en page de **ce qui est écrit** : repères de la fiche animal, aperçus de la landing. Un soin à
faire est une ligne à cocher (`CareRow`, § 5.13), jamais une pastille de frise.

### 5.9 AnimalSilhouette — `ui/AnimalSilhouette.tsx`

`<AnimalSilhouette kind={silhouetteKindOf(species.class)} size={64} className="text-ink-3" />` —
`reptile | bird | mammal | amphibian | fish | invertebrate | other`, au trait 1,5 px. Remplace
toutes les vignettes « dégradé + initiale » et les icônes dans des carrés pastel. Le groupe calculé par
l'API (`species.group`) prime : `silhouetteKindOf(species.group, species.class, category)` donne un
chat, un chien, un cheval, une tortue ou une araignée, jamais un lapin pour un chat ; `other` si le
groupe est inconnu.

### 5.10 Figure et CommonsPhoto — photos

```tsx
<Figure src=… alt="Boa constricteur enroulé" ratio="4/3" treatment="grain" fallbackKind="reptile"
  credit={{ author, license, sourceUrl, licenseUrl }} />
<CommonsPhoto photo="catStraw" ratio="3/2" />   // photothèque : AVIF/WebP, alt traduit, crédit
```
`Figure` : ratio fixe (pas de CLS), `loading="lazy"` (sauf `priority`), coins 8 px, traitement
`none | grain | duotone`, légende + crédit **obligatoire** (le typage refuse une photo sans
`credit`, sauf `userPhoto` : photo de l'animal prise par son propriétaire), repli en silhouette sur la
teinte de son milieu.
`creditPlacement` : `caption` (défaut) | `overlay` | `external`. Photos de `public/images/` :
`photoSources(clé)` (`src/content/photos.ts`) ou directement `CommonsPhoto` (`src/components`),
dont les textes alternatifs (`landing.photos.*`) sont transmis au navigateur dans `(app)` et `(auth)` (§ 6.1).

### 5.11 Composants du quotidien — `ui/AnimalCard`, `Pills`, `Alert`, `Tip`, `Offer`, `MediaCard`

| Composant | Rôle | Règles |
| --- | --- | --- |
| `AnimalCard` | Carte teintée d'un animal : photo ou décor de son milieu, nom Fraunces, latin italique, pastilles, 2-3 faits datés | Toute la carte est un lien |
| `TaskPill` | « 3 soins aujourd'hui » | Le nombre en chiffres tabulaires est le message ; `warn` / `ok` / `danger` |
| `Alert` | `info` / `warning` / `urgent` | Filet gauche + aplat léger, pictogramme rond / triangle / losange ; `urgent` → `role="alert"` ; une action au plus |
| `Tip` | « Bon à savoir » tiré de la fiche espèce | Note de marge, source en chiffres tabulaires, jamais d'aplat coloré |
| `Steps` | Ajout du premier animal (espèce, nom et naissance, premiers soins) | `<ol>`, `aria-current="step"`, « Étape 2 sur 3 » en chiffres tabulaires |
| `LockedSlot` | À la place de « Ajouter un animal » à la limite | Fond creusé + cadenas au trait ; la valeur avant le prix ; jamais de flou ni de modale imposée |
| `PremiumBadge` | Mention Premium | Mono, filet, losange ; ni couronne, ni doré, ni dégradé |
| `GuestBanner` | « Sauvegardez vos données » (invité) | En tête du contenu, masquable, aplat creusé |
| `MediaCard` | Base des cartes à média ; `place` pour une carte teintée | Données de santé jamais affichées dans une publication |

### 5.12 Modal, Toast, erreurs

`Modal` (Radix, focus piégé, `alertdialog` pour les suppressions) : surface, filet, rayon 16, fond
`--scrim` sans flou, titre Fraunces `text-h3`. Erreurs de rendu (`[locale]/error.tsx` dans
`MarketingFrame`, `ErrorBoundary`) : fond creusé avec filet brique, constat + « Réessayer », jamais
le message technique (seul le `digest` est montré). `global-error.tsx` reprend la palette en
valeurs fixes (il remplace tout le document).

`components/UndoToast.tsx` : une suppression courante (relevé, dépense) est immédiate et se rattrape
pendant 8 s ; le décompte s'arrête au survol et au focus. `alertdialog` reste réservé à ce qui ne se
rattrape pas.

### 5.13 Graphiques — `components/charts/`

`TimeChart` (courbe ou tiges dans le temps, plage conseillée) et `BarChart` (douze mois), en SVG sans
bibliothèque. Une seule série par graphique, en `--accent` ; textes en `--ink` / `--ink-2`, grille en
`--line`, une seule échelle verticale.

- **Lecture** : au repos, le bandeau de 44 px résume la période ; au survol, au doigt ou au clavier
  (flèches, Début, Fin, Échap), il montre la valeur et la date. La zone de lecture est un seul arrêt
  de tabulation (`role="slider"`, `aria-valuetext` en toutes lettres) et laisse défiler la page.
- **Hors plage** : un losange `--warn` au lieu d'un rond, et le mot dans le bandeau et le tableau :
  jamais la couleur seule.
- **Tableau équivalent** sous chaque graphique (`<details>`). Moins de deux points : pas de courbe,
  une phrase.

### 5.14 Soins — `src/components/care/`

- **`CareRow`** : la ligne entière est l'étiquette d'une case à cocher de 28 px (hauteur 56 px au
  moins), heure en chiffres tabulaires, titre, puis animal et détail. « En retard », « Passé », « Rappel à 18:10 »
  sont écrits. Les autres choix (reporter le rappel, passer cette fois, modifier) sont derrière un
  bouton « Autres choix ». Un soin d'un jour à venir n'a pas de case (`checkable={false}`) ; un
  rendez-vous s'annule ou change de date, il ne se reporte pas.
- **`CareFeedback`** : confirmation en bas d'écran avec « Annuler », toujours présente dans la page
  (`aria-live`), au-dessus de la barre d'onglets.
- **`DaySpan`** : un jour, ou plusieurs jours identiques sur une ligne (« vendredi 25 au samedi 26 :
  1 soin habituel chaque jour ») à déplier. Visites et vaccins restent écrits en clair.
- **`CareFormDialog`** : une seule fenêtre pour ajouter ou modifier un soin, de quatre sortes.

## 6. Mises en page de référence

### 6.1 Trois cadres, un par groupe de routes

Le layout `src/app/[locale]/layout.tsx` ne pose aucun cadre : polices, fournisseurs (`AuthProvider`,
next-intl), `ErrorBoundary` et `NativeMount` (app installée) seulement. Chaque groupe de routes
apporte le sien (les groupes ne changent pas les URL) :

| Groupe | Cadre | Pages |
| --- | --- | --- |
| `(marketing)` | `MarketingFrame` (`components/frames`) | landing, pages légales, transparence, suppression de compte, **page publique d'un animal** |
| `(auth)` | `AccountFrame` (`components/frames`) | connexion, inscription, mot de passe oublié / nouveau, vérification d'e-mail, `/sauvegarder` |
| `(app)` | `AppShell` | aujourd'hui, animaux et carnet, agenda, espèces (fiches, atelier, guides, quiz), communauté, compte, hors ligne, magasin |
| (hors groupe) | `MarketingFrame` apporté par le fichier | `error.tsx` (les pages de l'app ont le leur, `(app)/error.tsx`, dans `AppShell`), `not-found.tsx` (`notFound()` appelé par une page), `src/app/global-not-found.tsx` (toute adresse inconnue, rendue côté serveur) |

**Textes envoyés au navigateur** : le layout racine n'envoie que ceux du cadre ; chaque groupe ajoute les
siens (`RouteMessages`, listes dans `src/lib/route-messages.ts`). Un composant client qui lit un nouvel espace
de noms hors de `(app)` l'ajoute à la liste de son groupe : `route-messages.test.tsx` suit les imports
et nomme le texte manquant. Le cadre de `(app)` est `components/frames/AppFrame.tsx`.

`error.tsx` et `not-found.tsx` de `[locale]` remplacent le layout du groupe où l'erreur survient et
sont rendus directement dans le layout `[locale]` : ils importent donc eux-mêmes `MarketingFrame`
(en-tête, `<main>`, pied : l'internaute garde les chemins de retour). Chaque cadre porte son
`<main id="main-content">`, le lien d'évitement et le bandeau de vérification d'e-mail
(`EmailVerificationBanner`, masqué sur `/verifier-email`) ; il n'y a plus de composant qui devine le
cadre d'après le segment.

- **Marketing** (`MarketingHeader` = `AppHeader`, `MarketingFooter` = `SiteFooter`) : en-tête papier
  plein, filet, page active soulignée ; navigation complète dès 1360 px (invité) et 1440 px
  (connecté), menu en feuille modale toujours accessible et loupe près du thème. Un invité y voit un pictogramme de profil au trait,
  jamais d'initiales factices. Pied : marque, liens légaux en colonnes, copyright,
  **aucune mention d'affiliation** (aucun lien affilié affiché). `SiteFooter` n'est ni `async` ni
  `'use client'` (`useTranslations`) pour servir aussi `error.tsx`, composant client.
- **Compte** (`AccountFrame`) : cadre **sobre**. En-tête : marque, « Retour à l'accueil » (dès
  640 px ; en dessous la marque suffit) et sélecteur de langue ; ni navigation du site ni boutons
  « Connexion / S'inscrire », qui doubleraient le formulaire. Pied : trois liens légaux (mentions,
  confidentialité, conditions) et le copyright, sur une ligne. Le formulaire et sa planche
  (`AuthFrame`, § 6.6) occupent la page.
- **App** (`AppShell`, groupe `(app)`) : sept destinations dans le rail : **Aujourd'hui, Agenda, Espèces,
  Vétérinaires, Magasin, Communauté, Compte**. < 1024 px : barre haute de 56 px sur une ligne,
  thème, menu et loupe ; Compte dans le menu (et le rail sur ordinateur). Les cinq **onglets en bas** gardent une
  place fixe : Aujourd'hui, Agenda, Espèces, Magasin, Communauté (64 px + `safe-area-inset-bottom`).
  Communauté reste annoncée « Bientôt » sans lien lorsque l'API confirme que le volet est fermé ;
  sans session, si sa disponibilité est inconnue, la page d'introduction l'explique. Aucune
  ouverture anticipée du service. Le libellé de création de compte est dans le menu et l'écran invité
  sur téléphone compact, visible aussi dans la barre haute dès 600 px ; les quatre commandes gardent
  44 px. Sous 480 px de haut, la barre haute défile avec la page. ≥ 1024 px : **rail** 240 px,
  collant ; sa liste défile si elle ne tient pas, son pied (profil, déconnexion, thème, menu, recherche)
  reste visible. **« Espèces » a un sommaire** (`LearnNav`) : Fiches, Atelier, Guides, Quiz, sur une ligne
  qui défile latéralement. `AppShell` rend `<main id="main-content">` et le lien d'évitement ;
  le layout `(app)` place le bandeau de vérification d'e-mail en tête du contenu.
- **Bandeaux** : une ligne de texte et ses actions, 44 px au doigt ; sur téléphone, les actions passent
  sous le texte. Un seul à la fois quand c'est possible : l'invitation à installer attend que l'adresse
  soit vérifiée et se place en fin de page. La **mention hors ligne** (`ConnectionBoundary`,
  [`OFFLINE.md`](OFFLINE.md)) est un filet creusé, sans couleur d'alerte : l'app fonctionne.
- **Éléments collants** : `html` et `body` portent `overflow-x: clip`, jamais `hidden`, qui en ferait des
  zones de défilement et décollerait le rail et les barres.

### 6.2 Tableau de bord « Aujourd'hui » (`/mes-animaux`)

`SectionHeader` « Aujourd'hui » (date en marge) → **les soins du jour**, visibles sans défiler sur un
téléphone → « Sauvegardez vos données » (invité, dès le premier animal) → bandeau « Vos rappels ne
vous parviennent pas encore » si rien n'est joignable → « Oubliés ? » (fait ou passé, tout passer) →
« À surveiller » (`lib/day.ts` : vaccin, pesée ; le geste est à côté) → sept jours à venir. À droite
sur grand écran, à la suite sur téléphone : note du jour, animaux, `Tip` « Bon à savoir » (un conseil
sourcé par jour, tiré de la fiche d'une de leurs espèces).

- Le premier soin à faire est mis en avant (`CareRow lead`) sur l'image et la teinte de son animal ; les
  autres suivent, groupés par animal (`DayCard`, `careGroups`). Coché, le suivant prend sa place et le focus.
- Une rubrique sans contenu n'est pas affichée. Une journée terminée le dit et donne le prochain soin.
- Pas de série de jours, de score ni de reproche : un soin non noté est une question, pas une faute.
- Avec plusieurs animaux, chaque ligne nomme le sien.
- Premier lancement (aucun animal) : `Steps` dans une carte, et à droite une **photo Commons**
  créditée + trois raisons. Les espèces courantes se choisissent en photo. La troisième étape coche les soins conseillés pour l'espèce.

### 6.3 Fiche animal et carnet

La fiche se lit dans l'ordre où l'on en a besoin, d'abord sur téléphone : en-tête teinté
(photo ou décor, nom, binôme latin lié à la fiche espèce), **allergies** en alerte, ce qui réclame un
geste (rappel, pesée ancienne), synthèse (âge, pesée, rendez-vous, traitement, rappel), frise,
**sommaire** ancré avec le nombre d'entrées, puis les rubriques en `Card`. Un soin passé porte la
mention « Noté », pas « Fait » : le carnet consigne, il ne valide pas.

- **Données** : `useAnimalSheet` demande toutes les rubriques en parallèle ; chacune a son squelette,
  son erreur et son « Réessayer » (`RecordSection`). Une rubrique en panne ne passe jamais pour vide.
- **Rubriques** : cinq entrées, la suite à la demande ; note longue repliée ; un seul menu par entrée
  (`RecordMenu` : modifier, action directe, supprimer). Suppression toujours confirmée, échec dit dans
  la fenêtre. Formulaires en `FormDialog` : champs vérifiés à l'envoi, message sous le champ, premier
  champ en erreur atteint au clavier.
- **Actions** : « Ajouter » (menu de toutes les saisies), « Carnet », « ⋯ » (modifier, photo, archiver,
  supprimer) ; dans l'en-tête en bureau, en barre collante d'une rangée sous 1024 px.
- **Archivé** : lecture seule, bandeau selon la raison (« En mémoire de Moka » pour un décès, photo en
  gris), ni rappel, ni conseil, ni QR, rubriques vides retirées. Dans la liste, un groupe « Carnets
  archivés » sans vignette. La date affichée est celle de l'archivage, et le dit.
- **Liste** : une carte illustrée par animal jusqu'à six, une ligne par animal au-delà.
- **Reproduction** : événements selon la classe (`lib/breeding.ts`), ponte en tête hors mammifères.
- **Poids** : unité de l'animal (`lib/weight.ts`). `WeightChart` : axe des dates à l'échelle réelle,
  graduations rondes, valeur écrite sur la dernière pesée, lecture au doigt, à la souris et aux
  flèches ; la liste des pesées tient lieu de tableau.

Le **carnet imprimable** (`carnet/`) ne lit aucun jeton : palette papier / encre en valeurs fixes,
reste clair en sombre, masque la coquille à l'impression. Allergies avant l'identité. Une colonne
vide de bout en bout n'est pas imprimée. Sous 640 px, à l'écran seulement, chaque ligne de tableau
devient un bloc intitulé / valeur (rôles ARIA explicites) ; le papier garde le tableau.

**Paramètres de vie** (`releves/`, aquariums et terrariums) : saisie sur toute la largeur (deux champs
par ligne au téléphone ; sous chacun, la dernière valeur à reprendre d'un appui ou la plage ; comparaison
pendant la frappe ; touche « Suivant » du clavier), puis courbes sur deux ou trois colonnes, puis relevés.
Après l'envoi, le message nomme les mesures hors de leur plage. Statuts : dans la plage, toléré, au-dessus,
au-dessous, toujours avec un mot et une icône.
Une mesure n'est appréciée que si une plage publiée existe pour l'espèce ou pour tout aquarium ; la
source est liée sur la même ligne. La fiche porte `HabitatReadingsCard` et `AnimalExpensesLink`, deux
cartes autonomes.

### 6.4 Espèces : recherche et fiche

`/especes` : à l'arrivée, les animaux les plus courants (`src/content/common-species.ts`, douze puis
trente, vrais liens présents dans le HTML, sans appel à l'API), puis les groupes en photos. Dès qu'un
texte (≥ 2 caractères, 350 ms) ou un groupe est choisi, les résultats remontent juste sous le champ,
précédés d'**une seule** rangée de groupes (`GroupFilter`) ; le focus va à leur titre. Texte et groupe
dans l'URL. Aucun résultat sans rapport : des « noms proches » sont présentés comme tels, et GBIF
n'est interrogé qu'à la demande, dans son propre bloc (`GbifResults`).

**Nom d'une espèce** : toujours `speciesDisplayName()` + `<SpeciesName>` (`lib/species.ts`,
`components/species/SpeciesName.tsx`) : le nom dans la langue de l'écran s'il existe, sinon le nom
français annoncé `lang="fr"` avec le nom latin. Jamais un nom traduit à la main.

Fiche `species/[id]` : en-tête teinté, le même que celui d'un animal (photo créditée, n° GBIF au-dessus du nom, binôme, autorité, repères), sections
ancrées en cartes (alimentation, habitat, comportement, santé, reproduction, matériel, législation,
sources), sommaire collant en bureau, une seule action principale (« Ajouter un animal de cette
espèce »), jamais coupée. Sur le web, le texte de la fiche est dans le HTML (`layout.tsx` →
`InitialSheet`) ; l'app mobile la charge elle-même. Une section sans source n'existe pas : la fiche
dit qu'elle est encore courte. Mentions courtes (`ContentNotes`) : texte resté en français, repères
repris de l'espèce pour une race. `lastReviewedAt` (`ReviewedNote`) : rien si `null`.
Santé : articles **PubMed** repliés sous « Pour les professionnels », titres en `lang="en"`.
Législation : aucun statut tant qu'il n'a pas été relu ; liens officiels par pays
(`src/content/legal-sources.ts`), alerte pour les espèces de la liste de l'Union. Matériel : liste
sans lien marchand, absente si elle ne dit que « enclos ».

**Choisir une espèce dans un formulaire** : `SpeciesPicker` (combobox : flèches, Entrée, Échap ;
animaux courants avant la saisie ; crédits des photos sous la liste).

### 6.5 Outils et compte

- **Agenda** : segment Liste / Mois (`aria-pressed`) en tête, filtre par animal toujours visible,
  « Période et type » repliés, le tout gardé dans l'adresse. Le mois est une grille ARIA à un seul
  arrêt de tabulation : flèches, Origine et Fin, Page précédente et suivante ; le jour choisi se lit
  dessous (à côté sur grand écran). Abonnement calendrier en trois étapes numérotées.
- **Paramètres** : table des matières + carte du profil ; chaque sous-page
  s'ouvre sur `SettingsHeader` (retour + `SectionHeader`). Compte en `Card`s ; la suppression s'ouvre
  par un bouton secondaire, le bouton brique plein n'existe que dans l'`alertdialog`. Rappels : une
  seule page, qui commence par « Où arrivent vos rappels » et un essai ; chaque réglage s'enregistre
  seul, un refus rétablit l'ancienne valeur.
- **Abonnement** : deux `PlanCard`s, comparatif en vrai `<table>`, trois questions ; aucun prix.
- **Dépenses** (`/depenses`) : saisie à gauche, filtres sur une ligne, puis une carte par devise (deux
  totaux, douze mois en barres, répartition en barres horizontales d'une seule teinte) et la liste par
  mois. Aucune somme entre devises. Une ligne ouvre la dépense ; la suppression y est rangée.
- **Grade** : sceau au trait (`GradeSeal`), barre fine `accent`, cinq segments, barème des points ;
  une seule page.
- **Magasin** : pays, rayon et article à chercher, puis une carte par magasin (nom, rayons, un bouton). L'ordre
  est fixe et ne dépend pas des commissions. « Lien affilié » en badge et l'avertissement sous la liste, seulement
  pour les programmes actifs.
- **Liens d'achat** (`components/shop/BuyLinks`) : dans les listes de matériel (fiche, onglet d'un animal, guide,
  atelier), un lien `meta` par article, panier au trait et nom du magasin ; une note dit où il mène et ce qu'il
  rapporte. La section Alimentation finit par « Où acheter », un seul aliment. Pas de lien quand aucune recherche ne convient, ni sur un animal sauvage ; absents à l'impression.

### 6.6 Écrans de compte (`(auth)`, `AuthFrame`)

Cadre `AccountFrame` (§ 6.1), puis, dans la page, `AuthFrame`. Connexion, inscription, mot de passe oublié / nouveau, vérification d'e-mail, `/sauvegarder` :
formulaire sur le papier à gauche (`Field`, `Button`, `Alert`) ; sur téléphone, le décor du milieu en
bandeau, assez bas pour laisser le premier champ à l'écran ; dès 1024 px, une **planche**
(`AuthPanel` : teinte du milieu) ouverte par une **photo Commons créditée** — chat
(connexion), perruches (inscription), lapin (mot de passe), calopsittes (vérification), gecko
(`/sauvegarder`, avec ce que l'invité conserve) — puis trois raisons.
« Essayer sans compte » reste en vue sous la connexion et l'inscription, après un séparateur
« ou ».

### 6.7 Landing (`(marketing)/page.tsx`, `src/components/landing/`)

Accroche + la journée de Moka (`DayScene` : matin, midi, soir en boutons radio) → trois foyers sur leur
décor (gecko, aquarium, vieux chien) →
pourquoi pas un carnet papier → atelier d'habitat (`HabitatShowcase`) → trois
aperçus (carnet, agenda, fiche) → « Et aussi », une ligne par fonction → espèces en photos →
offre (Sans compte / Gratuit / Premium) → confiance → recherche de fiches → FAQ → dernier
appel. Aperçus composés avec les vrais composants et les données d'exemple de `landing/sample.ts` dans
`PreviewFrame` (illustration `aria-hidden`, légende et crédits). Sections sous la ligne de
flottaison montées à l'approche (`DeferredMount`) et en `content-visibility: auto`. Textes :
`docs/MESSAGING.md`.

- **Contenu et présentation séparés** : `landing/content.ts` compose les textes, chiffres, liens et l'ordre
  de chaque section ; `LandingSections.tsx` ne fait que les mettre en page. Une nouvelle direction
  artistique ne touche que le second.
- **Fonctions annoncées** : un interrupteur par fonction (`src/lib/shipped-features.ts`).
- **Jours relatifs** (`CareTimeline` `dayLabel`, `Intl.RelativeTimeFormat`) : la page est produite au
  build, une date écrite y vieillirait.
- **Atelier** : vues prises une fois dans la vraie scène, sur fond transparent
  (`node scripts/capture-habitat.mjs <adresse du site>`), jamais Three.js ici. À refaire quand la scène
  ou la taille proposée change : un test compare les dimensions aux données. Les chiffres affichés sont
  lus dans `content/habitat/species.json`.
- **Offre** : `src/lib/offer.ts`, commun à la page Abonnement.
- **Liens** : `IntentLink` précharge à l'approche (souris, doigt, clavier), jamais à l'affichage ; pied de
  page et marque : `prefetch={false}`.

### 6.8 Pages légales, transparence, page publique, 404

- **Légales** (`content/legal`) et **transparence**, **suppression de compte** : `SectionHeader`
  (date de mise à jour en description), avertissements en `Alert`, sections numérotées en chiffres tabulaires
  (`01 Éditeur du service`), sommaire en colonne collante dès 1024 px, texte limité à
  `max-w-prose`. Marqueurs « [À COMPLÉTER : …] » surlignés `bg-warn-soft` + filet ocre.
- **Page publique d'un animal** (`(marketing)/animal-public`, jamais indexée) : `Figure` (photo du
  propriétaire ou silhouette), binôme latin, faits en filets, vaccins datés en chiffres tabulaires, lien discret vers
  l'essai sans compte. Cadre marketing : la personne qui reçoit un lien découvre le site.
  Pendant un **avis de recherche**, l'ordre change : photo, « perdu depuis… », signes, message, contact.
  Sur téléphone, le bouton de contact reste sous le pouce tant qu'il est plus bas que l'écran. Lien
  inactif : page utile (que faire d'un animal trouvé), sans dire si l'animal existe. Le contact s'affiche
  avant la photo, chargée ensuite : sur un mauvais réseau, on doit pouvoir appeler tout de suite.
  `public/quick-contact.js` affiche le bouton avant même les polices ; le HTML, lui, ne contient rien de l'animal.
- **Carte « Avis de recherche »** de la fiche : `#avis` y mène, `#signaler` ouvre le formulaire
  (`requestLostNotice()`, `components/animal-share/useNoticeAnchor.ts`, pour un menu ou un raccourci).
- **Affiche et étiquette à imprimer** (`mes-animaux/[id]/affiche`) : une page A4, cotes en `--u`
  (1 mm imprimé, 1/210 de la largeur à l'écran), encre sur papier blanc sans aplat. Étiquettes de 30 et
  35 mm : en 25 mm, le QR code ne se lit plus dès que la photo est un peu floue. La photo prend la
  place que le texte laisse ; la densité du texte (`data-density`) évite la deuxième page.
- **404** : un perchoir vide (décor de la volière), un bouton et trois pages
  ouvertes à tous, dans `MarketingFrame`. Lisible sans JavaScript, dans la langue de l'adresse.
- **Accessibilité** (`/accessibilite`) : niveau visé, méthode, limites connues. On n'y écrit pas
  « conforme » : aucun audit externe n'a été fait. La date de relecture change avec le contenu.
- **Images de partage** (`src/lib/share-image.tsx`, 1200×630, JPEG) : papier, texte en Fraunces à
  gauche, photo créditée à droite. Une par langue (`/fr/og.jpg`), une par espèce photographiée
  (`/og/especes/<espèce>.jpg`), toutes composées au build.

### 6.9 Communauté (`(app)/communaute`, `src/components/community/`)

- **Ouverture** : drapeau de build `NEXT_PUBLIC_COMMUNITY_ENABLED` + sonde `GET /community/rules`
  (404 = fermée). Fermée : « Bientôt » dans la coquille et page d'annonce, jamais de lien mort.
  Annonce et invitation à créer un compte partagent `Introduction` : trois raisons de venir, les
  règles, une photo.
- **Navigation** (`CommunityNav`, sous le `SectionHeader`) : Fil, Messages, Activité, Profil et, pour l'équipe,
  Modération ; `aria-current`, pastille chiffrée (`CountPill`) dont le sens est lu par les lecteurs
  d'écran. Un invité ne lit que le fil : pas de navigation. Une page de détail a un lien de retour.
- **Fil** : `SectionHeader` + un seul bouton plein « Publier » ; filtres type (contrôle segmenté
  `aria-pressed`), recherche et espèce (`Field`), reflétés dans l'URL ; sur téléphone, recherche et
  espèce se replient derrière « Rechercher » pour laisser la première publication à l'écran ; colonne
  latérale (profil, règles en bref, pages personnelles). Au retour d'une publication, la liste, les
  filtres et la position sont repris (mémoire vive, une demi-heure après sa lecture). Pagination : bouton « Voir plus » toujours présent, chargement
  automatique en option (case mémorisée), annonce du nombre d'éléments.
- **Carte de publication** : surface + filet + rayon 10 comme `MediaCard` ; avatar rond (photo ou
  patte au trait, jamais d'initiales), pseudo, date relative en chiffres tabulaires ; photos en `Figure userPhoto`
  (sans crédit, `alt` composé à partir de la légende, de l'animal ou de l'auteur) ; texte en
  `PlainText` (texte brut ; seuls `@pseudo` et `#mot` sont des liens, internes) ; question en Fraunces ; animal montré : nom,
  espèce (nom français en français, nom latin dans les autres langues), rien d'autre. Pied :
  « j'aime » (`aria-pressed`, cœur qui se remplit en 180 ms, coupé sous mouvement réduit), réponses,
  signalement ; sur la page de la publication s'y ajoutent partager, modifier, supprimer et bloquer
  (pictogrammes de 44 px nommés au téléphone, avec leur libellé sur grand écran). « modifié » suit la
  date d'un texte corrigé. Au-delà de 240 caractères, une question passe en texte courant.
- **Photos** (`Photos.tsx`) : une photo seule prend le cadre le plus proche de son format
  (`closestRatio`, de 3/4 à 16/9) ; à plusieurs, une grille régulière. Sur la publication, chaque
  vignette ouvre la photo entière en plein écran (`PhotoViewer`) : Échap, flèches, glissement, retour
  du focus ; agrandissement par bouton, double appui ou pincement, et la photo agrandie se parcourt.
- **Activité** : une ligne = une phrase complète (« @lea et 2 autres personnes aiment… »), avatar et
  petit pictogramme, extrait, date. Non lu : fond `accent-soft`, filet à gauche, texte en gras et
  « Non lu : » lu par les lecteurs d'écran.
- **Réponses** : « Répondre » et « utile » en toutes lettres ; modifier, supprimer et signaler en
  pictogrammes de 44 px nommés, pour tenir sur une ligne au téléphone.
- **États** : squelettes à la forme des cartes ; états vides avec un bénéfice et une action ; refus
  de l'API traduits par code (`CommunityNotice` : invité, e-mail à vérifier, âge, profil, règles,
  suspension datée, limite atteinte, image refusée…), jamais le message brut.
- **Signalement** : `Modal`, liste fermée des motifs en cartes radio (libellé + exemple).
- **Modération** : onglets Radix en boutons encadrés, distincts de la navigation du volet (contenus,
  membres, recours, masqués, journal), avec le nombre qui attend ; chaque décision dans une modale
  avec motif et exposé obligatoires ; bouton `danger` pour masquer, supprimer, suspendre, retirer une
  photo ou un pseudo. Quand une décision n'est pas permise (son propre contenu, son propre recours, sa
  propre décision), la raison remplace les boutons.

## 7. Imagerie

- **Seulement des photos sous licence libre vérifiée** : Wikimedia Commons CC0, CC BY, CC BY-SA,
  domaine public ; photos GBIF dont l'auteur est renseigné et la licence reconnue libre (NC, ND,
  « tous droits réservés » refusées). **Jamais d'image générée.** Une race ou l'animal de
  l'utilisateur ne reçoit pas la photo de son espèce : le décor de son milieu, ou une silhouette.
- **Décors** (`public/images/places/`) : rendus 3D composés pour Captivia, sans animal, une vue de jour et
  une de nuit par milieu. Ils accompagnent, ils n'informent pas : ce ne sont pas des modèles d'habitat
  (l'atelier l'est, avec ses sources).
- Licence écrite par `LicenseLabel` : code tel quel (« CC BY-SA 4.0 »), « Domaine public » traduit et
  sans « © ». Dans une liste, crédits regroupés sous la liste (`PhotoCredits`).
- Chaque fichier de `public/images/` est inscrit dans `public/images/CREDITS.md` et dans
  `src/content/photos.ts` **avant** usage, et affiché avec son crédit (auteur, licence, source).
- Cadrage : l'animal entier ou la tête, fond naturel, lumière du jour ; pas de mains, pas de
  filigrane. `grain` pour les grandes photos (landing, planches de compte), `duotone` pour des
  bandeaux d'ambiance, `none` sur les fiches (couleurs fidèles).
- Export : AVIF + WebP, 2 à 4 largeurs, plus grande variante ≤ 150 Ko, métadonnées retirées. Une
  seule photo `priority` par page (celle du haut de la landing).

## 8. À ne pas faire

- Variante sombre Tailwind, couleurs Tailwind brutes, couleurs hexadécimales dans les classes
  (hors codes UICN).
- Dégradés, halos flous, grilles décoratives, verre dépoli.
- Icône dans un carré pastel arrondi ; vignette dégradé + initiale ; initiales factices.
- Sur-titres en capitales espacées.
- Ombres floues sur des cartes ; carte dans une carte ; grands rayons hérités.
- Pilules partout (`rounded-full` réservé aux pastilles, aux avatars et aux cases de soin).
- Cadre en pointillés, sauf un emplacement de photo à remplir ; numéros « 01, 02 » sur ce qui n'a pas d'ordre.
- Deux teintes de milieu mêlées dans une même carte ; une teinte pour dire un état.
- Plus d'un bouton `primary` par zone ; bouton « + Ajouter » centré dans une carte vide
  (utiliser `EmptyState`).
- Animations de survol qui déplacent ; durées > 200 ms.
- Texte en `ink-3` ; information portée par la seule couleur.
- Message technique ou texte brut de l'API à l'écran ; dates « jj/mm/aaaa ».

## 9. Garde-fous

**Motifs interdits** : `npm run style:check` (depuis `frontend/`) ne doit rien trouver. La CI le lance
(job `quality`). La liste est dans `scripts/check-style.mjs` : variante `dark:`, couleurs Tailwind
brutes, blanc et noir purs, dégradés, rayons au-delà de `md`, ombres floues, verre dépoli, capitales,
interlettrage large, `var(--captivia-*)`.

Même si un motif échappait au contrôle, la remise à zéro `--color-*: initial` (§ 4) empêche une
couleur brute de produire du CSS.

**Vérifications d'une livraison** (toutes bloquantes en CI) :

| Vérification | Commande |
| --- | --- |
| Types | `npx tsc --noEmit` |
| Lint (0 erreur, 0 avertissement visé) | `npx eslint "src/**/*.{ts,tsx}" "e2e/**/*.ts" "mobile/**/*.tsx" --no-fix` |
| Style | `npm run style:check` |
| Unitaires + parité i18n des six langues | `npx jest` |
| Builds | `npm run build`, `npm run build:mobile` |
| Smoke + axe | `NEXT_PUBLIC_API_URL=http://127.0.0.1:4010 npm run build && npx playwright test --project=smoke --project=smoke-mobile` |

`e2e/smoke/a11y.spec.ts` fait échouer le smoke sur toute violation axe **sérieuse ou critique**,
sur toutes les pages (publiques, connectées, invité) et, pour neuf d'entre elles, en sombre.
Avant de fusionner un lot visuel : captures 1440 et 390, clair et sombre, aucun débordement à
320 px.

## 10. Journal des décisions

### 10.1 Lot 1 — fondations

- **Mode sombre par `prefers-color-scheme` à l'origine** ; remplacé par le choix mémorisé clair/sombre/système au § 10.8.
- **Accent sombre clair `#8CC5A2` avec texte foncé** : un vert moyen ne peut pas à la fois porter
  du texte blanc et se lire comme texte sur fond sombre ; on inverse.
- **Pas d'icônes dans la navigation de l'en-tête marketing** ; icônes conservées dans les onglets
  et le rail de l'app (convention mobile, libellé toujours écrit).
- **Fraunces plafonné à 600** (le 700 empâte la serif).
- *Remappage transitoire de la palette Tailwind* : utile pendant la migration, retiré en 10.5.

### 10.2 Lot 2 — fiches et recherche d'espèces

- **Recherche de l'app sur `/especes`** (`(app)/especes`) ; `/species` reste aux fiches (export
  mobile `/species?id=`). Sans critère, toutes les fiches (`kingdom=Animalia`).
- **Fiche `species/[id]` dans `(app)`**, consultable sans compte ; JSON-LD `Taxon` ; hors
  français, titrée par le binôme latin (noms vernaculaires de l'API en français).
- **Photo d'espèce** (`GET /species/:id/media`, `lib/species.ts`) : première image fixe à auteur
  renseigné et licence libre reconnue, servie en https, créditée ; sinon silhouette.
- **Sections** affichées seulement si elles ont du contenu (santé, législation et sources
  toujours) ; valeurs éditoriales traduites (`species.values.*`) ; `needsReview` → « À confirmer ».
  Biome par défaut, onglet Magasin et produits Open Pet Food Facts retirés.
- **Sommaire** collant en bureau, ancres défilables en dessous de 1024 px.

### 10.3 Lot 3 — mes animaux

- **Groupe `(app)`** : `mes-animaux`, `agenda`, `parametres`, `magasin`, `especes`, `species` sous
  `AppShell` ; overlays mobiles déplacés en conséquence.
- **« Aujourd'hui » sur `/mes-animaux`** ; liste complète en vue secondaire
  (`/mes-animaux/liste`) ; ajout d'un animal en `Steps` (page au premier lancement, modale
  ensuite).
- **Alertes graduées** (`lib/today.ts`, testé) ; poids en grammes sous 10 kg.
- **`Figure userPhoto`** : seule exception au crédit obligatoire.
- **Carnet imprimable** en valeurs fixes (document, reste clair en sombre).

### 10.4 Lot 4 — outils et compte

- **Écrans de compte = `AuthFrame`** ; « Essayer sans compte » sous la connexion et
  l'inscription. (Planche sans photo à l'époque : remplacée en 10.5.)
- **Paramètres = table des matières** ; **Compte** en cartes ; **Rappels** : onglets fusionnés.
- **Grade** au trait ; **Agenda** en une frise ; **Abonnement** sans prix codé en dur (le web ne
  vend rien, W6-08) ; **Magasin** vide honnête.

### 10.5 Passe de finition (octobre 2026)

- **Dernières pages migrées** : pages légales, transparence, suppression de compte, page publique
  d'un animal, 404, erreurs, `ErrorBoundary`, `global-error`.
- **Pont « mode sombre », palette remappée, alias `--captivia-*`, `tailwind.config.ts` supprimés** ;
  palette Tailwind remise à zéro (`--color-*: initial`) ; garde-fou grep en CI (§ 9).
- **Photos Commons sur les écrans de compte et l'essai** (`CommonsPhoto`), crédit en légende ;
  `landing.photos` transmis au navigateur dans ces deux groupes.
- **« Bon à savoir »** : lecture des champs réels de l'API (`tempMin/tempMax`,
  `humidityMin/humidityMax`) via `formatRange` partagé (`lib/units.ts`) ; le jeu d'essai suit.
- **Dates** : format long court partout dans la fiche animal ; colonne de frise élargie.
- **Textes** : « E-mail », plus de « Vous devez / Veuillez / Merci ! / soigner » ; forme d'adresse
  unifiée par langue (§ 2) ; erreurs de connexion traduites.
- **Affiliation** : Amazon retiré du backend (W3-05) ; plus aucune mention « Partenaire Amazon »,
  `api.searchAmazon` supprimé ; transparence et documents légaux formulés au conditionnel (« si
  des liens partenaires sont proposés, ils sont signalés… »), marqueurs « À COMPLÉTER » conservés.
- **Date de vérification** des fiches (`lastReviewedAt`, backend W5-04) sous l'en-tête planche,
  absente si `null` (`ReviewedNote`, testé).
- **PubMed** présenté dans la section santé (« en anglais », `lang="en"`) et cité dans Sources.
- **Invité** : pictogramme de profil au lieu de « ·· » ; lien de la page publique vers l'essai.
- **axe** bloquant dès « serious », toutes pages, clair et sombre.

### 10.6 Communauté, phase 2 (octobre 2026)

- **Destination conditionnelle** : « Communauté » reste « Bientôt » tant que l'API ne répond pas
  (`feature: 'community'` dans `APP_DESTINATIONS`).
- **Texte brut** pour tout contenu de membre (`PlainText`) : ni HTML ni lien cliquable, même une
  URL écrite en clair ; aucun `dangerouslySetInnerHTML` dans le volet.
- **Photos des membres** : `Figure userPhoto`, origine limitée à `NEXT_PUBLIC_MEDIA_BASE_URL` (ou
  l'API) ; image refusée ou masquée (404) → silhouette au trait.
- **Avatar** : photo ronde ou patte au trait sur papier creusé (`rounded-full` autorisé, § 3.3).
- **`cv-pop`** : seule animation ajoutée (« j'aime », 180 ms, échelle, sans déplacement).

### 10.7 Fin de `SiteChrome` (octobre 2026)

- **`SiteChrome` supprimé**, ainsi que `APP_ROUTE_GROUP` / `MARKETING_ROUTE_GROUP` : plus de cadre
  deviné d'après le segment actif. Le layout racine ne garde que `<html>`, polices, fournisseurs,
  `ErrorBoundary` et `NativeMount` ; chaque groupe pose son cadre (§ 6.1).
- **Groupe `(auth)` plutôt que `(marketing)`** pour les six écrans de compte. Le cadre marketing
  affichait « Connexion » et « S'inscrire » au-dessus d'un formulaire de connexion ou d'inscription,
  une navigation complète qui détourne d'une tâche à une seule issue, et un pied de six liens plus une
  description, qui pèse plus que le formulaire sur mobile. `AccountFrame` garde la marque, le
  retour et la langue, et un pied d'une ligne ; la planche à photo de `AuthFrame` porte déjà
  l'ambiance, elle n'a pas besoin d'un en-tête chargé. Aucun texte nouveau : « Retour à l'accueil »
  (`errors.backHome`) et les libellés `footer.*` existent dans les six langues.
- **Page publique d'un animal dans `(marketing)`** : le lien arrive par QR ou par partage ; la
  personne ne connaît pas Captivia, l'en-tête complet et le pied légal sont à leur place. Rendu
  identique à l'ancien (captures avant / après).
- **`error.tsx` et `not-found.tsx` importent `MarketingFrame`** : rendus dans le layout `[locale]`
  sans layout de groupe, ils portent leur cadre ; `SiteFooter` devient isomorphe (`useTranslations`)
  pour être importable depuis le composant client `error.tsx`.
- **Export mobile** : les routes miroir de `mobile/app/` suivent les groupes
  (`mobile/app/[locale]/(marketing)/animal-public/`) ; `global-not-found.tsx` est écarté du build.

### 10.8 Choix du thème (octobre 2026)

- **Clair / sombre** : choix explicite depuis les en-têtes du site et des écrans de compte, le rail et la barre haute de l'app ;
  le réglage de Compte propose aussi « Système ». Par défaut, la préférence système est suivie.
- **Persistance** : `localStorage` sur le web et le stockage `Preferences` de Capacitor sur iOS / Android.
  `theme-init.js`, chargé depuis une URL locale en `beforeInteractive`, applique le choix avant
  l'hydratation ; le contrôle de Compte réconcilie le miroir local avec `Preferences` au démarrage.
- **Palette inchangée** : `data-theme` ne fait que sélectionner les deux jeux de jetons existants ;
  les icônes et contrôles utilisent les composants et couleurs tokenisés du système.

- **Compatibilité Netlify** : `beforeInteractive` est déclaré dans le corps du layout ; Next
  l'injecte lui-même dans l'en-tête. Un `<head>` explicite contenant ce script provoquait une
  erreur d'hydratation uniquement sur le déploiement de production, malgré un aperçu valide.

La locale `pt` est du
**portugais européen (pt-PT, AO90)** : « palavra-passe », « eliminar », « guardar », « subscrição »,
« ficheiro », « telemóvel », « ecrã », « boletim de saúde » ; adresse en « o seu », impératif à la
3e personne, enclise (« Inscreva-se »), jamais de gérondif (« a fazer », pas « fazendo »).


### 10.12 — Guides d’aménagement (GUI-01, 2026-10-04)

La destination Guides est ajoutée au rail bureau. En mobile, elle dispose d’un onglet sur
une seconde ligne de la barre haute : les cinq onglets du bas conservent leurs zones tactiles.
Les illustrations techniques libres sont présentées entières sur fond clair, avec crédit.
Un plan coté interactif utilise les mesures saisies par la personne ; il ne certifie pas
une dimension minimale pour une espèce. Les accessoires peuvent être placés par la personne
sur la vue de dessus et sont repérés dans une légende ; aucune position n’est préremplie.
Les recommandations numériques restent celles
des fiches espèces sourcées, sans valeur générique de remplacement.

### 10.13 — Catégories photographiques (ESP-02, 2026-10-04)

À la demande du propriétaire, les six grandes catégories de l’onglet Espèces sont des cartes
photographiques verticales. Cette évolution autorise, uniquement pour ces cartes, un dégradé
de lisibilité sur la photo et une ombre diffuse avec légère élévation. Ces effets utilisent
des jetons dédiés ; les polices, couleurs de navigation et deux rayons existants sont conservés.
Les filtres « tout » et arachnides restent disponibles. Un appui affiche les résultats ; un
glissement conserve le défilement vertical natif de la page, sans zone de défilement imbriquée.
Les textures de fond proviennent de photographies libres de matières animales réelles,
créditées. Une répétition par réflexion assure la continuité des bords sans dessiner de faux
poils, plumes ou écailles. Le fond couvre le viewport ; les textes et résultats reposent sur
des surfaces opaques. Les animations et le défilement animé respectent la réduction du mouvement.

Les photos des six cartes sont exportées en 640/1200/1600 px, en 16:9 sans agrandissement. Les textures réelles sont recadrées en 800 × 550 px ; chaque variante AVIF/WebP reste sous 150 Ko. Les plumes roses, écailles vertes et peaux colorées donnent des fonds plus lumineux, dosés à 38 % en clair et 27 % en sombre.

*Décembre 2026* : sept cartes (les arachnides ont la leur) ; elles servent d'entrée et laissent place à
la rangée de groupes dès qu'une recherche est en cours (§ 6.4, § 10.18).

### 10.14 — Carrousel du site des catégories (ESP-03, 2026-10-04)

Sur le site web, les six cartes d’espèces défilent horizontalement dans un carrousel natif avec repères d’accrochage légers. Les petites largeurs montrent la carte suivante pour signaler le défilement ; les grands écrans affichent plusieurs cartes. Le rail a un focus clavier visible, chaque carte garde son focus et son appui, le balayage horizontal ne choisit pas une catégorie et le balayage vertical fait défiler la page. En compilation mobile native, la même recherche garde sa liste verticale : le mode de build sélectionne explicitement le style et retire l’arrêt de tabulation du rail. Un navigateur de téléphone garde la présentation horizontale du site.

### 10.15 — Croquis et accès aux boutiques depuis Guides (GUI-02, 2026-10-04)

Les plans d’aménagement s’enregistrent à la demande dans le stockage local du navigateur, séparément par catégorie et espèce. Un export JSON télécharge les mesures et emplacements choisis. Les trois dimensions ne sont préremplies que lorsque la fiche espèce sourcée fournit trois axes numériques et une unité explicite ; les températures, l’humidité et les autres conseils restent visibles dans les données sourcées de la fiche. Le croquis ne valide pas un habitat. Le bouton du magasin mène au filtre de catégorie existant ; les boutiques et leurs produits restent issus du catalogue partenaire, sans suggestions commerciales inventées.

### 10.16 — Coquille, hors ligne et app installée (décembre 2026)

- **Une seule navigation** : mêmes cinq destinations et mêmes mots dans le rail, les onglets, l'en-tête du
  site et le menu. « Mes animaux » devient « Aujourd'hui », ce que la page montre ; la liste des animaux garde
  son nom. Guides, atelier et quiz quittent la barre pour le sommaire d'« Espèces ».
- **Magasin** : retiré de la navigation tant que son catalogue était vide, revenu avec de vrais magasins (§ 6.5).
- **Couches CSS** : ordre `theme, base, forms, components, utilities, fields`. Les styles de champ gagnaient
  sur les utilitaires ou les perdaient selon l'ordre d'import ; seule la taille de 16 px au doigt (zoom de
  Safari) reste au-dessus des utilitaires.
- **L'app arrive sur « Aujourd'hui »** (installée ou native). L'écran de bienvenue de l'app native
  disparaît : la page propose déjà d'essayer sans compte ou de se connecter.
- **Icônes** à la couleur mousse `#2F5D46` ; favicon réduit à la feuille, sans nervures ni pastille.
- **Crédits des photos** du choix d'espèce réunis sous la liste : aucun lien sortant entre deux choix.
- **Installation** : l'API du navigateur encore expérimentale (`navigator.install`) n'est pas utilisée ;
  `beforeinstallprompt` sur Chromium, marche à suivre écrite sur iPhone et iPad.

### 10.17 — Soins du quotidien (décembre 2026)

« Aujourd'hui » s'ouvre sur les soins à cocher. Les pastilles chiffrées et les alertes passaient
avant : elles obligeaient à défiler pour voir un repas, et la frise ne se cochait pas. L'agenda et
le calendrier, les deux pages de réglages des rappels et les deux pages de grade montraient les
mêmes données avec des règles différentes : chaque sujet n'a plus qu'une page.

### 10.18 — Espèces : noms, honnêteté, accès direct (décembre 2026)

- **Noms par langue** (table `SpeciesName`, Wikidata CC0) et une seule fonction d'affichage (§ 6.4).
- **Recherche exacte** : tous les mots exigés, sans accents ni pluriels ; animaux courants d'abord ;
  plus aucun résultat GBIF mêlé au catalogue.
- **Statut légal non relu : pas affiché**. Un « autorisé » faux coûte plus cher qu'un lien officiel.
- **Sections sans source retirées** ; la fiche dit ce qui manque et renvoie au vétérinaire.
- **N° GBIF au-dessus du nom** sur la fiche, à toutes les largeurs : à côté de la photo, la marge de
  `SectionHeader` coupait le nom et le bouton entre 768 et 1100 px.
- **Rang** : « Race » seulement chez une espèce domestique (`speciesRankOf`).

### 10.19 — Communauté prête à ouvrir (décembre 2026)

- **Pastille dans le volet, pas dans les onglets du bas** : la coquille n'interroge pas la communauté à
  chaque page. Le nombre non lu est relu à l'ouverture du volet et au retour sur l'onglet, au plus une
  fois par demi-minute (`communityStatus.ts`).
- **Ouvrir une publication vaut lecture** de ce qui la concerne. Une décision de l'équipe ne devient
  lue que si on l'ouvre.
- **Un « j'aime » ne sonne jamais** sur un appareil. Une réponse peut sonner, si le membre l'a demandé.
- **Une suppression est définitive, et le dire** : la décision, le recours, l'e-mail et l'écran de
  l'équipe annoncent qu'un contenu supprimé ne reviendra pas. « Masquer » reste la première action.
- **Retour après connexion** : `?next=` (`lib/return-path.ts`) rouvre la page demandée. Seuls les
  chemins connus de l'app sont suivis.
- **Le verbe d'une action n'est jamais celui du bouton de sortie** : « Revenir sur la décision » à côté
  d'« Annuler », pas « Annuler la décision ». Ce que l'équipe écrit s'appelle « exposé des motifs »
  quand elle reproche, « votre réponse » quand elle répond, « note » quand personne ne la reçoit.
- **Un contenu masqué ne se classe pas sans suite** : il se rétablit ou reste masqué, avec un motif.
- **Photo en plein écran sur fond papier**, pas sur noir : la visionneuse garde les deux thèmes.

### 10.19 bis — Suivre, chercher, s'écrire (décembre 2026)

- **Aucun chiffre ne pousse** : ni classement, ni « populaire ». Les compteurs du profil sont en petit, sans couleur.
- **« Suivre » est plein, « Suivi » est encadré** : l'action se voit, l'état se tait. Même largeur de cible, 44 px au doigt.
- **Accueil** : une carte à fermer, une fois par appareil. Jamais de fenêtre par-dessus le fil.
- **Conversation** : reçus à gauche (`sunken`), envoyés à droite (`accent-soft`), heure sous le texte ; le drapeau de
  signalement reste à côté de chaque message reçu. Un envoi en échec laisse le texte dans le champ.
- **Une demande se lit avant de répondre** : accepter, refuser, bloquer et signaler sont sur le même écran.
- **Pas de « vu », pas de « en ligne »** : personne ne doit une réponse.

### 10.20 — L'animal et son milieu (décembre 2026)

- **Un mélange, pas une refonte** : le carnet (papier, Fraunces, vert mousse, listes calmes) garde les
  écrans de travail (agenda, dépenses, dangers, réglages) ; l'image et la teinte du milieu ouvrent ceux qui
  parlent d'un animal, d'une espèce ou d'un lieu de vie. Une version plus poussée (fond noir, lettres
  géantes condensées, aplats saturés) a été écartée : elle prenait le pas sur les soins.
- **Une teinte par milieu, pas par animal** : six suffisent, et deux chats de la maison ont la même.
- **Le jaune est rare** : réservé au retard, il se voit parce qu'il n'est nulle part ailleurs.
- **Le premier écran compte double** : sans session, « Commencez le carnet » (`GuestEntry`) s'ouvre sur un
  décor. C'est ce que voit une personne qui vient d'installer l'app.
- **Relire en 800 × 1280 et 1280 × 800** : une carte juste au téléphone peut laisser un grand vide sur tablette.
- **« Qui suis-je ? » garde toujours le même décor** : une teinte liée à l'animal soufflerait la réponse.

### 10.21 — Navigation rapide (décembre 2026)

- Le menu est toujours accessible, même après connexion ; ses raccourcis ouvrent les rubriques et leurs principaux écrans. La communauté et ses messages privés sont annoncés avec « Bientôt », sans lien actif tant que le volet est fermé. À son ouverture, les membres disposent d’un accès direct aux messages privés ; les invités n’ont accès qu’au fil.
- La loupe cherche les fonctionnalités par libellés et mots-clés localisés, ainsi que les espèces de la base via la recherche publique existante. Les résultats mènent directement aux fiches ; la recherche complète garde la requête.
- À petite largeur, les cibles de 44 px restent prioritaires ; le menu garde la création de compte accessible. Voir § 10.24 pour la nouvelle répartition des onglets.

### 10.22 — Logo retenu par le propriétaire (décembre 2026)

- Proposition n°14 : symbole circulaire à trois éléments (patte corail, œil de reptile turquoise, feuille
  vert vif). Redessin vectoriel dans `src/components/ui/brand-mark.json`, même motif dans les trois thèmes,
  et dérivés pour favicon, app installée, Android et sources iOS.
- Les teintes propres à ce logo ne sont pas de nouveaux jetons d'interface ; elles sont limitées
  au dessin de marque. L'accent mousse, les couleurs des états et les règles sur les photos restent inchangés.
- Nom de marque en IBM Plex Sans gras ; symbole seul dans les icônes de petite taille, détail des
  écailles écarté à 32 px et moins. Fond ivoire pour les icônes, silhouette évidée pour notifications.

### 10.23 — Bandeau d’accueil invité (décembre 2026)

- À la demande du propriétaire : remplacer uniquement le décor de l'écran d'entrée sans session
  (`GuestEntry`) par un bandeau compact réunissant chien, gecko, oiseau et poisson, avec une
  légende traduite dans les six langues. Les décors des autres rubriques et les photos des animaux
  restent intacts.
- Dessin SVG original, palette propre à l'illustration, sans image externe ni appel API ;
  scène mousse et légende lisible dans les trois thèmes. Les mouvements d'entrée cessent en
  moins de cinq secondes et sont désactivés sous `prefers-reduced-motion`. Le dessin est décoratif
  pour les lecteurs d'écran ; l'accès invité et la connexion ne changent pas.

### 10.24 — Navigation mobile : Compte en haut, Communauté en bas (décembre 2026)

- À la demande du propriétaire : cinq onglets stables Aujourd'hui, Agenda, Espèces, Magasin et
  Communauté. Le raccourci Compte (icône de profil, nom accessible et état actif) rejoint les
  commandes thème, hamburger et loupe. Le rail sur ordinateur et les routes existantes sont conservés.
- Si la communauté n'est pas ouverte ou confirmée pour la session, son emplacement annonce
  « Bientôt » sans lien actif ; aucun drapeau de disponibilité n'est modifié. Le magasin reste
  accessible dès que la communauté ouvre. Sur téléphone compact, créer un compte reste possible
  depuis le menu et l'accueil invité ; quatre cibles tactiles de 44 px, sans débordement à 320 px.

### 10.25 — Trois apparences et barre haute épurée (28 décembre 2026)

- À la demande du propriétaire : **Clair** (fond blanc et surfaces très pâles, accents mousse),
  **Naturel** (palette crème et teintes de l'ancien clair, inchangées), **Sombre** (palette d'origine,
  inchangée). Le contrôle au trait dans l'en-tête passe successivement de Clair à Naturel puis Sombre ;
  le libellé accessible annonce le mode actuel et le suivant. Les paramètres proposent aussi
  « Système » qui suit le téléphone (Clair ou Sombre). Choix persistant et fond des barres système
  correspondant, sans toucher à l'identité ni aux données de l'application installée.
- Compte reste dans le hamburger et le rail ordinateur, plus de bouton redondant dans la barre
  haute mobile. Thème, menu, loupe et cinq onglets du bas restent à leur place ; chaque commande
  a une cible tactile d'au moins 44 px. Communauté inchangée.

### 10.26 — Photos personnelles des animaux, non recadrées (28 décembre 2026)

- Les photos personnelles gardent leur cadre dans Aujourd’hui, la liste et la fiche de l’animal,
  mais sont affichées en entier (`object-fit: contain`), y compris les aperçus d’ajout et d’édition.
  Les photos éditoriales et les décors restent inchangés.
- Un bouton distinct du lien vers le carnet, entièrement tactile, ouvre la photo sur tout l’écran.
  La visionneuse garde le ratio de l’image, se ferme par le bouton ou Échap et rend le focus à la
  photo. Les images absentes ou indisponibles gardent un repli explicite. Aucun changement de stockage
  ni nouvelle transmission de données personnelles.

### 10.27 — Animaleries proches dans Magasin (28 décembre 2026)

- Les boutiques en ligne et leurs filtres restent présents. Une rubrique séparée recherche les
  commerces physiques belges par localité ou code postal, au rayon de 5, 10, 20 ou 50 km à vol d'oiseau.
  Le moteur et les données de l'annuaire sont chargés à la demande ; aucune géolocalisation, aucune
  requête de cartes ni abonnement supplémentaire.
- Résultats classés par distance ; adresse et contacts affichés lorsqu'ils sont renseignés, horaires
  habituels à confirmer auprès du commerce, lien vers le site et vers la carte. Pas de statut
  « ouvert maintenant » ni de promesse d'exhaustivité. Sources et méthode dans
  `src/content/petshops/README.md` : OSM/ODbL, GeoNames/CC BY 3.0 et fiches officielles vérifiées.

### 10.28 — Atelier 3D : composer un décor et animer les animaux (28 décembre 2026)

- Les habitats 3D prédéfinis et les dimensions restent accessibles sans Premium. La commande
  « Modifier le décor » est regroupée avec les outils de la scène ; l'atelier Premium permet
  d'ajouter et de retirer des éléments non verrouillés, de les choisir au toucher ou au clavier,
  de les déplacer dans les trois axes, tourner et redimensionner. Une disposition vide de décor
  conserve les équipements verrouillés ; retour au modèle et annulation/rétablissement possibles,
  sans écraser un projet enregistré avant une sauvegarde explicite.
- Sélection de modèles existants adaptée au type d'habitat : roches, racines, plantes, caches,
  perchoirs, balançoires, tunnels, plateformes et autres éléments de décor. Les indications
  publiées de bien-être et de dimensionnement restent inchangées ; le dessin n'est pas une
  validation médicale ou technique.
- Oiseaux et reptiles : mouvements procéduraux discrets de la silhouette, de la tête ou du corps,
  petits déplacements uniquement si l'espace est libre et sans quitter le support ; les poissons
  conservent leur animation. Pause et préférence de mouvement réduit conservées. Pas de nouvelle
  image ni de modèle externe.
- La commande « Modifier le décor » désactive automatiquement les repères. Si l’utilisateur
  désactive les repères en consultation, les bulles de détail se ferment et les objets de la scène
  ne captent plus de clic de consultation. En édition, la sélection sert uniquement aux outils du
  décor ; même si les repères sont réaffichés, aucune fiche explicative ne recouvre la scène.
  Les explications restent dans la liste de matériel et dans la consultation avec repères.

### Photos personnelles des animaux

La couverture de la carte et de la fiche est grande et remplit le cadre. Le bouton « Ajuster » ouvre un éditeur accessible au glissement et au clavier : position horizontale/verticale, zoom borné et mode photo entière. Le cadrage (et non la photo) est conservé sur cet appareil par animal et référence d’image ; la visionneuse au toucher conserve toujours le fichier intégral.
