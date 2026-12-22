#!/usr/bin/env python3
"""Contrôle de couverture d'un lot : chaque champ rempli de out/<LOT>.json a une citation dans
verify/<LOT>.json (même chemin de champ), sur une page aussi listée dans les sources de la section.
Complète check_quotes.py, qui vérifie que la citation figure bien dans la page.
Usage : python3 check_lot.py J001 [J002 ...] ; code 1 à la première anomalie."""
import json, os, re, sys
BASE = os.path.dirname(os.path.abspath(__file__))
SECTIONS = ('feeding', 'habitat', 'behavior', 'health')
ENUMS = {
    'habitat.habitatType': {'libre', 'cage', 'terrarium', 'aquarium', 'enclos', 'volière'},
    'habitat.costEstimate': {'faible', 'moyen', 'élevé'},
    'behavior.sociability': {'solitaire', 'grégaire', 'semi-grégaire'},
    'behavior.difficultyLevel': {'débutant', 'intermédiaire', 'expert'},
    'feeding.mealFrequency': {'daily', 'every_2_days', 'weekly', 'variable'},
}
FORUMS = re.compile(r'reddit|forum|facebook|quora|amazon\.|ebay|wikipedia\.org', re.I)
MAX = {'recommendedFoods.name': 200, 'recommendedFoods.frequency': 150, 'recommendedFoods.notes': 300,
       'foodsToAvoid.name': 200, 'foodsToAvoid.reason': 300, 'diseases.name': 150, 'diseases.symptoms': 400,
       'diseases.prevention': 400, 'diseases.whenToConsult': 300, 'minSpaceSize': 400}


def leaves(section, value):
    """Champs à prouver : un par champ simple, un par élément de liste."""
    for name, v in value.items():
        if name == 'sources' or v in (None, '', []):
            continue
        if isinstance(v, list):
            for i in range(len(v)):
                yield f'{section}.{name}[{i}]'
        else:
            yield f'{section}.{name}'


def texts(value):
    for name, v in value.items():
        if name == 'sources':
            continue
        if isinstance(v, str):
            yield name, v
        elif isinstance(v, list):
            for o in v:
                for k, x in o.items():
                    if isinstance(x, str):
                        yield f'{name}.{k}', x


def check(entries, proofs):
    errors = []
    by_id = {p['speciesId']: p.get('evidence', []) for p in proofs}
    for e in entries:
        sid = e['speciesId']
        evidence = by_id.get(sid, [])
        for section in SECTIONS:
            value = e.get(section)
            if not value:
                continue
            urls = {s.get('url') for s in value.get('sources', [])}
            if not urls:
                errors.append(f'[{sid}] {section} : aucune source')
            for u in urls:
                if not re.match(r'^https://[^\s/]+\.[^\s/]+/\S+$', u or '') or FORUMS.search(u):
                    errors.append(f'[{sid}] {section} : source refusée {u}')
            for field in leaves(section, value):
                found = [x for x in evidence if x['field'] == field or x['field'].startswith(field + '.')]
                if not found:
                    errors.append(f'[{sid}] {field} : aucune citation')
                for x in found:
                    if x['url'] not in urls:
                        errors.append(f"[{sid}] {field} : page citée absente des sources ({x['url']})")
            for name, text in texts(value):
                if len(text) > MAX.get(name, 800):
                    errors.append(f'[{sid}] {section}.{name} : trop long ({len(text)})')
                if '!' in text or re.search(r'soigne|guéri', text, re.I):
                    errors.append(f'[{sid}] {section}.{name} : mot ou signe interdit')
            for path, allowed in ENUMS.items():
                sec, name = path.split('.')
                if sec == section and value.get(name) and value[name] not in allowed:
                    errors.append(f'[{sid}] {path} : valeur « {value[name]} »')
            if section == 'feeding' and (len(value.get('recommendedFoods') or []) < 2 or not value.get('dietType') or not value.get('mealFrequency')):
                errors.append(f'[{sid}] feeding : régime, fréquence et deux aliments exigés')
            if section == 'behavior' and not (value.get('generalBehavior') and value.get('sociability')):
                errors.append(f'[{sid}] behavior : comportement et sociabilité exigés')
            if section == 'habitat' and (value.get('tempMin') is None) != (value.get('tempMax') is None):
                errors.append(f'[{sid}] habitat : plage de température incomplète')
    return errors


if __name__ == '__main__':
    failed = False
    for lot in sys.argv[1:]:
        out = json.load(open(f'{BASE}/out/{lot}.json', encoding='utf-8'))
        proofs = json.load(open(f'{BASE}/verify/{lot}.json', encoding='utf-8'))
        errors = check(out, proofs)
        print(lot, f'{len(out)} fiches,', f'{len(errors)} anomalie(s)' if errors else 'complet')
        for x in errors:
            print('  ', x)
        failed |= bool(errors)
    sys.exit(1 if failed else 0)
