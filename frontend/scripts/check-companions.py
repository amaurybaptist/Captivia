#!/usr/bin/env python3
"""Thème « Comprendre son animal » et « Qui suis-je ? » : sources et traductions.

  python3 scripts/check-companions.py            hors ligne : traductions à jour, sources complètes
  python3 scripts/check-companions.py --online   rouvre chaque page et y cherche chaque citation, mot pour mot ;
                                                 si tout est retrouvé, note la date et l'empreinte des citations
  python3 scripts/check-companions.py --stamp    après reprise des traductions : les marque à jour

Les tests Jest refusent une citation modifiée depuis le dernier contrôle en ligne et une traduction périmée.
"""
import argparse
import datetime
import hashlib
import importlib.util
import json
import subprocess
import sys
import threading
import time
import urllib.parse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUIZ = ROOT / 'frontend/src/lib/quiz'
SOURCES = {'questions': ROOT / 'docs/QUIZ-SOURCES.json', 'riddles': ROOT / 'docs/QUI-SUIS-JE-SOURCES.json'}
LOCALES = ['en', 'de', 'es', 'it', 'pt']
CACHE = Path('/tmp/captivia-companion-sources')
WAITING = (b'One moment, please', b'Checking your browser')  # pages d'attente servies avec un code 200
PER_HOST = defaultdict(lambda: threading.Semaphore(2))  # deux pages à la fois par site

read = lambda path: json.loads(path.read_text(encoding='utf-8'))
write = lambda path, data: path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
sha = lambda text: hashlib.sha256(text.encode('utf-8')).hexdigest()


def digests():
    """Même recette que check-quiz-content.py pour les questions."""
    bank = read(QUIZ / 'data/companions.json')
    fields = ['animal', 'prompt', 'options', 'explanation', 'didYouKnow']
    questions = [{**{k: q[k] for k in fields}, 'imageCaption': q['animal']} for q in bank]
    riddles = read(QUIZ / 'who-am-i/texts/fr.json')['riddles']
    texts = {key: {'name': r['name'], 'clues': r['clues']} for key, r in riddles.items()}
    return {'questions': sha(json.dumps(questions, ensure_ascii=False, sort_keys=True)),
            'riddles': sha(json.dumps(texts, ensure_ascii=False, sort_keys=True))}


def translations():
    for locale in LOCALES:
        yield 'questions', QUIZ / f'data/translations/{locale}/companions.json'
        yield 'riddles', QUIZ / f'who-am-i/texts/{locale}.json'


def citations(kind):
    """(étiquette, source) dans l'ordre du fichier."""
    for key, entry in read(SOURCES[kind])[kind].items():
        groups = {'': entry['sources']} if kind == 'questions' else entry
        for name, sources in groups.items():
            for source in sources:
                yield f'{key}/{name or source["for"]}', source


def citations_digest(kind):
    return sha('\n'.join(f'{s["url"]}\t{s["quote"]}' for _, s in citations(kind)))


def offline():
    errors = []
    current = digests()
    for kind, path in translations():
        if read(path)['sourceSha256'] != current[kind]:
            errors.append(f'Traduction à reprendre : {path.relative_to(ROOT)}')
    for kind in SOURCES:
        if read(SOURCES[kind])['verified']['sha256'] != citations_digest(kind):
            errors.append(f'Citations modifiées depuis le dernier contrôle en ligne : {SOURCES[kind].name}')
    return errors


def fetch(url):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / sha(url)
    if not path.exists():
        parts = urllib.parse.urlsplit(url)
        target = urllib.parse.urlunsplit(parts._replace(path=urllib.parse.quote(urllib.parse.unquote(parts.path), safe="/:()',_-.")))
        for attempt in range(4):
            with PER_HOST[parts.netloc]:
                done = subprocess.run(['curl', '-sSL', '--compressed', '--max-time', '45', '-A', 'Mozilla/5.0 (compatible; EditorialQuoteCheck/1.0)',
                                       '-w', '%{http_code}', '-o', str(path) + '.part', target], capture_output=True, text=True)
                time.sleep(0.5)
            part = Path(str(path) + '.part')
            waiting = part.exists() and part.stat().st_size < 50_000 and any(word in part.read_bytes() for word in WAITING)
            if done.stdout.strip() == '200' and not waiting:
                part.replace(path)
                break
            time.sleep(5 * (attempt + 1))
        else:
            raise RuntimeError(f'HTTP {done.stdout.strip() or done.stderr.strip()}')
    raw = path.read_bytes()
    if raw.startswith(b'%PDF-'):
        return subprocess.run(['pdftotext', '-raw', str(path), '-'], capture_output=True, text=True, check=True).stdout
    return raw.decode('utf-8', errors='replace')


def online():
    spec = importlib.util.spec_from_file_location('check_quotes', ROOT / 'backend/prisma/enrichment/check_quotes.py')
    checker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(checker)
    errors = []
    for kind, path in SOURCES.items():
        items = list(citations(kind))
        urls = sorted({source['url'] for _, source in items})

        def load(url):
            try:
                return url, checker.norm(fetch(url)), None
            except Exception as error:  # page signalée plus bas, avec chaque citation concernée
                return url, None, str(error)

        with ThreadPoolExecutor(12) as pool:
            pages = {url: (page, error) for url, page, error in pool.map(load, urls)}
        failed = 0
        for label, source in items:
            page, error = pages[source['url']]
            if page is None or checker.score(source['quote'], page)[0] < 1:
                failed += 1
                errors.append(f'{label} : {error or "citation absente"} — {source["url"]}')
        print(f'{path.name} : {len(items) - failed}/{len(items)} citations retrouvées, {len(urls)} pages')
        if not failed:
            data = read(path)
            data['verified'] = {'date': datetime.date.today().isoformat(), 'sha256': citations_digest(kind)}
            write(path, data)
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--online', action='store_true')
    parser.add_argument('--stamp', action='store_true')
    args = parser.parse_args()
    if args.stamp:
        current = digests()
        for kind, path in translations():
            data = read(path)
            data['sourceSha256'] = current[kind]
            write(path, data)
    errors = (online() if args.online else []) + offline()
    print('\n'.join(errors) or 'Sources et traductions à jour.')
    return bool(errors)


if __name__ == '__main__':
    sys.exit(main())
