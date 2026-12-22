import type { AgendaItem, OverviewAnimal } from '../agenda';
import { canDismissReminder, careStatus, dayProgress, lastWeight, pickOfTheDay, speciesTips, vaccineItem, watchPoints } from '../day';

const TODAY = '2026-12-22';
const item = (over: Partial<AgendaItem> = {}): AgendaItem => ({
  id: 'i', date: `${TODAY}T07:00:00.000Z`, day: TODAY, allDay: false, type: 'routine', animalId: 'a1', animalName: 'Kaa',
  title: 'Nourrissage', detail: null, status: 'pending', sourceId: 'r1', ...over,
});
const animal = (over: Partial<OverviewAnimal> = {}): OverviewAnimal => ({
  id: 'a1', name: 'Kaa', measurements: [{ id: 'w', weightKg: 2, measuredAt: '2026-12-20T09:00:00.000Z' }],
  medications: [], vaccinations: [], nextAppointment: null, ...over,
});
const vaccine = (nextDueDate: string | null, over = {}) => ({ id: 'v1', name: 'Rage', date: '2025-12-01T00:00:00.000Z', nextDueDate, ...over });

describe('avancement de la journée', () => {
  it('une journée est terminée quand plus rien n’est à décider', () => {
    expect(dayProgress([item(), item({ status: 'done' })])).toEqual({ total: 2, settled: 1, left: 1, complete: false });
    expect(dayProgress([item({ status: 'skipped' }), item({ status: 'done' })])).toMatchObject({ left: 0, complete: true });
  });

  it('une journée sans soin n’est pas « terminée »', () => {
    expect(dayProgress([])).toEqual({ total: 0, settled: 0, left: 0, complete: false });
  });
});

describe('careStatus', () => {
  it('« en retard » vient du serveur seulement', () => {
    expect(careStatus(item(), TODAY)).toBe('due');
    expect(careStatus(item({ late: true }), TODAY)).toBe('overdue');
    expect(careStatus(item({ late: true, status: 'done' }), TODAY)).toBe('done');
    expect(careStatus(item({ status: 'cancelled' }), TODAY)).toBe('skipped');
    expect(careStatus(item({ day: '2026-12-23' }), TODAY)).toBe('planned');
  });
});

describe('watchPoints', () => {
  const points = (...animals: OverviewAnimal[]) => watchPoints({ animals, today: TODAY });

  it('rappel de vaccin dépassé, puis proche ; l’échéance du jour est déjà dans la journée', () => {
    const list = points(
      animal({ id: 'a1', vaccinations: [vaccine('2027-01-03T00:00:00.000Z')] }),
      animal({ id: 'a2', name: 'Moka', vaccinations: [vaccine('2026-12-07T00:00:00.000Z', { id: 'v2' }), vaccine(`${TODAY}T00:00:00.000Z`, { id: 'v3' })] }),
    );
    expect(list).toMatchObject([
      { kind: 'vaccineOverdue', animal: { id: 'a2' }, days: -15 },
      { kind: 'vaccineSoon', animal: { id: 'a1' }, days: 12 },
    ]);
  });

  it('un rappel éteint ne revient pas, un rendez-vous pris fait taire le rappel proche', () => {
    const visit = { id: 'v', vetName: 'Clinique', reason: null, location: null, date: '2026-12-28T09:00:00.000Z' };
    expect(points(animal({ vaccinations: [vaccine('2026-12-07T00:00:00.000Z', { reminderSettled: true })] }))).toEqual([]);
    expect(points(animal({ nextAppointment: visit, vaccinations: [vaccine('2027-01-03T00:00:00.000Z')] }))).toEqual([]);
    // Dépassé : la visite prévue ne suffit pas à l'oublier.
    expect(points(animal({ nextAppointment: visit, vaccinations: [vaccine('2026-12-07T00:00:00.000Z')] }))).toHaveLength(1);
  });

  it('une seule ligne pour toutes les pesées, la plus ancienne d’abord', () => {
    const old = [{ id: 'w', weightKg: 1.8, measuredAt: '2026-08-01T09:00:00.000Z' }];
    const [point, ...rest] = points(
      animal({ id: 'a1', name: 'Noisette', measurements: old }),
      animal({ id: 'a2', name: 'Moka', measurements: [] }),
      animal({ id: 'a3', name: 'Kaa' }),
    );
    expect(rest).toEqual([]);
    expect(point).toMatchObject({ kind: 'weighing', old: true, animals: [{ name: 'Moka' }, { name: 'Noisette', lastKg: 1.8, days: 143 }] });
  });

  it('une taille notée sans poids n’est pas une pesée', () => {
    expect(lastWeight(animal({ measurements: [{ id: 'h', weightKg: null, measuredAt: '2026-12-21T09:00:00.000Z' }] }))).toBeNull();
  });
});

describe('rappel de vaccin noté depuis « À surveiller »', () => {
  it('reprend l’échéance comme un soin de l’agenda, et s’arrête où l’API s’arrête', () => {
    const [point] = watchPoints({ animals: [animal({ vaccinations: [vaccine('2026-12-07T00:00:00.000Z')] })], today: TODAY });
    if (point.kind === 'weighing') throw new Error('vaccin attendu');
    const care = vaccineItem(point);
    expect(care).toMatchObject({ type: 'vaccination', sourceId: 'v1', date: '2026-12-07T00:00:00.000Z', allDay: true });
    expect(canDismissReminder(care, TODAY)).toBe(true);
    expect(canDismissReminder({ ...care, day: '2026-09-01' }, TODAY)).toBe(false);
  });
});

describe('conseil du jour', () => {
  it('un conseil par jour, à tour de rôle', () => {
    const list = ['a', 'b', 'c'];
    const picks = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((day) => pickOfTheDay(list, day));
    expect(new Set(picks.slice(0, 3)).size).toBe(3);
    expect(picks[3]).toBe(picks[0]);
    expect(pickOfTheDay([], TODAY)).toBeNull();
  });

  it('seulement ce que la fiche espèce documente', () => {
    const health = { editorial: { diseases: [{ name: 'Stomatite', prevention: ' Terrarium propre. ' }, { name: 'Acariose', prevention: '  ' }] } };
    expect(speciesTips({ habitat: { tempMin: 26, tempMax: 32 } }, health, 'fr')).toEqual([
      { kind: 'prevention', topic: 'Stomatite', text: 'Terrarium propre.' },
      { kind: 'habitat', temperature: '26–32\u00a0°C', humidity: undefined },
    ]);
    expect(speciesTips(null, null, 'fr')).toEqual([]);
  });
});
