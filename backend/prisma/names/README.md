# Noms des espèces en anglais, espagnol, allemand, italien et portugais

`../species-names.json` est la source versionnée de la table `SpeciesName`. Chaque entrée porte
l'élément Wikidata dont viennent ses noms (`https://www.wikidata.org/wiki/Q…`, données CC0) ;
quelques noms très courants absents de Wikidata viennent d'un article Wikipédia, dont l'adresse est
alors écrite à côté du nom.

- `fetch_names.py` lit le catalogue, interroge le service SPARQL de Wikidata par lots (réponses
  gardées dans un dossier de cache), applique `review.json` et réécrit `../species-names.json`.
- `review.json` est la relecture humaine : élément Wikidata à utiliser quand la source de la fiche
  désigne autre chose (`items`), noms retenus à la place du libellé automatique (`names`, `null` =
  pas de nom), noms repris d'un article (`articles`).

Règles de tri : jamais de nom latin, jamais le nom français recopié dans une autre langue sans
article ni usage anglais qui le confirme, jamais de traduction de notre main. Sans nom fiable, la
fiche garde son nom français, annoncé comme tel, à côté du nom scientifique.

```bash
psql "$DATABASE_URL" -At -c "select json_agg(json_build_object('id',\"speciesId\",'fr',\"commonNameFr\",'latin',\"scientificName\",'src',\"sourceUrl\") order by \"speciesId\") from \"SpeciesProfile\"" > /tmp/catalogue.json
python3 prisma/names/fetch_names.py /tmp/catalogue.json /tmp/wikidata-cache
npm run seed:names          # import idempotent dans la base
```
