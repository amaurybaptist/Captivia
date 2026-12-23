# Matériel des animaux

Le catalogue spécifique à une espèce reste prioritaire. Les anciennes lignes sans espèce sont
du matériel de terrarium : seuls le thermostat et le thermomètre sont proposés aux reptiles,
jamais aux chiens, chats, oiseaux ou poissons. Le brumisateur n'est pas un accessoire universel.

Pour un chien (y compris ses races), le matériel de base est un panier ou coussin, des gamelles
et des jouets. Pour un chat (y compris ses races), s'ajoutent un bac à litière et un griffoir.
La reconnaissance utilise le nom scientifique, pour ne pas confondre un chat avec un chat-huant.

Pour les autres espèces, l'habitat documenté de la fiche détermine le contenant : terrarium,
vivarium, aquarium, aquaterrarium, cage, volière, enclos ou bassin. Les aménagements sont repris
de la fiche lorsque celle-ci décrit des perchoirs, branches, cachettes, plantes, roues ou substrats.
Aucun habitat manquant n'est remplacé par le matériel d'un autre animal. Les sources de la fiche
sont affichées sous la liste ; aucune dimension, température ni puissance nouvelle n'est inventée.

## Sources du matériel chien et chat

Consultées le 3 octobre 2026. Les citations ont été contrôlées avec les fonctions `norm` et
`score` de `backend/prisma/enrichment/check_quotes.py` sur le texte des PDF officiels extrait
par `pdftotext` : chaque citation est retrouvée exactement (score 1).

- [DEFRA — Code of practice for the welfare of dogs](https://www.gov.uk/government/publications/code-of-practice-for-the-welfare-of-dogs),
  [PDF](https://assets.publishing.service.gov.uk/media/5ac78152ed915d76a04b2da6/pb13333-cop-dogs-091204.pdf), p. 2 et 9 :
  « Your dog needs a safe, comfortable place to rest, situated in a dry, draught-free area. »
  et « e.g. toys, beds, food and water bowls ».
- [DEFRA — Code of practice for the welfare of cats](https://www.gov.uk/government/publications/code-of-practice-for-the-welfare-of-cats),
  [PDF](https://assets.publishing.service.gov.uk/media/5ac77fa4ed915d76a313cd4e/pb13332-cop-cats-091204.pdf), p. 6 :
  « Provide your cat with somewhere to scratch, such as a sturdy scratching post. »
  et « Make sure that your cat can reach all the things that it needs (e.g. bed, food, water, litter or outdoors) ».

## Fiches et onglet Matériel : quelle liste s'affiche

1. Espèce de l'atelier d'habitat (27) : la liste de l'atelier, aux quantités de sa taille de départ
   (`species/[id]/_components/StudioEquipment.tsx`, sources dans `HABITAT-SOURCES.json`).
2. Autre animal domestique de `frontend/src/content/pet-equipment.ts` : la liste ci-dessous.
3. Sinon, le matériel renvoyé par l'API, décrit plus haut.

Un animal sauvage n'a ni liste ni lien d'achat. Cheval et bétail : aucune liste tant qu'aucune source ne
nomme le matériel.

## Sources des autres animaux domestiques

Pages lues le 23 décembre 2026 ; chaque citation y a été retrouvée mot pour mot.

- **Lapin** — [RSPCA — Rabbits: environment](https://www.rspca.org.uk/adviceandwelfare/pets/rabbits/environment)
  - Enclos : « Rabbits should have constant access to an exercise area. »
  - Abri : « Rabbits should have constant access to a shelter area. »
  - Litière : « Dust-free (non-cedar) wood shavings »
  - Bac à litière, foin, râtelier : « You can place a hay rack over the litter tray to allow the rabbit to eat whilst they use the litter tray. »
  - Jouets : « Rabbits need enrichment items like toys to play with or chew on. »
  - Tunnels : « connecting their existing enclosure to an additional run using tunnels »
- **Cochon d’Inde** — [RSPCA — Guinea pigs: environment](https://www.rspca.org.uk/adviceandwelfare/pets/rodents/guineapigs/environment)
  - Enclos, abris : « give your guinea pigs free access to an exercise area with pipes and shelters »
  - Litière, foin : « dry, dust-free, absorbent wood shavings supplemented with hay »
  - Tunnels, jouets : « Give them tunnels and untreated wooden toys to chew. »
- **Rat** — [RSPCA — Rats: environment](https://www.rspca.org.uk/adviceandwelfare/pets/rodents/rats/environment)
  - Cage : « Your rats will need a large cage which can accommodate their needs »
  - Cachettes : « Make sure you give your rats suitable shelters and places to hide. »
  - Litière : « Avoid dusty bedding materials such as sawdust »
  - Nid : « All rodents need nesting material to regulate their body temperature. »
  - Tunnels, hamac : « objects (tunnels, ropes, hammocks) »
- **Hamsters nains et chinois** — [RSPCA — Hamsters: environment](https://www.rspca.org.uk/adviceandwelfare/pets/rodents/hamsters/environment)
  - Cage, litière, nid : « a suitable home-cage which allows for a thick layer of appropriate bedding and nesting material »
  - Cachettes : « Always provide your hamster with a suitable place to hide. »
  - Boîte à nid : « provide a nesting box which is sufficiently large »
- **Gerbille** — [RSPCA — Gerbils: environment](https://www.rspca.org.uk/adviceandwelfare/pets/rodents/gerbils/environment)
  - Gerbilarium : « gerbils should have a special gerbilarium »
  - Litière : « A bedding depth of 20-30cm is recommended. »
  - Boîte à nid, cachettes : « Apart from the nesting box, provide gerbils with other hiding areas. »
  - Roue : « make sure it has a large diameter and solid structure »
  - Jouets : « Add some items like gnaw sticks »
- **Dègue du Chili** — [RSPCA — Degus: environment](https://www.rspca.org.uk/adviceandwelfare/pets/rodents/degus/environment)
  - Cage : « their housing should be large enough for them to run, jump, climb »
  - Branches : « Give them branches made from safe wood »
  - Roue, tunnels : « Exercise wheels and tunnels - to keep your degus busy. »
  - Sable de bain : « filled with suitable sand (chinchilla sand is ideal for this) »
  - Litière : « degus need a deep layer of bedding material so they can dig and burrow »
  - Boîte à nid, foin : « your degus should have constant access to hay-filled nest boxes »
- **Chinchilla** — [MSD Veterinary Manual — Providing a Home for a Chinchilla](https://www.msdvetmanual.com/all-other-pets/chinchillas/providing-a-home-for-a-chinchilla)
  - Cage : « Chinchillas need large cages with multiple levels »
  - Litière : « Paper bedding is often better than wood »
  - Cachettes : « Chinchillas like to be able to hide in their cages. »
  - Sable de bain : « Chinchillas need dust baths to keep their fur clean and dry. »
  - Jouets : « Chew toys and wooden parrot toys keep their minds active. »
  - Roue : « A 15-inch running wheel with a smooth surface is good for exercise. »
- **Furet** — [RSPCA — Ferrets: environment](https://www.rspca.org.uk/adviceandwelfare/pets/ferrets/environment)
  - Hamac, litière : « You could use an old T-shirt, hammock or sleeping box and provide dust-free bedding. »
  - Bac à litière : « A litter tray that's separate from their eating, sleeping and playing areas is a good idea. »
  - Tunnels, jouets : « Include toys and tunnels for them to explore and play with. »
  - Gamelles : « Clean water and food bowls and toilet areas every day. »
- **Poule** — [RSPCA — Chickens](https://www.rspca.org.uk/adviceandwelfare/pets/chickens)
  - Poulailler : « Chickens need a warm, dry and well-ventilated chicken house »
  - Perchoirs : « These should be around 3 to 5cm wide with rounded edges »
  - Pondoirs : « Egg-laying hens need quiet, enclosed nest boxes. »
  - Copeaux ou paille : « Covered with dry material such as wood shavings or straw »
  - Abreuvoir, mangeoire : « Don't forget to clean their food dispensers and drinkers regularly. »
  - Clôture : « Chicken wire won't always keep predators and rodents out of runs – welded mesh is a better alternative. »
- **Perruches, perroquets, canaris, diamants** — [MSD Veterinary Manual — Providing a Home for a Pet Bird](https://www.msdvetmanual.com/bird-owners/selecting-and-providing-a-home-for-a-pet-bird/providing-a-home-for-a-pet-bird)
  - Cage : « Most birds prefer rectangular cages instead of round cages »
  - Perchoirs, jouets : « provide perches and toys to keep it active. Avoid mirror toys »
- **Tortues terrestres méditerranéennes** — [RVC — Mediterranean tortoise care](https://rvc.ac.uk/Media/Default/Beaumont%20Sainsbury%20Animal%20Hospital/EXOTICS/Animal%20Care%20Factsheets/Mediterranean%20tortoise%20care%202024%20jh.pdf)
  - Table à tortue : « open-top enclosures such as a floor pen or tortoise table »
  - Cachettes : « Hides are required to provide some security. »
  - Substrat : « There are a number of commercially available substrates available for tortoises »
  - Lampe : « a spot area is created using a light emitting spot bulb »
  - Thermostat, thermomètre : « Heat sources should ideally be regulated with a thermostat »
  - UVB : « need daily exposure to full spectrum lighting (including UV-b light) »
  - Bac d’eau : « a container is required which will allow the tortoise to submerge completely »

## Nourriture à l'achat

`frontend/src/lib/shop/food.ts` choisit l'aliment d'après l'espèce, puis d'après le régime de la fiche. Le lien
renvoie aux repères de la fiche pour le choix et les quantités. Pas de lien quand le régime ne se résume pas à un
produit (tortue terrestre, nourrie surtout de plantes sauvages ; perroquet ; phasme ; cheval). Insectes vivants et
rongeurs congelés passent par un magasin de terrariophilie, choisi après lecture des produits que sa recherche
renvoie (23 décembre 2026). Sans recherche fiable, pas de lien : la Suisse pour les deux, l'Allemagne et l'Espagne
pour les rongeurs congelés.
