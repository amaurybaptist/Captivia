import sources from '../../../../../../docs/HABITAT-SOURCES.json';
import data from '@/content/habitat/readings.json';
import type { Reading } from '../api';
import { MAX_READINGS, loadReadings } from '../api';
import { identityOf } from '../identity';
import { METRICS, assess, boundsAt, fieldsFor, formatRangeText, formatReading, habitatProfile, parseReading, rangeFor, type SourcedRange } from '../metrics';
import { inPeriod, latestOf, periodStart, seriesOf } from '../series';

const NOON = new Date(2026, 9, 1, 12);
const NIGHT = new Date(2026, 9, 1, 23);
const DAWN = new Date(2026, 9, 1, 8);
const profile = (name: string | null, cls: string | null) => habitatProfile(name, cls)!;

describe('plages comparées aux relevés', () => {
  interface Evidence { url: string; quote: string; converted?: string }
  const species = sources.species as unknown as Array<{ id: string; water?: { evidence?: Evidence | Evidence[] }; air?: { evidence?: Evidence | Evidence[] } }>;
  const entries = Object.entries(data.species as unknown as Record<string, Record<'water' | 'air', Record<string, (SourcedRange & { tolerated?: SourcedRange }) | null> | undefined>>).flatMap(([id, needs]) =>
    (['water', 'air'] as const).flatMap((part) =>
      Object.entries(needs[part] ?? {}).flatMap(([name, range]) => (range ? [[`${id} ${part}.${name}`, id, part, range] as const, ...(range.tolerated ? [[`${id} ${part}.${name} (toléré)`, id, part, range.tolerated] as const] : [])] : [])),
    ),
  );

  it.each(entries)('%s : chaque borne est écrite par une page citée', (_label, id, part, range) => {
    const own = [species.find((s) => s.id === id)![part]!.evidence!].flat();
    const quotes = own.filter((e) => range.sources.includes(e.url)).map((e) => (/°\s?C/.test(e.quote) ? e.quote : `${e.quote} ${e.converted ?? ''}`).replace(/(\d+)(?:[-–](\d+))?\s?°\s?F/g, (_, a, b) => [a, b].filter(Boolean).map((f) => Math.round(((f - 32) * 5) / 9)).join(' ')));
    expect(range.sources.length).toBeGreaterThan(0);
    for (const bound of [range.min, range.max]) {
      if (bound === null) continue;
      const found = quotes.some((quote) => (quote.match(/\d+(?:\.\d+)?/g) ?? []).some((n) => Number(n) === bound) || (bound === 0 && /zero/i.test(quote)));
      expect([bound, found]).toEqual([bound, true]);
    }
  });
});

describe('habitatProfile', () => {
  it('l’espèce connue établit le type d’habitat', () => {
    expect(profile('Betta splendens Regan, 1910', 'Actinopterygii')).toMatchObject({ speciesId: 'betta', kind: 'freshwater', certain: true });
    expect(profile('Amphiprion ocellaris', 'Actinopterygii')).toMatchObject({ kind: 'marine', certain: true });
    expect(profile('Sternotherus odoratus', 'Testudines')).toMatchObject({ kind: 'aquaterrarium', certain: true, hotspot: true });
    expect(profile('Eublepharis macularius', 'Squamata')).toMatchObject({ kind: 'terrarium', hotspot: true });
  });

  it('sinon la classe propose un type, que l’on peut changer', () => {
    expect(profile('Zebrasoma flavescens', 'Actinopterygii')).toMatchObject({ kind: 'freshwater', certain: false });
    expect(profile('Iguana iguana', 'Squamata')).toMatchObject({ kind: 'terrarium', certain: false, hotspot: true });
    expect(profile('Caridina multidentata', 'insecte')).toMatchObject({ kind: 'freshwater', certain: false });
    expect(profile('Xenopus laevis', 'amphibien')).toMatchObject({ kind: 'freshwater', certain: false });
  });

  it('mammifères et oiseaux ne sont pas concernés, y compris le hamster de l’atelier', () => {
    expect(habitatProfile('Canis lupus familiaris', 'Mammalia')).toBeNull();
    expect(habitatProfile('Mesocricetus auratus', 'Mammalia')).toBeNull();
    expect(habitatProfile('Nymphicus hollandicus', 'Aves')).toBeNull();
  });

  it('le point chaud passe au second rang quand l’animal n’en a pas', () => {
    expect(fieldsFor('terrarium', { hotspot: true }).main).toContain('hotspotC');
    const { main, more } = fieldsFor('terrarium', { hotspot: false });
    expect(main).toEqual(['temperatureC', 'humidity']);
    expect(more).toEqual(['hotspotC']);
  });
});

describe('identityOf', () => {
  it('un hybride garde son nom entier : il ne reçoit pas la plage de l’espèce pure', () => {
    for (const scientificName of ['Carassius auratus × Cyprinus carpio', 'Amphiprion ocellaris × percula']) {
      const identity = identityOf({ scientificName, class: '', phylum: 'Chordata' });
      expect(habitatProfile(identity.scientificName, identity.animalClass)?.speciesId).toBeUndefined();
    }
  });

  it('lit le nom scientifique d’une fiche Captivia, dont canonicalName est le nom français', () => {
    const species = { canonicalName: 'Combattant', scientificName: 'Betta splendens', class: '', phylum: 'Chordata', profile: { category: 'poisson' } };
    expect(identityOf(species)).toEqual({ scientificName: 'Betta splendens', animalClass: 'poisson' });
  });

  it('un chordé sans classe est un poisson osseux (GBIF ne leur en donne plus)', () => {
    const { scientificName, animalClass } = identityOf({ canonicalName: 'Zebrasoma flavescens', scientificName: 'Zebrasoma flavescens (Bennett, 1828)', class: '', phylum: 'Chordata' });
    expect(habitatProfile(scientificName, animalClass)).toMatchObject({ kind: 'freshwater', fish: true, certain: false });
    expect(identityOf(null)).toEqual({});
  });
});

describe('appréciation', () => {
  const betta = profile('Betta splendens', 'Actinopterygii');
  const gecko = profile('Eublepharis macularius', 'Squamata');

  it('bornes comprises, au-dessus, en dessous', () => {
    const range = rangeFor('temperatureC', 'freshwater', betta);
    expect(range).toMatchObject({ min: 24, max: 26, general: false });
    expect([23.9, 24, 26, 26.1].map((v) => assess(v, range, NOON))).toEqual(['below', 'within', 'within', 'above']);
  });

  it('composés azotés : repère général d’aquarium quand la fiche de l’espèce n’en donne pas', () => {
    const ammonia = rangeFor('ammonia', 'freshwater', betta);
    expect(ammonia).toMatchObject({ max: 0, general: true });
    expect([assess(0, ammonia, NOON), assess(0.25, ammonia, NOON)]).toEqual(['within', 'above']);
    // La source de la tortue musquée admet 40 mg/L : elle l'emporte sur le repère général de 20.
    const turtle = profile('Sternotherus odoratus', 'Testudines');
    expect(rangeFor('nitrate', 'aquaterrarium', turtle)).toMatchObject({ max: 40, general: false });
  });

  /** Appréciations attendues, relues une à une dans docs/HABITAT-SOURCES.json. */
  const NAMES = Object.fromEntries((sources.species as unknown as Array<{ id: string; scientificName: string }>).map((s) => [s.id, s.scientificName]));
  it.each([
    // Deux sources citées : ce que l'une admet n'est pas hors plage.
    ['leopard', 'hotspotC', 28, NOON, 'within'],
    ['leopard', 'hotspotC', 27.9, NOON, 'below'],
    ['leopard', 'hotspotC', 36.1, NOON, 'above'],
    ['bearded', 'hotspotC', 38, NOON, 'within'],
    ['corn', 'hotspotC', 28, NOON, 'within'],
    ['corn', 'temperatureC', 27, NOON, 'within'],
    ['python', 'temperatureC', 22, NOON, 'within'],
    ['python', 'temperatureC', 21, NIGHT, 'within'],
    ['hognose', 'hotspotC', 28, NOON, 'within'],
    ['muskturtle', 'temperatureC', 26, NOON, 'within'],
    // Idéal et toléré, écrits par la même fiche.
    ['goldfish', 'temperatureC', 12, NOON, 'tolerated'],
    ['goldfish', 'temperatureC', 24, NOON, 'tolerated'],
    ['goldfish', 'temperatureC', 3.9, NOON, 'below'],
    ['goldfish', 'temperatureC', 25.1, NOON, 'above'],
    ['shrimp', 'temperatureC', 18, NOON, 'tolerated'],
    ['stickinsect', 'temperatureC', 19, NOON, 'tolerated'],
    ['stickinsect', 'temperatureC', 27, NOON, 'above'],
    // Caméléon : 40–50 % le jour, 80–100 % la nuit ; entre les deux, le soir, on ne se prononce pas.
    ['chameleon', 'humidity', 45, NOON, 'within'],
    ['chameleon', 'humidity', 70, NOON, 'above'],
    ['chameleon', 'humidity', 90, NIGHT, 'within'],
    ['chameleon', 'humidity', 60, NIGHT, null],
    ['chameleon', 'humidity', 30, NIGHT, 'below'],
    // Plage de nuit publiée (13–18 °C) : 23 °C le soir n'est ni « dans la plage » ni une alerte.
    ['chameleon', 'temperatureC', 15, NIGHT, 'within'],
    ['chameleon', 'temperatureC', 23, NIGHT, null],
    ['chameleon', 'temperatureC', 12, NIGHT, 'below'],
    ['chameleon', 'temperatureC', 26, NIGHT, 'above'],
    // Seul le maximum du point chaud est écrit : 15 °C n'est pas « dans la plage ».
    ['chameleon', 'hotspotC', 15, NOON, null],
    ['chameleon', 'hotspotC', 30, NOON, 'above'],
    ['treefrog', 'hotspotC', 20, NOON, null],
    ['axolotl', 'temperatureC', 17.5, NOON, 'within'],
    ['axolotl', 'temperatureC', 22, NOON, 'tolerated'],
    ['axolotl', 'temperatureC', 22.1, NOON, 'above'],
    ['crested', 'humidity', 45, NOON, 'within'],
    ['crested', 'humidity', 80, NOON, 'tolerated'],
    // Seul un minimum d'humidité est écrit : 100 % n'est pas « dans la plage ».
    ['stickinsect', 'humidity', 100, NOON, null],
    ['tarantula', 'humidity', 40, NOON, 'below'],
    // À 8 h, l'habitat sort de la nuit : ses valeurs ne sont pas encore des écarts.
    ['chameleon', 'humidity', 90, DAWN, null],
    ['chameleon', 'temperatureC', 18, DAWN, null],
    ['chameleon', 'temperatureC', 27, DAWN, 'above'],
    ['leopard', 'temperatureC', 23, DAWN, null],
    ['leopard', 'temperatureC', 17, DAWN, 'below'],
    ['leopard', 'hotspotC', 24, DAWN, null],
  ] as const)('%s, %s à %s', (id, field, value, at, expected) => {
    const animal = profile(NAMES[id], null);
    expect(assess(value, rangeFor(field, animal.kind, animal), at)).toBe(expected);
  });

  it('les bornes écrites à l’écran sont celles de l’heure du relevé', () => {
    const cool = rangeFor('temperatureC', 'terrarium', gecko)!;
    expect(boundsAt(cool, NOON)).toMatchObject({ min: 24, max: 26 });
    expect(boundsAt(cool, NIGHT)).toEqual({ min: 18, max: 26 });
    expect(boundsAt(rangeFor('hotspotC', 'terrarium', gecko)!, NIGHT)).toBeNull();
  });

  it('nitrates : le repère marin ne s’ajoute pas à l’eau du robinet', () => {
    expect(rangeFor('nitrate', 'freshwater', betta)?.aboveTap).toBe(true);
    expect(rangeFor('nitrate', 'marine', profile('Amphiprion ocellaris', null))?.aboveTap).toBeUndefined();
  });

  it('sans plage publiée, aucune appréciation', () => {
    const unknown = profile('Iguana iguana', 'Squamata');
    for (const field of ['temperatureC', 'hotspotC', 'humidity', 'ammonia'] as const) expect(rangeFor(field, 'terrarium', unknown)).toBeNull();
    expect(rangeFor('kh', 'freshwater', betta)).toBeNull();
    expect(assess(7, null, NOON)).toBeNull();
    // Récif : le repère de 20 mg/L de nitrates ne vaut que pour un bac de poissons.
    expect(rangeFor('nitrate', 'marine', profile('Lysmata amboinensis', 'Malacostraca'))).toBeNull();
    expect(rangeFor('nitrate', 'marine', profile('Zebrasoma flavescens', 'Actinopterygii'))).toMatchObject({ max: 20, general: true });
  });

  it('la nuit : plancher plus bas, point chaud non comparé', () => {
    const cool = rangeFor('temperatureC', 'terrarium', gecko);
    expect([assess(19, cool, NOON), assess(19, cool, NIGHT), assess(17, cool, NIGHT), assess(25, cool, NIGHT)]).toEqual(['below', 'within', 'below', 'within']);
    const basking = rangeFor('hotspotC', 'terrarium', gecko);
    expect([assess(22, basking, NOON), assess(22, basking, NIGHT)]).toEqual(['below', null]);
  });
});

describe('saisie et affichage', () => {
  it.each([
    ['ph', '7,2', 7.2],
    ['ph', ' 7.2 ', 7.2],
    ['temperatureC', '-3', -3],
    ['ammonia', '0', 0],
    ['salinity', '1025', 1.025],
    ['salinity', '1,023', 1.023],
    ['ph', '', null],
    ['temperatureC', '26,04', 26],
  ] as const)('%s « %s » → %s', (field, raw, value) => {
    expect(parseReading(field, raw)).toEqual({ value });
  });

  it.each([
    ['ph', 'sept', 'unreadable'],
    ['ph', '7,2,1', 'unreadable'],
    ['ph', '15', 'outOfBounds'],
    ['salinity', '35', 'gramsPerLitre'],
    ['salinity', '2', 'outOfBounds'],
    ['waterChangePercent', '0', 'outOfBounds'],
    ['waterChangePercent', '12,5', 'outOfBounds'],
  ] as const)('%s « %s » refusé (%s)', (field, raw, error) => {
    expect(parseReading(field, raw)).toEqual({ error });
  });

  it('nombres et plages dans la langue de l’écran', () => {
    expect(formatReading('fr', 'temperatureC', 25.5)).toBe('25,5\u00a0°C');
    expect(formatReading('en', 'salinity', 1.02)).toBe('1.020');
    expect(formatRangeText('fr', 'temperatureC', { min: 24, max: 26 })).toBe('24–26\u00a0°C');
    expect(formatRangeText('fr', 'ammonia', { min: null, max: 0 })).toBe('0\u00a0mg/L');
    expect(formatRangeText('fr', 'nitrate', { min: null, max: 20 })).toBe('≤\u00a020\u00a0mg/L');
    expect(formatRangeText('fr', 'humidity', { min: 50, max: null })).toBe('≥\u00a050\u00a0%');
  });

  it('les bornes de saisie sont celles de l’API', () => {
    expect(METRICS.salinity).toMatchObject({ min: 0.9, max: 1.1 });
    expect(METRICS.nitrate.max).toBe(1000);
  });
});

const reading = (id: string, takenAt: string, values: Partial<Reading>): Reading => ({
  id, takenAt, notes: null, temperatureC: null, hotspotC: null, humidity: null, ph: null, salinity: null, ammonia: null, nitrite: null, nitrate: null, gh: null, kh: null, waterChangePercent: null, ...values,
});

describe('séries', () => {
  const all = [
    reading('c', '2026-12-20T10:00:00Z', { temperatureC: 25 }),
    reading('b', '2026-12-01T10:00:00Z', { temperatureC: 24, ph: 7 }),
    reading('a', '2026-03-01T10:00:00Z', { ph: 6.8 }),
  ];
  const now = new Date('2026-12-22T10:00:00Z');

  it('chaque mesure garde sa dernière valeur, même absente du dernier relevé', () => {
    expect(latestOf(all, 'ph')).toMatchObject({ id: 'b', value: 7 });
    expect(latestOf(all, 'kh')).toBeUndefined();
    expect(seriesOf(all, 'ph').map((p) => p.value)).toEqual([6.8, 7]);
  });

  it('30 jours, 6 mois, tout', () => {
    const count = (period: 'month' | 'halfYear' | 'all') => inPeriod(all, periodStart(period, now)).length;
    expect([count('month'), count('halfYear'), count('all')]).toEqual([2, 2, 3]);
  });
});

describe('loadReadings', () => {
  const page = (n: number, next: string | null) => ({ items: Array.from({ length: n }, (_, i) => reading(`${next}-${i}`, '2026-01-01T00:00:00Z', { ph: 7 })), nextCursor: next });
  const reply = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as Response);
  afterEach(() => jest.restoreAllMocks());

  it('suit les curseurs et montre la première page sans attendre les autres', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch' as never) as unknown as jest.Mock;
    fetchMock.mockImplementationOnce(() => reply(page(200, 'c1'))).mockImplementationOnce(() => reply(page(3, null)));
    const seen: Array<[number, boolean]> = [];
    await expect(loadReadings('a1', 'jeton', (items, first) => { seen.push([items.length, first]); return true; })).resolves.toBe(true);
    expect(seen).toEqual([[200, true], [3, false]]);
    expect(String(fetchMock.mock.calls[1][0])).toContain('cursor=c1');
  });

  it('s’arrête à la limite et le dit', async () => {
    (jest.spyOn(globalThis, 'fetch' as never) as unknown as jest.Mock).mockImplementation(() => reply(page(200, 'encore')));
    let total = 0;
    await expect(loadReadings('a1', 'jeton', (items) => { total += items.length; return true; })).resolves.toBe(false);
    expect(total).toBe(MAX_READINGS);
  });
});
