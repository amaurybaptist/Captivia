import type { CareReminder } from '../common/care-engine';
import {
  careReminderLabel,
  groupedRemindersList,
  groupedRemindersTitle,
  medicationLabel,
  reminderTypeLabel,
  routineLabel,
  scheduledForLabel,
  testReminderText,
  vaccineDueLabel,
  vetAppointmentLabel,
  vetReminderLabel,
  withoutLinks,
} from './reminder-labels';

/** Libellés envoyés en push et par e-mail : lisibles, traduits, sans émoji ni clé brute. */
describe('reminder-labels', () => {
  const EMOJI = /\p{Extended_Pictographic}/u;

  it('anciennes clés de préférences (« uvb », « sante ») : libellé lisible et traduit', () => {
    expect(reminderTypeLabel('uvb', 'fr')).toBe('UVB / éclairage');
    expect(reminderTypeLabel('sante', 'fr')).toBe('Santé');
    expect(reminderTypeLabel('nourrissage', 'en')).toBe('Feeding');
    expect(reminderTypeLabel('UVB / éclairage', 'de')).toBe(
      'UVB / Beleuchtung',
    );
    expect(reminderTypeLabel('Pondération', 'pt')).toBe('Pesagem');
  });

  it('libellé personnalisé : inchangé ; langue inconnue : français', () => {
    expect(reminderTypeLabel('Brosser Félix', 'en')).toBe('Brosser Félix');
    expect(reminderTypeLabel('toString', 'en')).toBe('toString');
    expect(reminderTypeLabel('sante', 'ja')).toBe('Santé');
    expect(reminderTypeLabel('sante', null)).toBe('Santé');
  });

  it('médicament : dose ET unité', () => {
    expect(medicationLabel({ name: 'Métacam', dose: '0,5', unit: 'ml' })).toBe(
      'Métacam (0,5 ml)',
    );
    expect(medicationLabel({ name: 'Vermifuge', dose: '1', unit: null })).toBe(
      'Vermifuge (1)',
    );
  });

  it('rendez-vous et vaccins : traduits, sans émoji', () => {
    const labels = [
      vetAppointmentLabel('Dr Martin', 'fr'),
      vetReminderLabel('Dr Martin', 1, 'fr'),
      vetReminderLabel('Dr Martin', 7, 'en'),
      vaccineDueLabel('Rage', 'it'),
    ];
    expect(labels).toEqual([
      "Rendez-vous vétérinaire aujourd'hui : Dr Martin",
      'Rendez-vous vétérinaire demain : Dr Martin',
      'Vet appointment in 7 days: Dr Martin',
      'Richiamo vaccino: Rage',
    ]);
    for (const label of labels) expect(label).not.toMatch(EMOJI);
  });

  it('routine sans nom : type traduit ; avec nom : le nom', () => {
    expect(routineLabel({ type: 'uvb', name: null }, 'es')).toBe(
      'UVB / iluminación',
    );
    expect(routineLabel({ type: 'uvb', name: 'Lampe' }, 'es')).toBe('Lampe');
  });

  it('routine recommandée : dans la langue du compte, quelle que soit celle de sa création', () => {
    const routine = { type: 'nourrissage', name: 'Nourrissage quotidien' };
    expect(routineLabel(routine, 'de')).toBe('Tägliche Fütterung');
    expect(routineLabel({ ...routine, name: 'Daily feeding' }, 'fr')).toBe(
      'Nourrissage quotidien',
    );
  });

  it('rendez-vous : l’heure est dite la veille et le jour même', () => {
    expect(vetReminderLabel('Dr Martin', 1, 'fr', '14:30')).toBe(
      'Rendez-vous vétérinaire demain à 14:30 : Dr Martin',
    );
    expect(vetAppointmentLabel('Dr Martin', 'de', '14:30')).toContain(
      'heute um 14:30 Uhr',
    );
    expect(vetReminderLabel('Dr Martin', 7, 'fr', '14:30')).not.toContain(
      '14:30',
    );
  });

  it('vaccin annoncé à l’avance', () => {
    expect(vaccineDueLabel('Rage', 'fr', 30)).toBe(
      'Rappel de vaccin dans 30 jours : Rage',
    );
  });

  it('rappel « demain » donné le lendemain : « aujourd’hui »', () => {
    const reminder = {
      type: 'vet_appointment',
      source: { vetName: 'Dr M', date: new Date('2026-10-16T12:30:00Z') },
      at: new Date('2026-10-15T06:00:00Z'),
      occurrenceAt: new Date('2026-10-16T12:30:00Z'),
    } as unknown as CareReminder;
    const ctx = { locale: 'fr', timeZone: 'Europe/Paris' };
    expect(careReminderLabel(reminder, ctx)).toContain('demain à 14:30');
    expect(
      careReminderLabel(reminder, {
        ...ctx,
        now: new Date('2026-10-16T06:00:00Z'),
      }),
    ).toContain("aujourd'hui à 14:30");
  });

  it('retard : heure d’origine, et « hier » si le jour a changé', () => {
    const at = new Date('2026-10-15T21:00:00Z'); // 23:00 à Paris
    expect(
      scheduledForLabel(
        at,
        new Date('2026-10-15T21:40:00Z'),
        'Europe/Paris',
        'fr',
      ),
    ).toBe('prévu à 23:00');
    expect(
      scheduledForLabel(
        at,
        new Date('2026-10-16T06:00:00Z'),
        'Europe/Paris',
        'fr',
      ),
    ).toBe('prévu hier à 23:00');
  });

  it('regroupement : quelques intitulés entiers, puis le nombre restant', () => {
    expect(groupedRemindersTitle(3, 'en')).toBe('3 care reminders');
    expect(groupedRemindersList(['A', 'B'], 'fr')).toBe('A ; B');
    expect(groupedRemindersList(['A', 'B', 'C', 'D', 'E', 'F'], 'fr')).toBe(
      'A ; B ; C ; D ; et 2 de plus',
    );
    const long = groupedRemindersList(
      Array.from({ length: 4 }, (_, i) => `${i} ${'x'.repeat(40)}`),
      'fr',
    );
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long).toContain('et 2 de plus');
  });

  it('e-mail : un intitulé saisi librement ne porte aucun lien', () => {
    expect(
      withoutLinks('Voir https://exemple.test/a?b et www.exemple.test'),
    ).toBe('Voir et');
    expect(withoutLinks('Gagnez sur exemple.test')).toBe(
      'Gagnez sur exemple test',
    );
    expect(withoutLinks('Écrire à a@exemple.test')).toBe(
      'Écrire à a exemple test',
    );
    expect(withoutLinks('Métacam (0.5 ml) 12h/jour')).toBe(
      'Métacam (0.5 ml) 12h/jour',
    );
  });

  it.each(['fr', 'en', 'de', 'es', 'it', 'pt'])(
    'textes %s : complets, sans émoji ni point d’exclamation',
    (locale) => {
      const { title, body } = testReminderText(locale);
      const texts = [
        title,
        body,
        groupedRemindersTitle(2, locale),
        vaccineDueLabel('X', locale, 7),
        vetReminderLabel('X', 1, locale, '09:00'),
      ];
      for (const text of texts) {
        expect(text.length).toBeGreaterThan(3);
        expect(text).not.toMatch(EMOJI);
        expect(text).not.toContain('!');
      }
    },
  );
});
