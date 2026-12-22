import { agendaLabels, type AgendaLocale } from '../agenda/agenda.labels';
import type { CareReminder } from '../common/care-engine';
import { translateRoutineName } from '../common/routine-names';
import { dayNumber, localDay, resolveTimeZone } from '../common/timezone';

/**
 * Libellés des rappels générés côté serveur (`NotificationEvent.label`), dans la langue du compte
 * (`User.locale`) : ce texte part tel quel en notification push et en e-mail, et s'affiche dans
 * la page des rappels du jour. Aucun émoji, aucune clé technique (« uvb », « sante ») : les
 * libellés réutilisent ceux de l'Agenda (`agendaLabels`) et des sujets suggérés de l'app.
 */

/** Sujets de rappel connus → libellé par langue (mêmes textes que `notifications.suggested.*`). */
const TYPE_LABELS: Record<string, Record<AgendaLocale, string>> = {
  feeding: {
    fr: 'Nourrissage',
    en: 'Feeding',
    de: 'Fütterung',
    es: 'Alimentación',
    it: 'Alimentazione',
    pt: 'Alimentação',
  },
  cleaning: {
    fr: 'Nettoyage',
    en: 'Cleaning',
    de: 'Reinigung',
    es: 'Limpieza',
    it: 'Pulizia',
    pt: 'Limpeza',
  },
  uvb: {
    fr: 'UVB / éclairage',
    en: 'UVB / lighting',
    de: 'UVB / Beleuchtung',
    es: 'UVB / iluminación',
    it: 'UVB / illuminazione',
    pt: 'UVB / iluminação',
  },
  health: {
    fr: 'Santé',
    en: 'Health',
    de: 'Gesundheit',
    es: 'Salud',
    it: 'Salute',
    pt: 'Saúde',
  },
  vet: {
    fr: 'Rappel vétérinaire',
    en: 'Vet reminder',
    de: 'Tierarzt-Erinnerung',
    es: 'Recordatorio del veterinario',
    it: 'Promemoria veterinario',
    pt: 'Lembrete do veterinário',
  },
  shedding: {
    fr: 'Mue',
    en: 'Shedding',
    de: 'Häutung',
    es: 'Muda',
    it: 'Muta',
    pt: 'Muda',
  },
  weighing: {
    fr: 'Pesée',
    en: 'Weigh-in',
    de: 'Wiegen',
    es: 'Pesaje',
    it: 'Pesata',
    pt: 'Pesagem',
  },
  bath: {
    fr: 'Bain',
    en: 'Bath',
    de: 'Bad',
    es: 'Baño',
    it: 'Bagno',
    pt: 'Banho',
  },
  temperature: {
    fr: 'Température',
    en: 'Temperature',
    de: 'Temperatur',
    es: 'Temperatura',
    it: 'Temperatura',
    pt: 'Temperatura',
  },
  humidity: {
    fr: 'Humidité',
    en: 'Humidity',
    de: 'Luftfeuchtigkeit',
    es: 'Humedad',
    it: 'Umidità',
    pt: 'Humidade',
  },
};

/**
 * Clés stockées dans les préférences (`NotificationPreference.types`) → sujet connu : anciennes
 * clés par défaut (« nourrissage », « uvb », « sante »…) et libellés suggérés enregistrés en
 * français par l'app (« UVB / éclairage »…). Un libellé personnalisé reste affiché tel quel.
 */
const TYPE_KEY_TO_ID: Record<string, string> = {
  nourrissage: 'feeding',
  nettoyage: 'cleaning',
  entretien: 'cleaning',
  uvb: 'uvb',
  sante: 'health',
  controle: 'health',
  Nourrissage: 'feeding',
  Nettoyage: 'cleaning',
  'UVB / éclairage': 'uvb',
  Santé: 'health',
  'Rappel vétérinaire': 'vet',
  Mue: 'shedding',
  Pondération: 'weighing',
  Bain: 'bath',
  Température: 'temperature',
  Humidité: 'humidity',
};

function localeOf(locale: string | null | undefined): AgendaLocale {
  const base = (locale ?? 'fr').toLowerCase().slice(0, 2);
  return (['fr', 'en', 'de', 'es', 'it', 'pt'] as const).includes(
    base as AgendaLocale,
  )
    ? (base as AgendaLocale)
    : 'fr';
}

/** « Libellé : détail » (espace avant les deux-points en français). */
function withDetail(locale: AgendaLocale, label: string, detail: string) {
  return `${label}${locale === 'fr' ? ' : ' : ': '}${detail}`;
}

/** Libellé lisible d'un type de rappel des préférences (clé connue traduite, sinon inchangé). */
export function reminderTypeLabel(
  type: string,
  locale: string | null | undefined,
): string {
  // Propriété propre uniquement : un libellé saisi « toString » ne doit pas lire le prototype.
  const id = Object.prototype.hasOwnProperty.call(TYPE_KEY_TO_ID, type)
    ? TYPE_KEY_TO_ID[type]
    : undefined;
  return id ? TYPE_LABELS[id][localeOf(locale)] : type;
}

/** Heure locale lisible (« 14:30 », « 2:30 PM »). */
export function localTimeLabel(
  at: Date,
  timeZone: string,
  locale: string | null | undefined,
): string {
  return new Intl.DateTimeFormat(localeOf(locale), {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: resolveTimeZone(timeZone),
  }).format(at);
}

const AT_TIME: Record<AgendaLocale, (time: string) => string> = {
  fr: (t) => `à ${t}`,
  en: (t) => `at ${t}`,
  de: (t) => `um ${t} Uhr`,
  es: (t) => `a las ${t}`,
  it: (t) => `alle ${t}`,
  pt: (t) => `às ${t}`,
};

const TODAY: Record<AgendaLocale, string> = {
  fr: "aujourd'hui",
  en: 'today',
  de: 'heute',
  es: 'hoy',
  it: 'oggi',
  pt: 'hoje',
};

const TOMORROW: Record<AgendaLocale, string> = {
  fr: 'demain',
  en: 'tomorrow',
  de: 'morgen',
  es: 'mañana',
  it: 'domani',
  pt: 'amanhã',
};

const IN_DAYS: Record<AgendaLocale, (days: number) => string> = {
  fr: (n) => `dans ${n} jours`,
  en: (n) => `in ${n} days`,
  de: (n) => `in ${n} Tagen`,
  es: (n) => `dentro de ${n} días`,
  it: (n) => `tra ${n} giorni`,
  pt: (n) => `daqui a ${n} dias`,
};

/** « aujourd'hui », « demain », « dans 7 jours ». */
function inDaysLabel(days: number, l: AgendaLocale): string {
  return days <= 0 ? TODAY[l] : days === 1 ? TOMORROW[l] : IN_DAYS[l](days);
}

/** Jour du rendez-vous vétérinaire, avec son heure si elle est connue. */
export function vetAppointmentLabel(
  vetName: string,
  locale: string | null | undefined,
  time?: string,
): string {
  return vetReminderLabel(vetName, 0, locale, time);
}

/**
 * Rappel d'un rendez-vous vétérinaire (« aujourd'hui à 14:30 », « demain à 14:30 », « dans
 * 7 jours »).
 */
export function vetReminderLabel(
  vetName: string,
  daysBefore: number,
  locale: string | null | undefined,
  time?: string,
): string {
  const l = localeOf(locale);
  const when = inDaysLabel(daysBefore, l);
  const at = time && daysBefore <= 1 ? ` ${AT_TIME[l](time)}` : '';
  return withDetail(
    l,
    `${agendaLabels(l).itemTypes.vet_appointment} ${when}${at}`,
    vetName,
  );
}

/** Rappel de vaccin à faire ce jour, ou dans `daysBefore` jours. */
export function vaccineDueLabel(
  vaccineName: string,
  locale: string | null | undefined,
  daysBefore = 0,
): string {
  const l = localeOf(locale);
  const type = agendaLabels(l).itemTypes.vaccination;
  return withDetail(
    l,
    daysBefore > 0 ? `${type} ${inDaysLabel(daysBefore, l)}` : type,
    vaccineName,
  );
}

/** Prise de médicament : nom, dose ET unité (« Métacam (0,5 ml) »), comme l'Agenda. */
export function medicationLabel(med: {
  name: string;
  dose: string;
  unit?: string | null;
}): string {
  return `${med.name} (${med.dose}${med.unit ? ` ${med.unit}` : ''})`;
}

/** Nom de la routine (traduit s'il est recommandé par l'app), sinon son type. */
export function routineLabel(
  routine: { name?: string | null; type: string },
  locale: string | null | undefined,
): string {
  return (
    translateRoutineName(routine.name, locale) ||
    agendaLabels(localeOf(locale)).routineTypes[routine.type] ||
    routine.type
  );
}

/**
 * Libellé d'un rappel dans la langue du compte. `now` : instant de l'envoi ; un rappel « demain »
 * parti en retard le lendemain doit dire « aujourd'hui ».
 */
export function careReminderLabel(
  r: CareReminder,
  ctx: { locale: string | null | undefined; timeZone: string; now?: Date },
): string {
  const { locale, timeZone } = ctx;
  const from = ctx.now && ctx.now.getTime() > r.at.getTime() ? ctx.now : r.at;
  const daysBefore = Math.max(
    0,
    dayNumber(localDay(r.occurrenceAt, timeZone)) -
      dayNumber(localDay(from, timeZone)),
  );
  switch (r.type) {
    case 'vet_appointment':
      return vetReminderLabel(
        r.source.vetName,
        daysBefore,
        locale,
        localTimeLabel(r.source.date, timeZone, locale),
      );
    case 'vaccination':
      return vaccineDueLabel(r.source.name, locale, daysBefore);
    case 'medication':
      return medicationLabel(r.source);
    case 'routine':
      return routineLabel(r.source, locale);
    case 'reminder':
      return reminderTypeLabel(r.source.id, locale);
  }
}

const SCHEDULED_FOR: Record<AgendaLocale, string> = {
  fr: 'prévu',
  en: 'due',
  de: 'geplant',
  es: 'previsto',
  it: 'previsto',
  pt: 'previsto',
};

const YESTERDAY: Record<AgendaLocale, string> = {
  fr: 'hier',
  en: 'yesterday',
  de: 'gestern',
  es: 'ayer',
  it: 'ieri',
  pt: 'ontem',
};

/** « prévu à 08:00 », « prévu hier à 23:00 » : heure d'origine d'un rappel donné en retard. */
export function scheduledForLabel(
  at: Date,
  now: Date,
  timeZone: string,
  locale: string | null | undefined,
): string {
  const l = localeOf(locale);
  const time = AT_TIME[l](localTimeLabel(at, timeZone, l));
  const sameDay = localDay(at, timeZone) === localDay(now, timeZone);
  return [SCHEDULED_FOR[l], sameDay ? null : YESTERDAY[l], time]
    .filter(Boolean)
    .join(' ');
}

const REMINDER_COUNT: Record<AgendaLocale, (n: number) => string> = {
  fr: (n) => `${n} rappels de soins`,
  en: (n) => `${n} care reminders`,
  de: (n) => `${n} Pflegeerinnerungen`,
  es: (n) => `${n} recordatorios de cuidados`,
  it: (n) => `${n} promemoria di cura`,
  pt: (n) => `${n} lembretes de cuidados`,
};

const AND_MORE: Record<AgendaLocale, (n: number) => string> = {
  fr: (n) => `et ${n} de plus`,
  en: (n) => `and ${n} more`,
  de: (n) => `und ${n} weitere`,
  es: (n) => `y ${n} más`,
  it: (n) => `e altri ${n}`,
  pt: (n) => `e mais ${n}`,
};

/** Titre d'un message qui regroupe plusieurs rappels. */
export function groupedRemindersTitle(
  count: number,
  locale: string | null | undefined,
): string {
  return REMINDER_COUNT[localeOf(locale)](count);
}

/**
 * Liste courte des rappels regroupés (« Nourrissage (Moka) ; Pesée (Kiwi) ; et 3 de plus »). Tient
 * dans l'objet d'un e-mail (120 caractères) sans couper un intitulé en deux.
 */
export function groupedRemindersList(
  labels: string[],
  locale: string | null | undefined,
  maxLength = 120,
): string {
  const andMore = AND_MORE[localeOf(locale)];
  for (let shown = Math.min(4, labels.length); shown > 1; shown--) {
    const rest = labels.length - shown;
    const text = [
      ...labels.slice(0, shown),
      ...(rest > 0 ? [andMore(rest)] : []),
    ].join(' ; ');
    if (text.length <= maxLength) return text;
  }
  return labels.length > 1
    ? `${labels[0]} ; ${andMore(labels.length - 1)}`
    : (labels[0] ?? '');
}

/**
 * Texte libre rendu inoffensif dans un e-mail : ni adresse ni nom de domaine cliquable. L'intitulé
 * d'un soin est saisi librement ; envoyé au nom de Captivia, il ne doit pas pouvoir porter un lien.
 */
export function withoutLinks(text: string): string {
  return text
    .replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S*/gi, '')
    .replace(/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu, (host) =>
      host.replace(/\./g, ' '),
    )
    .replace(/@/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TEST_TEXT: Record<AgendaLocale, { title: string; body: string }> = {
  fr: {
    title: 'Rappel de test',
    body: 'Vos rappels de soins arrivent bien ici.',
  },
  en: {
    title: 'Test reminder',
    body: 'Your care reminders will reach you here.',
  },
  de: {
    title: 'Testerinnerung',
    body: 'Ihre Pflegeerinnerungen kommen hier an.',
  },
  es: {
    title: 'Recordatorio de prueba',
    body: 'Tus recordatorios de cuidados llegan aquí.',
  },
  it: {
    title: 'Promemoria di prova',
    body: 'I tuoi promemoria di cura arrivano qui.',
  },
  pt: {
    title: 'Lembrete de teste',
    body: 'Os seus lembretes de cuidados chegam aqui.',
  },
};

/** Notification de test demandée depuis les réglages. */
export function testReminderText(locale: string | null | undefined): {
  title: string;
  body: string;
} {
  return TEST_TEXT[localeOf(locale)];
}
