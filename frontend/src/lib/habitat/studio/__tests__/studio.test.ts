import { execFileSync } from 'node:child_process';
import path from 'node:path';
import de from '../../../../../messages/de.json';
import en from '../../../../../messages/en.json';
import es from '../../../../../messages/es.json';
import fr from '../../../../../messages/fr.json';
import it_ from '../../../../../messages/it.json';
import pt from '../../../../../messages/pt.json';
import { buildChecklist } from '../checklist';
import { DECOR_CATALOG, availableDecor, createDecor, buildScene, clampItem, footprint, overlaps, restingSpot } from '../layout';
import { habitatSpeciesId } from '../match';
import { STUDIO_SPECIES, STUDIO_SPECIES_IDS } from '../catalog';
import { computeSizing, dimensionsFor, fitOf, heatSource, heaterChoice, holdsWater, isAquatic, meetsReference, speciesFitting, startingDimensions } from '../sizing';
import { MAX_ITEMS, fromQuery, newSnapshot, parseSnapshot, toQuery } from '../snapshot';
import { HABITAT_RULES, HABITAT_SPECIES, HABITAT_SPECIES_IDS, getHabitatSpecies } from '../species';
import type { HabitatSpecies } from '../types';

const LOCALES = { fr, en, es, de, it: it_, pt };
const species = (id: string): HabitatSpecies => getHabitatSpecies(id)!;
const SIZES = [
  { width: 30, depth: 20, height: 30 },
  { width: 90, depth: 45, height: 60 },
  { width: 240, depth: 80, height: 120 },
];

describe('données de l’atelier', () => {
  it('sont à jour avec docs/HABITAT-SOURCES.json', () => {
    const script = path.resolve(__dirname, '../../../../../scripts/build-habitat-data.mjs');
    expect(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' })).not.toThrow();
  });

  it.each(HABITAT_SPECIES.map((s) => [s.id, s] as const))('%s : taille, sources et noms', (_id, s) => {
    expect(s.minimum).not.toBeNull();
    expect(s.minimum!.source).toMatch(/^https:\/\//);
    expect(s.sources.length).toBeGreaterThan(0);
    for (const locale of Object.keys(LOCALES)) expect(s.names[locale]).toBeTruthy();
    for (const entry of [...s.furnishings, ...s.warnings]) expect(entry.source).toMatch(/^https:\/\//);
    if (s.recommended) expect(meetsReference(dimensionsFor(s.recommended), s.minimum!)).toBe(true);
  });

  it('chaque code affiché est traduit dans les six langues', () => {
    const codes = new Set(DECOR_CATALOG.map((entry) => entry.code));
    const substrates = new Set<string>();
    for (const s of HABITAT_SPECIES) {
      for (const d of SIZES) {
        const { items, sizing } = buildScene(s, d, HABITAT_RULES);
        items.forEach((item) => codes.add(item.code));
        buildChecklist(s, sizing, HABITAT_RULES, items).forEach((entry) => codes.add(entry.code));
      }
      s.substrate.types.forEach((type) => substrates.add(type));
    }
    for (const [locale, messages] of Object.entries(LOCALES)) {
      const t = messages.habitatStudio as unknown as { items: Record<string, { name: string; why: string }>; substrates: Record<string, string>; warnings: Record<string, Record<string, string>> };
      for (const code of codes) expect([locale, code, Boolean(t.items[code]?.name && t.items[code]?.why)]).toEqual([locale, code, true]);
      for (const type of substrates) expect([locale, type, Boolean(t.substrates[type])]).toEqual([locale, type, true]);
      for (const s of HABITAT_SPECIES) for (const w of s.warnings) expect([locale, s.id, w.code, Boolean(t.warnings[s.id]?.[w.code])]).toEqual([locale, s.id, w.code, true]);
    }
  });
});

describe('calculs selon la taille', () => {
  it('le volume, l’eau et le matériel grandissent avec la cuve', () => {
    const small = computeSizing(species('neon'), { width: 60, depth: 30, height: 36 }, HABITAT_RULES);
    const large = computeSizing(species('neon'), { width: 120, depth: 40, height: 50 }, HABITAT_RULES);
    expect(small.grossLitres).toBeCloseTo(64.8, 1);
    expect(small.netLitres!).toBeLessThan(small.grossLitres);
    expect(large.heaterWatts!.max).toBeGreaterThan(small.heaterWatts!.max);
    expect(large.filterLitresPerHour!.min).toBeGreaterThan(small.filterLitresPerHour!.min);
    expect(large.population!.max).toBeGreaterThanOrEqual(small.population!.max);
  });

  it('un bac marin distingue la filtration du brassage', () => {
    const marine = computeSizing(species('clownfish'), { width: 80, depth: 35, height: 45 }, HABITAT_RULES);
    const { marine_filter_turnover_per_hour: filter, marine_circulation_per_hour: flow } = HABITAT_RULES;
    expect(marine.filterLitresPerHour!.max).toBeCloseTo(marine.netLitres! * filter.max!, -1);
    expect(marine.circulationLitresPerHour!.max).toBeCloseTo(marine.netLitres! * flow.max!, -1);
    expect(marine.circulationLitresPerHour!.max).toBeGreaterThan(marine.filterLitresPerHour!.max);
    expect(computeSizing(species('neon'), { width: 60, depth: 30, height: 36 }, HABITAT_RULES).circulationLitresPerHour).toBeNull();
  });

  it('un terrarium sec n’a ni eau, ni filtre, ni chauffage immergé', () => {
    const s = computeSizing(species('leopard'), { width: 120, depth: 60, height: 60 }, HABITAT_RULES);
    expect([s.waterLevelCm, s.netLitres, s.heaterWatts, s.filterLitresPerHour, s.waterChangeLitres]).toEqual([null, null, null, null, null]);
    expect(s.uvbLengthCm!.max).toBeLessThanOrEqual(120);
  });

  it('le verdict ne parle de taille conseillée que si une source en publie une', () => {
    expect(fitOf(species('leopard'), { width: 60, depth: 45, height: 45 })).toBe('too_small');
    expect(fitOf(species('leopard'), { width: 90, depth: 45, height: 45 })).toBe('minimum');
    expect(fitOf(species('leopard'), { width: 120, depth: 60, height: 60 })).toBe('comfortable');
    expect(species('python').recommended).toBeNull();
    expect(fitOf(species('python'), { width: 200, depth: 80, height: 80 })).toBe('met');
  });

  it('les dimensions proposées au départ respectent toujours le minimum publié', () => {
    for (const s of HABITAT_SPECIES) expect([s.id, meetsReference(startingDimensions(s), s.minimum!)]).toEqual([s.id, true]);
  });

  it('« qui peut vivre ici » n’annonce jamais une espèce à l’étroit', () => {
    for (const d of SIZES) for (const s of speciesFitting(HABITAT_SPECIES, d)) expect(meetsReference(d, s.minimum!)).toBe(true);
    expect(speciesFitting(HABITAT_SPECIES, { width: 10, depth: 10, height: 10 })).toEqual([]);
  });

  it('partage une forte puissance de chauffage entre deux appareils', () => {
    expect(heaterChoice({ min: 26, max: 52, unit: 'W' }).count).toBe(1);
    expect(heaterChoice({ min: 400, max: 700, unit: 'W' }).count).toBeGreaterThan(1);
  });

  it('ne prescrit jamais de lampe chauffante à un hamster', () => {
    expect(heatSource(species('hamster'))).toBeNull();
    expect(heatSource(species('mantis'))).toBe('room');
    expect(heatSource(species('bearded'))).toBe('lamp');
    const { items, sizing } = buildScene(species('hamster'), { width: 100, depth: 50, height: 50 }, HABITAT_RULES);
    const codes = buildChecklist(species('hamster'), sizing, HABITAT_RULES, items).map((entry) => entry.code);
    expect(codes).not.toEqual(expect.arrayContaining(['heat_lamp']));
    expect(codes).toEqual(expect.arrayContaining(['wheel', 'nest_box', 'thermometer']));
  });
});

describe('scène', () => {
  it.each(HABITAT_SPECIES.map((s) => [s.id, s] as const))('%s : chaque élément reste dans la cuve, à toute taille', (_id, s) => {
    for (const d of SIZES) {
      for (const variant of [0, 1, 5]) {
        const { items } = buildScene(s, d, HABITAT_RULES, variant);
        expect(items.length).toBeGreaterThan(0);
        expect(items.length).toBeLessThanOrEqual(MAX_ITEMS);
        expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
        for (const item of items) {
          expect(item.position.every(Number.isFinite) && item.size.every((n) => n > 0)).toBe(true);
          expect(Math.abs(item.position[0])).toBeLessThanOrEqual(d.width / 200 + 1e-6);
          expect(Math.abs(item.position[2])).toBeLessThanOrEqual(d.depth / 200 + 1e-6);
        }
      }
    }
  });

  it('la même variante donne la même scène', () => {
    const d = SIZES[1];
    expect(buildScene(species('betta'), d, HABITAT_RULES, 3)).toEqual(buildScene(species('betta'), d, HABITAT_RULES, 3));
    expect(buildScene(species('betta'), d, HABITAT_RULES, 3)).not.toEqual(buildScene(species('betta'), d, HABITAT_RULES, 4));
  });

  it('dessine la grotte citée par les sources quand rien d’autre n’en tient lieu', () => {
    for (const id of ['dartfrog', 'tarantula']) {
      const one = species(id);
      expect(buildScene(one, startingDimensions(one), HABITAT_RULES).items.some((item) => item.code === 'caves')).toBe(true);
    }
  });

  it('les animaux arboricoles se tiennent sur leurs branches, dans la cuve et sans se superposer', () => {
    const frog = species('treefrog');
    const size = startingDimensions(frog);
    const { items, sizing } = buildScene(frog, size, HABITAT_RULES);
    const spots = [0, 1, 2].map((index) => restingSpot(frog, size, sizing, items, index)!.position);
    for (const [x, y, z] of spots) {
      expect(y).toBeGreaterThan(0.1);
      expect(y).toBeLessThan(size.height / 100);
      expect(Math.abs(x)).toBeLessThan(size.width / 200);
      expect(Math.abs(z)).toBeLessThan(size.depth / 200);
    }
    expect(new Set(spots.map(String)).size).toBe(3);
    // Sans branche, seul le premier a une place à lui.
    expect(restingSpot(frog, size, sizing, [], 1)).toBeNull();
  });

  it('ramène un élément déplacé hors de la cuve et signale deux décors superposés', () => {
    const d = SIZES[1];
    const item = clampItem({ id: 'a', code: 'driftwood', kind: 'driftwood', position: [9, 0, -9], size: [0.3, 0.2, 0.2], rotation: 0, locked: false, custom: true }, d);
    const [w, z] = footprint(item);
    expect(item.position[0] + w / 2).toBeLessThanOrEqual(d.width / 200 + 0.001);
    expect(item.position[2] - z / 2).toBeGreaterThanOrEqual(-d.depth / 200 - 0.001);
    // Une racine s'entremêle avec le reste ; deux pierres au même endroit sont signalées.
    expect(overlaps([item, { ...item, id: 'b' }])).toEqual([]);
    const stone = { ...item, kind: 'rock' as const, code: 'smooth_rocks' };
    expect(overlaps([stone, { ...stone, id: 'b' }]).length).toBe(1);
  });
});

describe('liste de ce qu’il faut', () => {
  it.each(HABITAT_SPECIES.map((s) => [s.id, s] as const))('%s : sans doublon, adaptée au milieu', (_id, s) => {
    const { items, sizing } = buildScene(s, startingDimensions(s), HABITAT_RULES);
    const list = buildChecklist(s, sizing, HABITAT_RULES, items);
    const codes = list.map((entry) => entry.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toContain(isAquatic(s) ? 'tank' : 'terrarium');
    expect(codes.includes('water_test')).toBe(holdsWater(s));
    expect(codes).toContain('vet_contact');
    for (const entry of list) if (entry.quantity) expect(entry.quantity.max).toBeGreaterThanOrEqual(entry.quantity.min);
    for (const furnishing of s.furnishings) expect(codes).toContain(furnishing.code);
  });
});

describe('sauvegarde et lien', () => {
  it('relit ce qu’elle écrit', () => {
    const snapshot = { ...newSnapshot('betta', { width: 60, depth: 30, height: 36 }), variant: 4, checked: ['tank'] };
    expect(parseSnapshot(JSON.parse(JSON.stringify(snapshot)), HABITAT_SPECIES_IDS)).toEqual(snapshot);
    const back = fromQuery(new URLSearchParams(toQuery(snapshot)), HABITAT_SPECIES_IDS);
    expect(back).toEqual({ speciesId: 'betta', dimensions: snapshot.dimensions, variant: 4 });
  });

  it('reprend un projet de l’ancien concepteur : espèce, taille et notes', () => {
    const legacy = { version: 2, profileId: 'marine', dimensions: { width: 90, depth: 45, height: 50 }, variant: 1, animalId: 'a1', notes: 'Bac du salon', checked: ['filter'], items: [] };
    expect(parseSnapshot(legacy, HABITAT_SPECIES_IDS)).toEqual({ version: 3, speciesId: 'clownfish', dimensions: legacy.dimensions, variant: 1, animalId: 'a1', notes: 'Bac du salon', items: null, checked: [] });
  });

  it.each([
    ['une espèce inconnue', { ...newSnapshot('betta', SIZES[0]), speciesId: 'dragon' }],
    ['des dimensions absurdes', { ...newSnapshot('betta', SIZES[0]), dimensions: { width: -1, depth: 20, height: 5000 } }],
    ['un élément inconnu', { ...newSnapshot('betta', SIZES[0]), items: [{ id: 'x', kind: 'script' }] }],
    ['du texte', 'betta'],
    ['rien', null],
  ])('refuse %s', (_label, input) => expect(parseSnapshot(input, HABITAT_SPECIES_IDS)).toBeNull());

  it('un lien partagé ne contient aucune donnée personnelle', () => {
    expect(toQuery({ ...newSnapshot('betta', SIZES[0], 'animal-prive'), notes: 'secret' })).not.toMatch(/prive|secret/);
  });
});

describe('correspondance avec les fiches', () => {
  it('reconnaît le nom scientifique, avec ou sans auteur', () => {
    expect(habitatSpeciesId('Eublepharis macularius')).toBe('leopard');
    expect(habitatSpeciesId('Eublepharis macularius (Blyth, 1854)')).toBe('leopard');
    expect(habitatSpeciesId('Felis catus')).toBeUndefined();
    expect(habitatSpeciesId('')).toBeUndefined();
    expect(habitatSpeciesId('Elaphe guttata guttata (Linnaeus, 1766)')).toBe('corn');
    expect(habitatSpeciesId('Danio rerio de Vos')).toBe('zebrafish');
  });

  it('ni une autre sous-espèce, ni un hybride', () => {
    // Ces noms désignent aujourd'hui d'autres espèces, aux besoins différents.
    for (const other of ['Elaphe guttata emoryi', 'Heterodon nasicus gloydi', 'Carassius auratus gibelio', 'Amphiprion ocellaris × percula', 'Pogona vitticeps x henrylawsoni']) {
      expect(habitatSpeciesId(other)).toBeUndefined();
    }
  });
});

describe('catalogue de composition 3D', () => {
  it('propose des modèles selon l’habitat, sans roue pour un oiseau ni balançoire pour un rongeur', () => {
    const bird = STUDIO_SPECIES.find((s) => s.group === 'bird' && s.layout === 'cage')!;
    const mammal = STUDIO_SPECIES.find((s) => s.group === 'mammal' && s.layout === 'cage')!;
    expect(availableDecor(bird).map((item) => item.kind)).toContain('perch');
    expect(availableDecor(bird).map((item) => item.kind)).not.toContain('wheel');
    expect(availableDecor(mammal).map((item) => item.kind)).toContain('tunnel');
    expect(availableDecor(mammal).map((item) => item.kind)).not.toContain('swing');
  });

  it('relit tous les modèles ajoutés dans le format de projet v3 existant, pour chaque type d’habitat', () => {
    const checked = new Set<number>();
    for (const habitat of STUDIO_SPECIES) {
      const d = startingDimensions(habitat);
      const { items, sizing } = buildScene(habitat, d, HABITAT_RULES);
      for (const entry of availableDecor(habitat)) {
        const item = createDecor(entry, items, habitat, d, sizing);
        const snapshot = { ...newSnapshot(habitat.id, d), items: [item] };
        expect(parseSnapshot(snapshot, STUDIO_SPECIES_IDS)?.items?.[0]).toMatchObject({ id: item.id, kind: entry.kind, custom: true, locked: false });
        checked.add(entry.index);
      }
    }
    expect(DECOR_CATALOG.filter((_entry, index) => !checked.has(index))).toEqual([]);
  });
});
