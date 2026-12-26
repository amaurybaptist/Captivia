import {
  careSourceKey,
  type CareReminder,
  type CareType,
} from '../common/care-engine';
import {
  deliveryWindowOf,
  windowFromQuietHours,
} from '../common/delivery-window';
import { makeLocalTimeResolver } from '../common/timezone';
import {
  PlanContext,
  ReminderSourceEvent,
  currentReminder,
  localReminderFor,
  planReminder,
} from './reminder-plan';

/** Fuseau Europe/Paris, mars 2031 (UTC+1) : 08:00 locale = 07:00 UTC. */
const TZ = 'Europe/Paris';
const resolve = makeLocalTimeResolver(TZ);
const AT_8 = new Date('2031-03-10T07:00:00Z');
const CREATED = new Date('2031-03-01T00:00:00Z');
const UPDATED = new Date('2031-03-01T12:00:00Z');

const base = {
  animalId: 'a',
  animal: { id: 'a', name: 'Kaa', archivedAt: null as Date | null },
  notes: null,
  createdAt: CREATED,
  updatedAt: UPDATED,
};
const routine = {
  ...base,
  id: 'r1',
  name: null,
  type: 'uvb',
  active: true,
  schedule: { time: '08:00', recurrence: 'daily' },
  frequency: 'daily',
};
const medication = {
  ...base,
  visitSubmittedAt: null,
  professionalVerifiedAt: null,
  professionalNumber: null,
  professionalCountry: null,
  professionalName: null,
  id: 'm1',
  name: 'M',
  dose: '1',
  unit: null,
  kind: 'treatment',
  active: true,
  startDate: CREATED,
  endDate: null as Date | null,
  frequency: 'daily',
  intervalHours: null as number | null,
  intervalCount: null,
  times: [] as string[],
};
const appointment = {
  ...base,
  visitSubmittedAt: null,
  professionalVerifiedAt: null,
  professionalNumber: null,
  professionalCountry: null,
  professionalName: null,
  id: 'p1',
  vetName: 'Dr M',
  reason: null,
  location: null,
  status: 'scheduled',
  date: new Date('2031-03-13T13:30:00Z'),
  reminderDays: [3],
  reminderHours: null as number | null,
};
const vaccination = {
  ...base,
  id: 'v1',
  name: 'Rage',
  vetName: null,
  batchNumber: null,
  barcode: null,
  labelPhoto: null,
  visitSubmittedAt: null,
  professionalVerifiedAt: null,
  professionalNumber: null,
  professionalCountry: null,
  date: CREATED,
  nextDueDate: new Date('2031-03-17T00:00:00Z'),
};
const prefs = {
  deliveryChannel: 'push',
  types: { Bain: true },
  typeSchedules: null,
  schedule: {},
  createdAt: CREATED,
  updatedAt: UPDATED,
};

const ev = (
  type: CareType,
  id: string,
  over: Partial<ReminderSourceEvent> = {},
): ReminderSourceEvent => ({
  sourceKey: careSourceKey(type, id),
  scheduledAt: AT_8,
  routine: null,
  medication: null,
  vaccination: null,
  appointment: null,
  user: { notificationPreferences: [prefs] },
  ...over,
});
const current = (e: ReminderSourceEvent, latest?: Set<string>) =>
  currentReminder(e, TZ, resolve, latest);

describe('currentReminder : le rappel vaut-il encore pour sa source ?', () => {
  it('oui pour chacune des cinq sources, à leur instant exact', () => {
    const events = [
      ev('routine', 'r1', { routine }),
      ev('medication', 'm1', { medication }),
      ev('vet_appointment', 'p1', { appointment }), // J-3
      ev('vaccination', 'v1', { vaccination }), // J-7
      ev('reminder', 'Bain'),
    ];
    for (const e of events) {
      expect(current(e)).toMatchObject({ sourceKey: e.sourceKey, at: AT_8 });
      expect(
        current({ ...e, scheduledAt: new Date(AT_8.getTime() + 60_000) }),
      ).toBeNull();
    }
  });

  it('non si la source est supprimée, arrêtée, modifiée ou son animal archivé', () => {
    const archived = { ...base.animal, archivedAt: UPDATED };
    const gone: ReminderSourceEvent[] = [
      ev('routine', 'r1'),
      ev('routine', 'autre', { routine }),
      ev('routine', 'r1', { routine: { ...routine, active: false } }),
      ev('routine', 'r1', {
        routine: { ...routine, schedule: { time: '09:00' } },
      }),
      ev('routine', 'r1', { routine: { ...routine, animal: archived } }),
      ev('medication', 'm1', {
        medication: { ...medication, endDate: new Date('2031-03-09') },
      }),
      // Hebdomadaire commencé un mercredi : le lundi 10 n'est pas un jour de prise.
      ev('medication', 'm1', {
        medication: {
          ...medication,
          frequency: 'weekly',
          startDate: new Date('2031-03-05T00:00:00Z'),
        },
      }),
      ev('vet_appointment', 'p1', {
        appointment: { ...appointment, status: 'cancelled' },
      }),
      ev('vet_appointment', 'p1', {
        appointment: { ...appointment, date: new Date('2031-03-20T13:30:00Z') },
      }),
      ev('vaccination', 'v1', {
        vaccination: { ...vaccination, nextDueDate: null },
      }),
      ev('reminder', 'Bain', {
        user: {
          notificationPreferences: [{ ...prefs, types: { Bain: false } }],
        },
      }),
    ];
    for (const e of gone) expect(current(e)).toBeNull();
  });

  it('vaccin refait depuis : l’ancienne échéance n’est plus annoncée', () => {
    const e = ev('vaccination', 'v1', { vaccination });
    expect(current(e, new Set(['v1']))).not.toBeNull();
    expect(current(e, new Set(['v2']))).toBeNull();
  });
});

describe('planReminder', () => {
  const event = (over: Partial<Parameters<typeof planReminder>[0]> = {}) => ({
    sourceKey: 'routine:r1',
    scheduledAt: AT_8,
    snoozedUntil: null,
    createdAt: CREATED,
    deliveries: [],
    deliveryVersion: 0,
    ...over,
  });
  const reminderOf = (type: CareType, source: object): CareReminder =>
    ({
      type,
      source,
      sourceKey: 'x',
      at: AT_8,
      occurrenceAt: AT_8,
    }) as unknown as CareReminder;
  const care = reminderOf('routine', routine);
  const later = (minutes: number) =>
    new Date(AT_8.getTime() + minutes * 60_000);
  const ctx = (minutes: number, over: Partial<PlanContext> = {}) => ({
    now: later(minutes),
    timeZone: TZ,
    resolve,
    window: null,
    ...over,
  });

  it('à l’heure : envoyé ; au-delà de dix minutes : envoyé, signalé en retard', () => {
    expect(planReminder(event(), care, ctx(0))).toEqual({
      action: 'send',
      late: false,
    });
    expect(planReminder(event(), care, ctx(45))).toEqual({
      action: 'send',
      late: true,
    });
  });

  it('source disparue : supprimé ; clé inconnue d’une ancienne donnée : envoyé', () => {
    expect(planReminder(event(), null, ctx(0))).toEqual({ action: 'stale' });
    expect(
      planReminder(event({ sourceKey: 'test:1' }), null, ctx(0)).action,
    ).toBe('send');
  });

  it('routine créée ou déplacée après l’heure : aucun rappel « en retard »', () => {
    const edited = reminderOf('routine', { ...routine, updatedAt: later(90) });
    // Événement généré après coup, à la suite de la modification.
    expect(
      planReminder(event({ createdAt: later(91) }), edited, ctx(120)),
    ).toEqual({ action: 'silence' });
    // Serveur arrêté : l'événement est créé tard, mais la routine n'a pas changé.
    expect(
      planReminder(event({ createdAt: later(91) }), care, ctx(120)),
    ).toEqual({ action: 'send', late: true });
  });

  it('heures calmes : attend l’ouverture ; un report explicite sonne à l’heure dite', () => {
    const window = deliveryWindowOf(
      windowFromQuietHours({ start: '22:00', end: '09:30' }),
    );
    expect(planReminder(event(), care, ctx(0, { window }))).toEqual({
      action: 'wait',
      until: later(90),
    });
    expect(planReminder(event(), care, ctx(90, { window })).action).toBe(
      'send',
    );
    expect(
      planReminder(
        event({ snoozedUntil: later(15) }),
        care,
        ctx(15, { window }),
      ),
    ).toEqual({ action: 'send', late: false });
  });

  it('prise tardive : rappelée jusqu’à la moitié de l’intervalle, six heures au plus', () => {
    const daily = reminderOf('medication', medication);
    expect(planReminder(event(), daily, ctx(359)).action).toBe('send');
    expect(planReminder(event(), daily, ctx(361)).action).toBe('silence');
    const often = reminderOf('medication', {
      ...medication,
      times: ['08:00', '12:00'],
    });
    expect(planReminder(event(), often, ctx(119)).action).toBe('send');
    expect(planReminder(event(), often, ctx(121)).action).toBe('silence');
  });

  it('rendez-vous passé ou vaccin déjà coché : plus de rappel', () => {
    const rdv = {
      ...reminderOf('vet_appointment', appointment),
      occurrenceAt: later(30),
    };
    expect(planReminder(event(), rdv, ctx(20)).action).toBe('send');
    expect(planReminder(event(), rdv, ctx(30)).action).toBe('silence');
    expect(planReminder(event(), care, ctx(0, { settled: true })).action).toBe(
      'silence',
    );
  });

  it('échec : délai avant le nouvel essai, puis abandon ; un report repart de zéro', () => {
    const deliveries = [{ version: 0, attempts: 2, nextAttemptAt: later(4) }];
    expect(planReminder(event({ deliveries }), care, ctx(3))).toEqual({
      action: 'wait',
      until: later(4),
    });
    expect(planReminder(event({ deliveries }), care, ctx(4)).action).toBe(
      'send',
    );
    const spent = [{ version: 0, attempts: 5, nextAttemptAt: later(4) }];
    expect(
      planReminder(event({ deliveries: spent }), care, ctx(20)).action,
    ).toBe('silence');
    expect(
      planReminder(
        event({ deliveries: spent, deliveryVersion: 1 }),
        care,
        ctx(5),
      ).action,
    ).toBe('send');
  });
});

describe('localReminderFor : rappel déjà programmé sur le téléphone', () => {
  const stored = {
    scheduledAt: AT_8,
    snoozedUntil: null as Date | null,
    updatedAt: new Date('2031-03-10T06:00:00Z'),
    user: { notificationPreferences: [prefs] },
  };
  const ctx = { timeZone: TZ, resolve, window: null };

  it('sonne à la même heure, et dépend du dernier changement (soin ou réglages)', () => {
    const r = current(ev('vet_appointment', 'p1', { appointment }));
    expect(localReminderFor(stored, r, ctx)).toEqual({
      at: AT_8,
      sourceUpdatedAt: UPDATED,
    });
    const changed = new Date('2031-03-09T00:00:00Z');
    expect(
      localReminderFor(
        {
          ...stored,
          user: { notificationPreferences: [{ ...prefs, updatedAt: changed }] },
        },
        r,
        ctx,
      )?.sourceUpdatedAt,
    ).toEqual(changed);
  });

  it('reporté : à l’heure du report, connue seulement d’un appareil synchronisé depuis', () => {
    const snoozedUntil = new Date('2031-03-10T07:15:00Z');
    const r = current(ev('routine', 'r1', { routine }));
    expect(localReminderFor({ ...stored, snoozedUntil }, r, ctx)).toEqual({
      at: snoozedUntil,
      sourceUpdatedAt: stored.updatedAt,
    });
  });

  it('heures calmes : à l’heure où il sera donné ; source inconnue : jamais couvert', () => {
    const window = deliveryWindowOf(
      windowFromQuietHours({ start: '22:00', end: '09:00' }),
    );
    const r = current(ev('routine', 'r1', { routine }));
    expect(localReminderFor(stored, r, { ...ctx, window })?.at).toEqual(
      new Date('2031-03-10T08:00:00Z'),
    );
    expect(localReminderFor(stored, null, ctx)).toBeUndefined();
  });
});
