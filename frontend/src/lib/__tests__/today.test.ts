import {
  ageOf,
  animalAlerts,
  commonName,
  formatWeight,
  lastWeighing,
  latinName,
  sheetDisplayName,
  sheetTimeline,
  speciesTip,
  weightTrend,
} from '../today';

/** Vendredi 2 octobre 2026, 10 h (heure locale). */
const NOW = new Date(2026, 9, 2, 10, 0);
const iso = (day: number, hour = 12, month = 9) => new Date(2026, month, day, hour, 0).toISOString();

describe('alertes graduées', () => {
  const animal = { id: 'a1', name: 'Kaa' };

  it('vaccin dépassé → urgent ; dans 30 jours → à prévoir ; le rappel le plus récent fait foi', () => {
    const alerts = animalAlerts(
      {
        animal,
        vaccinations: [
          { id: 'v1', name: 'Rage', date: iso(1, 12, 0), nextDueDate: iso(25, 12, 8) },
          { id: 'v2', name: 'rage', date: iso(1, 12, 3), nextDueDate: iso(20, 12) },
          { id: 'v3', name: 'Vermifuge', date: iso(1, 12, 5), nextDueDate: iso(28, 12, 8) },
        ],
      },
      NOW,
    );
    expect(alerts.map((a) => [a.kind, a.level, a.subject, a.days])).toEqual([
      ['vaccineOverdue', 'urgent', 'Vermifuge', -4],
      ['vaccineSoon', 'warning', 'rage', 18],
    ]);
  });

  it('constat CARNET-04 : une injection refaite sans nouvelle échéance éteint l’ancien rappel', () => {
    const vaccinations = [
      { id: 'v1', name: 'Rage', date: '2025-09-01T00:00:00.000Z', nextDueDate: '2026-09-01T00:00:00.000Z' },
      { id: 'v2', name: ' râge ', date: '2026-08-30T00:00:00.000Z', nextDueDate: null },
    ];
    expect(animalAlerts({ animal, vaccinations }, NOW)).toEqual([]);
    const events = sheetTimeline({ vetAppointments: [], vaccinations, measurements: [], healthRecords: [], medications: [] }, NOW);
    expect(events.map((e) => e.kind)).toEqual(['vaccine', 'vaccine']);
  });

  it('traitement en cours → information (pas ceux terminés, arrêtés ou à venir)', () => {
    const alerts = animalAlerts(
      {
        animal,
        medications: [
          { id: 'm1', name: 'Metacam', dose: '0,2', frequency: 'daily', startDate: iso(28, 8, 8), endDate: iso(9, 8), active: true },
          { id: 'm2', name: 'Ancien', dose: '1', frequency: 'daily', startDate: iso(1, 8, 0), endDate: iso(10, 8, 0), active: true },
          { id: 'm3', name: 'Arrêté', dose: '1', frequency: 'daily', startDate: iso(1, 8, 8), endDate: null, active: false },
          { id: 'm4', name: 'Futur', dose: '1', frequency: 'daily', startDate: iso(10, 8), endDate: null, active: true },
        ],
      },
      NOW,
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: 'treatment', level: 'info', subject: 'Metacam', days: 7 });
  });

  it('pesée : > 90 jours → à prévoir, > 30 jours → information, aucune → information', () => {
    const at = (daysAgo: number) => [{ id: 'w', weightKg: 2.3, measuredAt: new Date(2026, 9, 2 - daysAgo, 9).toISOString() }];
    expect(animalAlerts({ animal, measurements: at(120) }, NOW)[0]).toMatchObject({ kind: 'weighingOld', level: 'warning', days: -120 });
    expect(animalAlerts({ animal, measurements: at(41) }, NOW)[0]).toMatchObject({ kind: 'weighingStale', level: 'info', days: -41 });
    expect(animalAlerts({ animal, measurements: at(10) }, NOW)).toEqual([]);
    expect(animalAlerts({ animal, measurements: [] }, NOW)[0]).toMatchObject({ kind: 'weighingNone' });
    // Section non chargée (null) : aucune alerte inventée.
    expect(animalAlerts({ animal, measurements: null, vaccinations: null, medications: null }, NOW)).toEqual([]);
  });
});

describe('mesures, âge, espèce', () => {
  const measurements = [
    { id: '1', weightKg: 2.21, measuredAt: iso(5, 9, 5) },
    { id: '2', weightKg: null, heightCm: 170, measuredAt: iso(1, 9) },
    { id: '3', weightKg: 2.34, measuredAt: iso(23, 9, 7) },
    { id: '4', weightKg: 2.28, measuredAt: iso(15, 9, 6) },
  ];

  it('dernière pesée et variation entre les deux dernières', () => {
    expect(lastWeighing(measurements)?.id).toBe('3');
    expect(weightTrend(measurements)).toBeCloseTo(0.06);
    expect(weightTrend(measurements.slice(0, 2))).toBeNull();
    // Un insecte ou une rainette se pèse au dixième de gramme : +0,7 g ne devient pas +1 g.
    const tiny = [2.4, 3.1].map((grams, i) => ({ id: `t${i}`, weightKg: grams / 1000, measuredAt: `2026-0${i + 1}-01T00:00:00.000Z` }));
    expect(weightTrend(tiny as unknown as typeof measurements)).toBeCloseTo(0.0007, 6);
  });

  // Un chat de 4,2 kg ne se lit pas « 4 200 g » : la bascule est à 1 kg (détail dans weight.test.ts).
  it('poids : grammes sous 1 kg, kilogrammes au-delà, dans la locale', () => {
    expect(formatWeight(0.54, 'fr').replace(/\s/g, ' ')).toBe('540 g');
    expect(formatWeight(4.2, 'fr').replace(/\s/g, ' ')).toBe('4,2 kg');
    expect(formatWeight(0.06, 'en', true)).toBe('+60 g');
  });

  it('âge : années révolues, mois sous un an, rien sans date valide', () => {
    expect(ageOf('2023-04-12T00:00:00.000Z', NOW)).toEqual({ value: 3, unit: 'year' });
    expect(ageOf('2026-03-20T00:00:00.000Z', NOW)).toEqual({ value: 6, unit: 'month' });
    expect(ageOf(undefined, NOW)).toBeNull();
    expect(ageOf('2030-01-01', NOW)).toBeNull();
  });

  it('âge d’un nouveau-né : en semaines puis en jours, jamais « 0 mois »', () => {
    expect(ageOf('2026-09-11T00:00:00.000Z', NOW)).toEqual({ value: 3, unit: 'week' });
    expect(ageOf('2026-09-29T00:00:00.000Z', NOW)).toEqual({ value: 3, unit: 'day' });
    expect(ageOf('2026-10-02T00:00:00.000Z', NOW)).toEqual({ value: 0, unit: 'day' });
  });

  it('binôme latin sans autorité, nom commun dans la langue de l’utilisateur', () => {
    expect(latinName({ scientificName: 'Boa constrictor Linnaeus, 1758' })).toBe('Boa constrictor');
    expect(latinName({ scientificName: 'Python regius (Shaw, 1802)', canonicalName: 'Python regius' })).toBe('Python regius');
    expect(latinName({ scientificName: 'Boa constrictor imperator Daudin, 1803' })).toBe('Boa constrictor imperator');
    // Fiche Captivia : `canonicalName` est le nom français, jamais le nom latin.
    const beagle = {
      canonicalName: 'Beagle',
      scientificName: 'Canis lupus familiaris',
      profile: { commonNameFr: 'Beagle', scientificName: 'Canis lupus familiaris' },
    };
    expect(latinName(beagle)).toBe('Canis lupus familiaris');
  });

  it('nom de l’espèce : la langue de l’app, sinon le nom français annoncé comme tel', () => {
    const lizard = { names: { en: 'Leopard gecko' }, profile: { commonNameFr: 'Gecko léopard', scientificName: 'Eublepharis macularius' } };
    expect(commonName(lizard, 'fr')).toBe('Gecko léopard');
    expect(commonName(lizard, 'en')).toBe('Leopard gecko');
    expect(commonName(lizard, 'de')).toBe('Gecko léopard');
    expect(sheetDisplayName(lizard, 'de')).toMatchObject({ lang: 'fr', latin: 'Eublepharis macularius' });
    expect(commonName({ scientificName: 'Boa constrictor' }, 'fr')).toBeUndefined();
    expect(sheetDisplayName(null, 'fr')).toBeNull();
  });

  it('conseil : la prévention sourcée, sinon les repères d’ambiance, sinon rien', () => {
    const health = { editorial: { diseases: [{ name: 'Stomatite', prevention: ' Hygiène du terrarium. ' }] } };
    expect(speciesTip(null, health)).toEqual({ kind: 'prevention', topic: 'Stomatite', text: 'Hygiène du terrarium.' });
    // Texte resté en français : absent d'une app en allemand.
    expect(speciesTip(null, { editorial: { ...health.editorial, contentLocale: 'fr' } }, 'de')).toBeNull();
    expect(speciesTip(null, { editorial: { ...health.editorial, contentLocale: 'de' } }, 'de')).toMatchObject({ kind: 'prevention' });
    // Champs réels de l'API (ligne SpeciesHabitat) : plages numériques, mises en forme dans la locale.
    const habitat = { tempMin: 26, tempMax: 32.5, humidityMin: 60, humidityMax: 70 };
    expect(speciesTip({ habitat }, { editorial: { diseases: [] } }, 'fr')).toEqual({
      kind: 'habitat',
      temperature: '26–32,5\u00a0°C',
      humidity: '60–70\u00a0%',
    });
    expect(speciesTip({ habitat: { tempMin: 24, tempMax: 24, humidityMin: null, humidityMax: null } }, null, 'en')).toEqual({
      kind: 'habitat',
      temperature: '24\u00a0°C',
      humidity: undefined,
    });
    expect(speciesTip({ habitat: { tempMin: null, tempMax: null } }, null)).toBeNull();
    expect(speciesTip({}, null)).toBeNull();
  });
});

describe('frise de la fiche', () => {
  it('3 derniers repères puis 5 prochaines échéances, dans l’ordre chronologique', () => {
    const events = sheetTimeline(
      {
        vetAppointments: [
          { id: 'a1', vetName: 'Dr Martin', date: iso(8, 14), status: 'scheduled', reminderDays: [] },
          { id: 'a2', vetName: 'Dr Dupont', date: iso(1, 14, 0), status: 'cancelled', reminderDays: [] }, // janvier : hors des 3 derniers
          { id: 'a3', vetName: 'Oublié', date: iso(1, 14, 7), status: 'scheduled', reminderDays: [] },
        ],
        vaccinations: [{ id: 'v1', name: 'Vermifuge', date: '2026-04-06T00:00:00.000Z', nextDueDate: '2026-10-06T00:00:00.000Z' }],
        measurements: [{ id: 'w1', weightKg: 2.34, measuredAt: '2026-08-23T00:00:00.000Z' }],
        healthRecords: [{ id: 'h1', title: 'Mue difficile', date: '2026-08-04T00:00:00.000Z' }],
        medications: [{ id: 'm1', name: 'Metacam', dose: '0,2', unit: 'ml', frequency: 'daily', startDate: '2026-09-29T00:00:00.000Z', endDate: '2026-10-09T00:00:00.000Z', active: true }],
      },
      NOW,
      (kg) => `${Math.round(kg * 1000)} g`,
    );
    expect(events.map((e) => `${e.kind}:${e.status}:${e.title}`)).toEqual([
      'health:done:Mue difficile',
      'weighing:done:2340 g',
      'treatmentStart:done:Metacam',
      'vaccineDue:planned:Vermifuge',
      'visit:planned:Dr Martin',
      'treatmentEnd:planned:Metacam',
    ]);
    // Date sans heure : midi local du jour (aucun glissement à la veille selon le fuseau).
    expect(events[3].date).toBe('2026-10-06T12:00:00');
  });

  it('l’historique complet garde toutes les vaccinations anciennes et traitements arrêtés sans les dupliquer', () => {
    const vaccinations = Array.from({ length: 5 }, (_, i) => ({ id: String(i), name: 'Vaccin', date: `2026-01-0${i + 1}` }));
    const events = sheetTimeline({ vetAppointments: [], vaccinations, measurements: [], healthRecords: [],
      medications: [{ id: 'm', name: 'Traitement', dose: '1', frequency: 'daily', startDate: '2026-01-01', endDate: '2026-01-02', active: false }] }, NOW, undefined, undefined, true);
    expect(events.filter((e) => e.kind === 'vaccine')).toHaveLength(5);
    expect(events.some((e) => e.id === 'treatment-start-m')).toBe(true);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });

  it('une ponte figure dans la frise, nommée par la fiche', () => {
    const laying = { id: 'b1', eventType: 'laying' as const, date: '2026-01-05T00:00:00.000Z', partnerName: 'Mangue' };
    const events = sheetTimeline(
      { vetAppointments: [], vaccinations: [], measurements: [], healthRecords: [], medications: [], breeding: [laying] },
      new Date('2026-01-20T10:00:00'),
      undefined,
      () => 'Ponte',
    );
    expect(events).toEqual([expect.objectContaining({ kind: 'breeding', title: 'Ponte', detail: 'Mangue', status: 'done', date: '2026-01-05T12:00:00' })]);
  });
});
