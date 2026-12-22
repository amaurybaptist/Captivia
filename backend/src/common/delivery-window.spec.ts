import {
  deliverableAt,
  deliveryWindowOf,
  quietHoursOf,
  reminderDeliveryAt,
  windowFromQuietHours,
} from './delivery-window';

const TZ = 'Europe/Paris';
const at = (iso: string) => new Date(iso);

describe('heures calmes', () => {
  it('aucune plage : aucune restriction ; la plage imposée par l’ancienne version ne compte pas', () => {
    for (const schedule of [
      null,
      {},
      { start: '00:00', end: '23:59' },
      { start: 'x', end: 12 },
      { start: '08:00', end: '22:00' },
    ]) {
      expect(deliveryWindowOf(schedule)).toBeNull();
    }
    expect(
      deliveryWindowOf({ start: '08:00', end: '22:00', chosen: true }),
    ).toMatchObject({ start: '08:00', end: '22:00' });
  });

  it('« 22:00 → 08:00 » se relit tel quel, et se distingue de la plage imposée', () => {
    const quiet = { start: '22:00', end: '08:00' };
    const stored = windowFromQuietHours(quiet);
    expect(stored).toEqual({ start: '08:00', end: '21:59', chosen: true });
    expect(quietHoursOf(deliveryWindowOf(stored))).toEqual(quiet);
    const midnight = { start: '00:00', end: '06:30' };
    expect(
      quietHoursOf(deliveryWindowOf(windowFromQuietHours(midnight))),
    ).toEqual(midnight);
  });

  it('un rappel de nuit attend la fin des heures calmes, il n’est jamais perdu', () => {
    const window = deliveryWindowOf(
      windowFromQuietHours({ start: '22:00', end: '08:00' }),
    );
    const cases = [
      ['2026-07-02T10:00:00Z', '2026-07-02T10:00:00.000Z'], // midi
      ['2026-07-02T19:59:00Z', '2026-07-02T19:59:00.000Z'], // 21:59
      ['2026-07-02T20:00:00Z', '2026-07-03T06:00:00.000Z'], // 22:00 → lendemain 08:00
      ['2026-07-02T23:30:00Z', '2026-07-03T06:00:00.000Z'], // 01:30 → 08:00 le même jour
      ['2026-10-24T21:00:00Z', '2026-10-25T07:00:00.000Z'], // nuit du changement d'heure
    ];
    for (const [due, delivered] of cases) {
      expect(deliverableAt(at(due), window, TZ).toISOString()).toBe(delivered);
    }
  });

  it('plage de réception qui passe minuit', () => {
    const window = deliveryWindowOf({ start: '22:00', end: '06:00' });
    expect(
      deliverableAt(at('2026-07-02T21:00:00Z'), window, TZ).toISOString(),
    ).toBe('2026-07-02T21:00:00.000Z');
    expect(
      deliverableAt(at('2026-07-02T10:00:00Z'), window, TZ).toISOString(),
    ).toBe('2026-07-02T20:00:00.000Z');
  });

  it('une prise sonne à son heure, sauf demande ; un rappel ne passe jamais après son rendez-vous', () => {
    const quiet = windowFromQuietHours({ start: '22:00', end: '09:00' });
    const window = deliveryWindowOf(quiet);
    const strict = deliveryWindowOf({ ...quiet, medicationsAnytime: false });
    const night = at('2026-07-02T21:00:00Z');
    const opening = '2026-07-03T07:00:00.000Z';
    const deliver = (
      type: string,
      w = window,
      occurrenceAt: Date | undefined = undefined,
    ) =>
      reminderDeliveryAt(
        { at: night, type, occurrenceAt },
        w,
        TZ,
      ).toISOString();

    expect(deliver('medication')).toBe(night.toISOString());
    expect(deliver('medication', strict)).toBe(opening);
    expect(deliver('routine')).toBe(opening);
    expect(deliver('vet_appointment', window, at('2026-07-03T06:30:00Z'))).toBe(
      night.toISOString(),
    );
    expect(deliver('vet_appointment', window, at('2026-07-03T12:00:00Z'))).toBe(
      opening,
    );
  });
});
