import { createTranslator } from 'use-intl/core';
import de from '../../../../../messages/de.json';
import en from '../../../../../messages/en.json';
import es from '../../../../../messages/es.json';
import fr from '../../../../../messages/fr.json';
import it_ from '../../../../../messages/it.json';
import pt from '../../../../../messages/pt.json';
import { CATALOG_SPECIES, STUDIO_SPECIES, STUDIO_SPECIES_IDS, getStudioSpecies } from '../catalog';
import { buildChecklist } from '../checklist';
import { buildScene, restingSpot } from '../layout';
import { habitatSpeciesId, studioSpeciesId } from '../match';
import { drawnAnimals, fitOf, isOpenAir, maxSide, meetsReference, startingDimensions } from '../sizing';
import { fromQuery, newSnapshot, parseSnapshot, toQuery } from '../snapshot';
import { HABITAT_RULES, habitatSpeciesName } from '../species';

const LOCALES = { fr, en, es, de, it: it_, pt };
const get = (id: string) => getStudioSpecies(id)!;

describe('catalogue de l’atelier', () => {
  it('couvre tous les types d’habitat, sans doublon', () => {
    expect(STUDIO_SPECIES.length).toBeGreaterThan(200);
    expect(STUDIO_SPECIES_IDS.size).toBe(STUDIO_SPECIES.length);
    expect(new Set(STUDIO_SPECIES.map((s) => s.scientificName)).size).toBe(STUDIO_SPECIES.length);
    const layouts = new Set(CATALOG_SPECIES.map((s) => s.layout));
    for (const layout of ['freshwater', 'terrestrial', 'arboreal', 'cage', 'aviary', 'enclosure', 'pond']) expect(layouts).toContain(layout);
  });

  it.each(CATALOG_SPECIES.map((s) => [s.id, s] as const))('%s : scène, liste, projet et lien', (_id, s) => {
    // Une taille ne s'affiche qu'avec sa source.
    if (s.minimum) expect(s.minimum.source).toMatch(/^https:\/\//);
    for (const locale of Object.keys(LOCALES)) expect(habitatSpeciesName(s, locale)).toBeTruthy();
    expect(s.names.fr).toBeTruthy();

    const d = startingDimensions(s);
    if (s.minimum) expect(meetsReference(d, s.minimum)).toBe(true);
    else expect(fitOf(s, d)).toBe('unknown');
    for (const side of ['width', 'depth', 'height'] as const) expect(d[side]).toBeLessThanOrEqual(maxSide(s, side));

    const { items, sizing } = buildScene(s, d, HABITAT_RULES);
    for (const item of items) for (const n of [...item.position, ...item.size, item.rotation]) expect(Number.isFinite(n)).toBe(true);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);

    const list = buildChecklist(s, sizing, HABITAT_RULES, items);
    expect(list.length).toBeGreaterThan(1);
    expect(new Set(list.map((entry) => entry.code)).size).toBe(list.length);
    for (const messages of Object.values(LOCALES)) {
      const t = messages.habitatStudio as unknown as { items: Record<string, { name: string; why: string }>; layouts: Record<string, string>; substrates: Record<string, string> };
      expect(t.layouts[s.layout]).toBeTruthy();
      for (const { code } of [...list, ...items]) expect([code, Boolean(t.items[code]?.name && t.items[code]?.why)]).toEqual([code, true]);
      for (const type of s.substrate.types) expect([type, Boolean(t.substrates[type])]).toEqual([type, true]);
    }

    const count = drawnAnimals(s, sizing);
    expect(count).toBeGreaterThanOrEqual(1);
    expect(count).toBeLessThanOrEqual(12);
    if (isOpenAir(s)) {
      expect(restingSpot(s, d, sizing, items, 0)).not.toBeNull();
      for (let i = 0; i < count; i += 1) {
        const spot = restingSpot(s, d, sizing, items, i);
        if (!spot) continue;
        expect(Math.abs(spot.position[0])).toBeLessThanOrEqual(d.width / 200);
        expect(Math.abs(spot.position[2])).toBeLessThanOrEqual(d.depth / 200);
      }
    }

    const snapshot = { ...newSnapshot(s.id, d), items };
    const saved = parseSnapshot(JSON.parse(JSON.stringify(snapshot)), STUDIO_SPECIES_IDS);
    expect(saved?.speciesId).toBe(s.id);
    expect(saved?.dimensions).toEqual(d);
    expect(saved?.items).toHaveLength(items.length);
    expect(fromQuery(new URLSearchParams(toQuery(snapshot)), STUDIO_SPECIES_IDS)).toMatchObject({ speciesId: s.id, dimensions: d });
  });

  it('un animal de ferme ou de compagnie courant a un nom dans chaque langue', () => {
    for (const id of ['bos_taurus', 'capra_aegagrus_hircus', 'cavia_porcellus', 'oryctolagus_cuniculus', 'gallus_gallus_domesticus', 'melopsittacus_undulatus', 'equus_caballus']) {
      for (const locale of Object.keys(LOCALES)) expect([id, locale, Boolean(get(id).names[locale])]).toEqual([id, locale, true]);
    }
  });

  it('un effectif non publié n’est jamais annoncé', () => {
    const cavy = get('cavia_porcellus');
    const { sizing } = buildScene(cavy, startingDimensions(cavy), HABITAT_RULES);
    expect(cavy.minimum!.forCount).toBe(0);
    expect(sizing.population).toBeNull();
  });

  it('une surface par animal borne le nombre d’animaux', () => {
    const goose = get('anser_anser_domesticus');
    const d = startingDimensions(goose);
    const { sizing } = buildScene(goose, d, HABITAT_RULES);
    expect(sizing.population!.max).toBeLessThanOrEqual(Math.floor((d.width * d.depth) / goose.extraPerAnimal!.floorCm2!));
  });

  it('en plein air, ni cuve ni meuble ; un bassin n’a pas de couvercle', () => {
    for (const s of CATALOG_SPECIES.filter((entry) => isOpenAir(entry) || entry.layout === 'pond')) {
      const { items, sizing } = buildScene(s, startingDimensions(s), HABITAT_RULES);
      const codes = buildChecklist(s, sizing, HABITAT_RULES, items).map((entry) => entry.code);
      for (const code of ['tank', 'terrarium', 'furniture', 'lid']) expect([s.id, codes]).not.toEqual([s.id, expect.arrayContaining([code])]);
    }
  });

  it('le nom latin mène d’abord à l’espèce détaillée, sinon au catalogue', () => {
    expect(studioSpeciesId('Eublepharis macularius')).toBe(habitatSpeciesId('Eublepharis macularius'));
    expect(habitatSpeciesId('Cavia porcellus')).toBeUndefined();
    expect(studioSpeciesId('Cavia porcellus')).toBe('cavia_porcellus');
    expect(studioSpeciesId('Panthera leo')).toBeUndefined();
  });

  it('la phrase de taille reste juste avec ou sans effectif publié', () => {
    for (const [locale, messages] of Object.entries(LOCALES)) {
      const t = createTranslator({ locale, messages: messages as never, namespace: 'habitatStudio.fit' as never }) as unknown as (key: string, values: Record<string, string | number>) => string;
      for (const count of [0, 1, 4]) {
        const text = t('tooSmallDetail', { size: '10 m²', count });
        expect(text).toMatch(/10 m²/);
        expect(text).not.toMatch(/ {2}| \./);
      }
    }
  });
});
