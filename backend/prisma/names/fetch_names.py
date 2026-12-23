#!/usr/bin/env python3
"""Construit ../species-names.json à partir de Wikidata (CC0). Mode d'emploi : README.md."""
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = "CatalogLabels/1.0 (offline data build)"
LOCALES = ["en", "es", "de", "it", "pt"]
ALL = "'fr','en','es','de','it','pt'"
SITES = ",".join(f"<https://{l}.wikipedia.org/>" for l in ["fr", *LOCALES])


def fold(text):
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def chunks(values, size):
    for i in range(0, len(values), size):
        yield values[i : i + size]


class Client:
    def __init__(self, cache):
        self.cache = cache
        os.makedirs(cache, exist_ok=True)

    def get(self, key, args):
        path = os.path.join(self.cache, hashlib.sha1(key.encode()).hexdigest())
        if os.path.exists(path):
            return open(path, encoding="utf-8").read()
        for attempt in range(12):
            run = subprocess.run(
                ["curl", "-sL", "-m", "70", "-A", AGENT, "-w", "\n%{http_code}", *args],
                capture_output=True, text=True,
            )
            body, _, code = run.stdout.rpartition("\n")
            if code == "200":
                open(path, "w", encoding="utf-8").write(body)
                time.sleep(1.5)
                return body
            time.sleep(3 * (attempt + 1))
        raise SystemExit(f"Réponse {code} répétée, abandon")

    def sparql(self, query):
        body = self.get(query, [
            "-G", "https://query.wikidata.org/sparql",
            "-H", "Accept: application/sparql-results+json",
            "--data-urlencode", "query=" + query,
        ])
        return json.loads(body)["results"]["bindings"]

    def article_text(self, url):
        body = self.get("article " + url, [url])
        return " ".join(html.unescape(re.sub(r"<[^>]+>", "", body)).split())


def qid(value):
    return value.rsplit("/", 1)[1]


def article_url(url):
    base, _, title = url.partition("/wiki/")
    return base + "/wiki/" + urllib.parse.quote(urllib.parse.unquote(title), safe="/:()',_-.!*")


def resolve_items(client, catalogue, overrides):
    """Élément Wikidata de chaque fiche : relecture, source de la fiche, sinon nom scientifique."""
    articles = sorted({x["src"] for x in catalogue if x["src"] and ".wikipedia.org/wiki/" in x["src"]})
    by_article = {}
    for part in chunks(articles, 80):
        encoded = {article_url(u): u for u in part}
        rows = client.sparql(
            "PREFIX schema: <http://schema.org/> SELECT ?a ?i WHERE { VALUES ?a { "
            + " ".join(f"<{u}>" for u in encoded) + " } ?a schema:about ?i }")
        for row in rows:
            by_article[encoded[row["a"]["value"]]] = qid(row["i"]["value"])
    by_latin = {}
    for part in chunks(sorted({x["latin"] for x in catalogue}), 80):
        rows = client.sparql(
            "SELECT ?n ?i WHERE { VALUES ?n { "
            + " ".join(json.dumps(n, ensure_ascii=False) for n in part) + " } ?i wdt:P225 ?n }")
        for row in rows:
            by_latin.setdefault(row["n"]["value"], qid(row["i"]["value"]))
    items = {}
    for x in catalogue:
        key, src = str(x["id"]), x["src"] or ""
        if key in overrides:
            item = overrides[key]
        elif "wikidata.org" in src:
            item = qid(src)
        else:
            item = by_article.get(src) or by_latin.get(x["latin"])
        if item:
            items[x["id"]] = item
    return items


def load_items(client, items):
    found = {}
    for part in chunks(sorted(set(items), key=lambda q: int(q[1:])), 60):
        rows = client.sparql(
            "PREFIX schema: <http://schema.org/> SELECT ?i ?k ?v WHERE { VALUES ?i { "
            + " ".join("wd:" + q for q in part) + " }"
            f' {{ ?i rdfs:label ?v BIND("label" AS ?k) FILTER(LANG(?v) IN ({ALL})) }}'
            f' UNION {{ ?i skos:altLabel ?v BIND("alias" AS ?k) FILTER(LANG(?v) IN ({ALL})) }}'
            f' UNION {{ ?i wdt:P1843 ?v BIND("common" AS ?k) FILTER(LANG(?v) IN ({ALL})) }}'
            ' UNION { ?i wdt:P225 ?v BIND("latin" AS ?k) }'
            ' UNION { ?s schema:about ?i ; schema:isPartOf ?p ; schema:name ?v BIND("page" AS ?k)'
            f" FILTER(?p IN ({SITES})) }} }}")
        for row in rows:
            entry = found.setdefault(qid(row["i"]["value"]), {})
            kind, value = row["k"]["value"], row["v"]
            lang = value.get("xml:lang", "")
            entry.setdefault(kind, {}).setdefault(lang, []).append(value["value"])
    return found


GENERA = set(
    "psalidodon geochelone elaphe bufo pelodryas erythrura neophema puntius trichogaster colisa eutamias "
    "hydrochoeris tliltocatl gromphadorrhina dryophytes zhangixalus microgeophagus lissachatina hoplisoma "
    "danio ovis equus cavia carassius".split())


def is_latin(name, genera):
    words = fold(name).split()
    if not words:
        return True
    return len(words) in (2, 3) and words[0] in genera or len(words) == 1 and words[0] in genera


def candidates(entry, locale, genera):
    out = {}
    for kind in ("label", "page", "common"):
        for value in entry.get(kind, {}).get(locale, []):
            value = re.sub(r"\s*\([^)]*\)\s*$", "", value).strip()
            if value and kind not in out and not is_latin(value, genera):
                out[kind] = value
    return out


def pick(entry, french, latin, locale):
    genera = GENERA | {fold(n).split()[0] for n in [latin, *entry.get("latin", {}).get("", [])] if fold(n)}
    # Un binôme latin vaut pour l'espèce ; « Boa », « Python » ou « Iguana » restent des noms courants.
    found = candidates(entry, locale, genera)
    label, page = found.get("label"), found.get("page")
    if not found:
        return None
    if locale == "en":
        # « Nun » ou « King » ne disent rien seuls : l'article précise « Nun pigeon ».
        name = page if page and label and fold(page).startswith(fold(label)) else label or page or found.get("common")
    else:
        name = page or label or found.get("common")
    if not page:
        same_as_french = fold(name) in {fold(french), *map(fold, entry.get("label", {}).get("fr", []))}
        english = {fold(v) for v in candidates(entry, "en", genera).values()}
        if same_as_french and (locale == "en" or fold(name) not in english):
            return None
    if len(name) > 60 or re.search(r"[;/]", name):
        return None
    return name


# Noms communs écrits avec des capitales dans certaines sources : « Gato Pescador ».
COMMON_WORDS = set(
    "Mora Marginada Roquera Ocelado Jaspeado Toro Toco Crestada Europeo Roja Pescador Alpino Chino Cichlid "
    "Gecko Turtle Lizard Sparrow Waxbill Tarsier Kingsnake Ratsnake Parrot Glass Frog Giant Day Smooth Snake "
    "Stick Insect Lyretail Doméstico".split())


def tidy(name, species=False):
    words = name.replace("’", "'").split()
    if species:
        words = [w.lower() if w in COMMON_WORDS else w for w in words]
    name = " ".join(words)
    return name[:1].upper() + name[1:]


def main():
    catalogue = json.load(open(sys.argv[1], encoding="utf-8"))
    client = Client(sys.argv[2])
    review = json.load(open(os.path.join(HERE, "review.json"), encoding="utf-8"))
    source = open(os.path.join(HERE, "../../src/species/retired-species.ts"), encoding="utf-8").read()
    retired = {int(found) for found in re.findall(r"^  (\d+): \{ keptId", source, re.M)}
    catalogue = [x for x in catalogue if x["id"] not in retired]
    items = resolve_items(client, catalogue, review["items"])
    entries = load_items(client, items.values())
    rows, warnings = [], []
    for x in catalogue:
        key, item = str(x["id"]), items.get(x["id"])
        entry = entries.get(item, {}) if item else {}
        chosen, articles = review["names"].get(key, {}), review["articles"].get(key, {})
        names, sources = {}, {}
        for locale in LOCALES:
            if locale in articles:
                name, url = articles[locale]
                if fold(name) not in fold(client.article_text(url)):
                    warnings.append(f"{key} {locale} : « {name} » absent de {url}")
                    continue
                names[locale], sources[locale] = tidy(name), url
            elif locale in chosen:
                if chosen[locale] is None:
                    continue
                known = {fold(re.sub(r"\s*\([^)]*\)\s*$", "", v)) for k in ("label", "alias", "common", "page")
                         for v in entry.get(k, {}).get(locale, [])}
                if fold(chosen[locale]) not in known:
                    warnings.append(f"{key} {locale} : « {chosen[locale]} » absent de {item}")
                    continue
                names[locale] = tidy(chosen[locale], x["id"] < 2_000_000_001)
            else:
                name = pick(entry, x["fr"], x["latin"], locale)
                if name:
                    names[locale] = tidy(name, x["id"] < 2_000_000_001)
        if names:
            row = {"speciesId": x["id"], "names": names}
            if item:
                row["sourceUrl"] = f"https://www.wikidata.org/wiki/{item}"
            if sources:
                row["sources"] = sources
            rows.append(row)
    with open(os.path.join(HERE, "..", "species-names.json"), "w", encoding="utf-8") as out:
        out.write('{\n "licence": "Wikidata, CC0 1.0. Relecture : prisma/names/review.json",\n "species": [\n')
        out.write(",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows))
        out.write("\n ]\n}\n")
    print(f"{len(rows)} fiches nommées sur {len(catalogue)}")
    for locale in LOCALES:
        print(locale, sum(locale in r["names"] for r in rows))
    print("\n".join(warnings))


if __name__ == "__main__":
    main()
