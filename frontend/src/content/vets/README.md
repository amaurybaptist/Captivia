# Annuaire vétérinaire – Belgique

- `belgium-vets.json` : 851 objets `amenity=veterinary` du fichier public [Geofabrik Belgique](https://download.geofabrik.de/europe/belgium.html), import du 26/12/2026. **© contributeurs OpenStreetMap**, base dérivée publiée sous la [licence ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), indépendamment de la licence du code. [Attribution et droits](https://www.openstreetmap.org/copyright). Aucun nom d'utilisateur OSM, identifiant de contributeur ni historique. Les coordonnées professionnelles, lorsqu'elles sont renseignées, ne sont pas garanties à jour.
- `belgium-localities.json` : 2 785 entrées du fichier postal [GeoNames BE.zip](https://download.geonames.org/export/zip/BE.zip), téléchargé le 26/12/2026. [GeoNames](https://www.geonames.org/export/zip/) – CC BY 3.0. Les deux bases sont distribuées séparément.
- `verified-belgium.json` : quelques coordonnées de cabinets de la région d'Andenne consultées sur les sites des cabinets le 26/12/2026. Une fiche qui correspond à un objet OSM en conserve l'identifiant ; sinon, son point sert uniquement à rechercher la localité, pas à situer précisément le cabinet. Les liens sources et la date figurent dans les fiches. Aucune disponibilité réelle ni agrément n'est déduit.

Actualisation manuelle, sans appel aux API publiques de géocodage/Overpass et sans coût par recherche :

```sh
# Depuis frontend/, après téléchargement des deux fichiers sources publics ci-dessus
python -m pip install osmium
python scripts/import-vet-directory.py belgium-latest.osm.pbf BE.zip AAAA-MM-JJ
```

Contrôler les résultats locaux, les doublons, les liens, l'attribution et le poids des données avant une livraison groupée. Les données ne couvrent pas tous les cabinets ; un lien de recherche externe complète l'annuaire. Pas de capture, d'aspiration de Google Maps ou de réservation intégrée. Les données ouvertes sont interrogeables sur l'appareil, y compris dans l'export mobile.
