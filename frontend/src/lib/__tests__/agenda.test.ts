import {
  agendaPeriodRange,
  buildFeedUrl,
  condenseDays,
  filterItems,
  filterPeriodItems,
  groupByDay,
  groupMissed,
  patchAgenda,
  type AgendaItem,
  type AgendaResponse,
} from '../agenda';
import { API_URL } from '../config';

const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({
  id: 'routine:r1:2026-10-03T06:00:00.000Z',
  date: '2026-10-03T06:00:00.000Z',
  day: '2026-10-03',
  allDay: false,
  type: 'routine',
  animalId: 'a1',
  animalName: 'Rex',
  title: 'Nourrissage',
  detail: null,
  status: 'pending',
  sourceId: 'r1',
  ...over,
});

describe('filterItems', () => {
  const items = [
    item({ id: '1', animalId: 'a1', type: 'routine' }),
    item({ id: '2', animalId: 'a2', animalName: 'Milo', type: 'medication' }),
    item({ id: '3', animalId: 'a2', animalName: 'Milo', type: 'vaccination' }),
  ];

  it('ne filtre pas sans critère', () => {
    expect(filterItems(items, { animalId: '', type: '' })).toHaveLength(3);
  });

  it('filtre par animal, par type, ou les deux', () => {
    expect(filterItems(items, { animalId: 'a2', type: '' }).map((i) => i.id)).toEqual(['2', '3']);
    expect(filterItems(items, { animalId: '', type: 'routine' }).map((i) => i.id)).toEqual(['1']);
    expect(filterItems(items, { animalId: 'a2', type: 'vaccination' }).map((i) => i.id)).toEqual(['3']);
    expect(filterItems(items, { animalId: 'a1', type: 'vaccination' })).toEqual([]);
  });
});

describe('groupByDay', () => {
  it('regroupe par jour du compte, jours triés, journée entière en tête puis par heure', () => {
    const groups = groupByDay([
      item({ id: 'late', date: '2026-10-03T16:00:00.000Z' }),
      item({ id: 'next-day', day: '2026-10-04', date: '2026-10-04T06:00:00.000Z' }),
      item({ id: 'early', date: '2026-10-03T05:00:00.000Z' }),
      item({ id: 'vaccine', allDay: true, date: '2026-10-03T00:00:00.000Z', type: 'vaccination' }),
    ]);
    expect(groups.map((g) => g.day)).toEqual(['2026-10-03', '2026-10-04']);
    expect(groups[0].items.map((i) => i.id)).toEqual(['vaccine', 'early', 'late']);
  });

  it('suit le jour donné par le serveur, pas celui du navigateur', () => {
    // 23 h 30 à New York le 31 décembre : déjà janvier en temps universel.
    const party = item({ day: '2026-12-31', date: '2027-01-01T04:30:00.000Z' });
    expect(groupByDay([party])[0].day).toBe('2026-12-31');
  });

  it('renvoie une liste vide sans élément', () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe('condenseDays', () => {
  const days = ['2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07'];
  const meal = (day: string, over: Partial<AgendaItem> = {}) =>
    item({ id: `meal:${day}`, day, date: `${day}T06:00:00.000Z`, sourceId: 'meal', ...over });
  const visit = item({ id: 'visit', day: '2026-10-06', date: '2026-10-06T09:00:00.000Z', type: 'vet_appointment', sourceId: 'v1', title: 'Clinique' });

  it('réunit les jours pareils et garde une visite écrite', () => {
    const spans = condenseDays(groupByDay([...days.map((day) => meal(day)), visit]));
    expect(spans.map(({ from, to }) => `${from}/${to}`)).toEqual([
      '2026-10-04/2026-10-05',
      '2026-10-06/2026-10-06',
      '2026-10-07/2026-10-07',
    ]);
    expect(spans[1].items.map((i) => i.id)).toEqual(['visit']);
    expect(spans[1].usual).toHaveLength(1);
  });

  it('un soin rare ou déjà coché n’est jamais replié', () => {
    const rare = item({ id: 'rare', day: days[0], date: `${days[0]}T10:00:00.000Z`, sourceId: 'rare' });
    const done = meal(days[1], { status: 'done' });
    const spans = condenseDays(groupByDay([meal(days[0]), rare, done, meal(days[2]), meal(days[3])]));
    expect(spans[0].items.map((i) => i.id)).toEqual(['rare']);
    expect(spans[1].items.map((i) => i.id)).toEqual([done.id]);
  });

  it('un jour sans soin sépare deux périodes', () => {
    const spans = condenseDays(groupByDay([meal('2026-10-04'), meal('2026-10-06'), meal('2026-10-07')]));
    expect(spans.map(({ from, to }) => `${from}/${to}`)).toEqual(['2026-10-04/2026-10-04', '2026-10-06/2026-10-07']);
  });
});

describe('groupMissed', () => {
  it('un soin oublié plusieurs fois ne prend qu’une ligne ; ce qui est coché disparaît', () => {
    const groups = groupMissed([
      item({ id: '2', day: '2026-10-02' }),
      item({ id: 'x', sourceId: 'r2', status: 'done' }),
      item({ id: '1', day: '2026-10-01' }),
      // Même identifiant de source, autre type de soin : une autre ligne.
      item({ id: 'm', type: 'medication' }),
    ]);
    expect(groups.map(({ items }) => items.map((i) => i.id))).toEqual([['2', '1'], ['m']]);
  });
});

describe('patchAgenda', () => {
  it('met à jour la journée et les oublis sans recharger', () => {
    const agenda: AgendaResponse = {
      from: '', to: '', today: '2026-10-03', timeZone: 'Europe/Paris', generatedAt: '', truncated: false,
      items: [item({ id: 'a' }), item({ id: 'b' })],
      missed: [item({ id: 'c' })],
    };
    const next = patchAgenda(agenda, new Map([['a', { status: 'done' as const }], ['c', { status: 'skipped' as const }]]));
    expect(next.items.map((i) => i.status)).toEqual(['done', 'pending']);
    expect(next.missed?.[0].status).toBe('skipped');
    expect(agenda.items[0].status).toBe('pending');
  });
});

describe('buildFeedUrl', () => {
  it('préfixe le chemin du flux par l\'URL de l\'API', () => {
    expect(buildFeedUrl('/users/me/agenda.ics?token=abc')).toBe(`${API_URL}/users/me/agenda.ics?token=abc`);
  });
});

describe('agendaPeriodRange', () => {
  // 23 h 30 à Paris.
  const now = new Date('2026-10-03T21:30:00Z');
  const paris = 'Europe/Paris';

  it.each([1, 24])('%i heures = durée exacte à partir de maintenant', (value) => {
    const range = agendaPeriodRange({ unit: 'hours', value }, paris, now);
    expect(range.window).toEqual({ start: now.getTime(), end: now.getTime() + value * 3_600_000 });
    expect(range.from).toBe('2026-10-03');
    expect(range.to).toBe('2026-10-04');
  });

  it('compte les jours dans le fuseau du compte, pas dans celui de l’appareil', () => {
    expect(agendaPeriodRange({ unit: 'days', value: 1 }, 'Asia/Tokyo', now)).toEqual({ from: '2026-10-04', to: '2026-10-04' });
    expect(agendaPeriodRange({ unit: 'days', value: 1 }, 'America/New_York', now)).toEqual({ from: '2026-10-03', to: '2026-10-03' });
  });

  it.each([
    [1, '2026-10-03'],
    [30, '2026-11-01'],
  ])('%i jours incluent aujourd’hui', (value, to) => {
    expect(agendaPeriodRange({ unit: 'days', value }, paris, now)).toEqual({ from: '2026-10-03', to });
  });

  it.each([
    ['2026-01-31', 1, '2026-02-27'],
    ['2028-01-31', 1, '2028-02-28'],
    ['2027-03-01', 12, '2028-02-29'],
    ['2028-02-29', 12, '2029-02-27'],
    ['2026-10-03', 12, '2027-10-02'],
  ])('mois calendaires %s + %i', (day, value, to) => {
    expect(agendaPeriodRange({ unit: 'months', value }, paris, new Date(`${day}T10:00:00Z`)).to).toBe(to);
  });

  it.each([
    ['hours', 0], ['hours', 25], ['days', 31], ['months', 13], ['months', -1], ['days', 1.5],
  ] as const)('rejette %s : %d', (unit, value) => {
    expect(() => agendaPeriodRange({ unit, value }, paris, now)).toThrow(RangeError);
  });

  it('24 heures restent 24 heures lors des changements d’heure', () => {
    for (const instant of ['2026-03-28T23:30:00Z', '2026-10-24T23:30:00Z']) {
      const { window } = agendaPeriodRange({ unit: 'hours', value: 24 }, paris, new Date(instant));
      expect(window!.end - window!.start).toBe(86_400_000);
    }
  });

  it('filtre les instants, garde les soins sans heure et exclut la borne de fin', () => {
    const range = agendaPeriodRange({ unit: 'hours', value: 1 }, paris, now);
    const at = (shift: number) => new Date(now.getTime() + shift).toISOString();
    const items = [
      item({ id: 'past', date: at(-1) }),
      item({ id: 'start', date: at(0) }),
      item({ id: 'inside', date: at(1) }),
      item({ id: 'end', date: at(3_600_000) }),
      item({ id: 'all-day', allDay: true }),
    ];
    expect(filterPeriodItems(items, range).map((i) => i.id)).toEqual(['start', 'inside', 'all-day']);
  });

  it('une période en jours ne retire rien de ce que le serveur a envoyé', () => {
    const items = [item()];
    expect(filterPeriodItems(items, { from: '2026-10-03', to: '2026-10-09' })).toBe(items);
  });
});
