#!/usr/bin/env python3
"""Extrait localement les cabinets d'un PBF public Geofabrik et les localités de GeoNames.
Usage : python -m pip install osmium ; python scripts/import-vet-directory.py PBF BE.zip YYYY-MM-DD
Aucun accès aux API publiques de géocodage/Overpass ; les deux bases restent séparées.
"""
import argparse
import csv
import json
import re
from pathlib import Path
from statistics import mean
from urllib.parse import urlsplit
from zipfile import ZipFile

import osmium as osm

OUT = Path(__file__).resolve().parents[1] / 'src/content/vets'


def first(tags, *keys):
    return next((tags[k].strip() for k in keys if tags.get(k, '').strip()), None)


def clean_url(value):
    if not value:
        return None
    if value.startswith('www.'):
        value = 'https://' + value
    try:
        parts = urlsplit(value)
        if parts.scheme in ('http', 'https') and parts.hostname and not parts.username and not parts.password and not re.search(r'[\s<>]', value):
            return value
    except ValueError:
        pass
    return None


def clean_phone(value):
    if not value:
        return None
    value = value.split(';')[0].strip()
    if re.fullmatch(r'\+?[\d ()./-]{6,32}', value) and 6 <= len(re.sub(r'\D', '', value)) <= 16:
        return value
    return None


def clean_email(value):
    if value and re.fullmatch(r'[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', value):
        return value
    return None


def centre(points):
    return [round(mean(p[i] for p in points), 6) for i in range(2)] if points else None


def extract(pbf):
    records, way_ids, way_nodes, coords = {}, set(), {}, {}
    for item in osm.FileProcessor(pbf).with_filter(osm.filter.TagFilter(('amenity', 'veterinary'))):
        kind = item.type_str()
        tags = dict(item.tags)
        name = first(tags, 'name', 'operator', 'brand')
        info = {
            'id': f'{kind}{item.id}',
            'name': name,
            'street': first(tags, 'addr:street'),
            'number': first(tags, 'addr:housenumber'),
            'postcode': first(tags, 'addr:postcode'),
            'city': first(tags, 'addr:city', 'addr:place'),
            'phone': clean_phone(first(tags, 'contact:phone', 'phone', 'contact:mobile', 'mobile')),
            'website': clean_url(first(tags, 'contact:website', 'website', 'url')),
            'email': clean_email(first(tags, 'contact:email', 'email')),
            'nac': any(tags.get(k) == 'yes' for k in ('veterinary:exotic', 'veterinary:reptile', 'veterinary:exotic_animals')),
        }
        if item.is_node():
            if not item.location.valid():
                continue
            info['point'] = [round(item.location.lat, 6), round(item.location.lon, 6)]
            members = []
        elif item.is_way():
            way_ids.add(item.id)
            members = [item.id]
        elif item.is_relation():
            members = [m.ref for m in item.members if m.type == 'w' and m.role in ('outer', '')]
            way_ids.update(members)
        else:
            continue
        records[info['id']] = (info, members)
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
    for info, members in records.values():
        point = info.get('point') or centre([coords[n] for w in members for n in way_nodes.get(w, []) if n in coords])
        if point:
            info['point'] = point
            result.append({k: v for k, v in info.items() if v is not None and v is not False})
    return sorted(result, key=lambda x: x['id'])


def localities(archive):
    with ZipFile(archive) as source, source.open('BE.txt') as file:
        rows = csv.reader((line.decode('utf-8') for line in file), delimiter='\t')
        return sorted([{'postcode': r[1], 'name': r[2], 'region': r[3], 'point': [float(r[9]), float(r[10])]} for r in rows if r[0] == 'BE' and r[9] and r[10]], key=lambda x: (x['postcode'], x['name']))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf')
    parser.add_argument('postal_zip')
    parser.add_argument('date')
    args = parser.parse_args()
    vets = extract(args.pbf)
    if len(vets) < 400:
        raise ValueError(f'Extrait vétérinaire incomplet : {len(vets)}')
    places = localities(args.postal_zip)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, entries in [('belgium-vets', vets), ('belgium-localities', places)]:
        path = OUT / (name + '.json')
        path.write_text(json.dumps({'date': args.date, 'entries': entries}, ensure_ascii=False, separators=(',', ':')) + '\n')
        print(f'{name}: {len(entries)}')


if __name__ == '__main__':
    main()
