#!/usr/bin/env python3
"""Extrait les animaleries d'un PBF public Geofabrik : python scripts/import-petshop-directory.py PBF AAAA-MM-JJ.
Une actualisation manuelle suffit. Aucune API de géocodage/Overpass à l'exécution.
"""
import argparse
import importlib.util
import json
from pathlib import Path

import osmium as osm

# Réutilise les validateurs du premier annuaire : même règle de sécurité des liens et coordonnées.
spec = importlib.util.spec_from_file_location('vet_import', Path(__file__).with_name('import-vet-directory.py'))
vet_import = importlib.util.module_from_spec(spec)
spec.loader.exec_module(vet_import)
first = vet_import.first
clean_url = vet_import.clean_url
clean_email = vet_import.clean_email
clean_phone = vet_import.clean_phone
centre = vet_import.centre

OUT = Path(__file__).resolve().parents[1] / 'public/data/belgium-petshops.json'
SHOP_TYPES = ('pet', 'pet_food', 'aquarium')


def extract(pbf):
    records, way_ids, way_nodes, coords = {}, set(), {}, {}
    for item in osm.FileProcessor(pbf).with_filter(osm.filter.TagFilter(*(('shop', value) for value in SHOP_TYPES))):
        tags = dict(item.tags)
        if tags.get('disused') == 'yes' or tags.get('abandoned') == 'yes':
            continue
        shop = {
            'id': f'{item.type_str()}{item.id}',
            'name': first(tags, 'name', 'operator', 'brand'),
            'street': first(tags, 'addr:street'),
            'number': first(tags, 'addr:housenumber'),
            'postcode': first(tags, 'addr:postcode'),
            'city': first(tags, 'addr:city', 'addr:place'),
            'phone': clean_phone(first(tags, 'contact:phone', 'phone', 'contact:mobile', 'mobile')),
            'website': clean_url(first(tags, 'contact:website', 'website', 'url')),
            'email': clean_email(first(tags, 'contact:email', 'email')),
            'hours': first(tags, 'opening_hours'),
        }
        if item.is_node():
            if not item.location.valid():
                continue
            shop['point'] = [round(item.location.lat, 6), round(item.location.lon, 6)]
            members = []
        elif item.is_way():
            way_ids.add(item.id)
            members = [item.id]
        elif item.is_relation():
            members = [member.ref for member in item.members if member.type == 'w' and member.role in ('outer', '')]
            way_ids.update(members)
        else:
            continue
        records[shop['id']] = (shop, members)
    needed_nodes = set()
    for way in osm.FileProcessor(pbf, osm.osm.WAY).with_filter(osm.filter.IdFilter(way_ids)):
        if way.id in way_ids:
            refs = list(dict.fromkeys(n.ref for n in way.nodes))
            way_nodes[way.id] = refs
            needed_nodes.update(refs)
    for node in osm.FileProcessor(pbf, osm.osm.NODE).with_filter(osm.filter.IdFilter(needed_nodes)):
        if node.id in needed_nodes and node.location.valid():
            coords[node.id] = (node.location.lat, node.location.lon)
    result = []
    for shop, members in records.values():
        point = shop.get('point') or centre([coords[n] for w in members for n in way_nodes.get(w, []) if n in coords])
        if point:
            shop['point'] = point
            result.append({k: v for k, v in shop.items() if v is not None})
    return sorted(result, key=lambda shop: shop['id'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf')
    parser.add_argument('date')
    args = parser.parse_args()
    shops = extract(args.pbf)
    if len(shops) < 300:
        raise ValueError(f'Extrait incomplet : {len(shops)} commerces')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({'date': args.date, 'entries': shops}, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'{len(shops)} commerces, {sum(bool(shop.get("hours")) for shop in shops)} avec horaires')


if __name__ == '__main__':
    main()
