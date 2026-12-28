const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

/** Rend les jours courants du format OSM lisibles sans interpréter les règles d'ouverture.
 * Les conditions complexes restent telles que publiées : jamais d'indication « ouvert maintenant ». */
export function publishedHours(raw: string, locale: string, words: { closed: string; allDay: string; publicHolidays: string; schoolHolidays: string }): string {
  if (raw === '24/7') return words.allDay;
  const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  return raw.split('"').map((part, index) => {
    if (index % 2 !== 0) return part;
    return part.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|SH|off|closed)\b/g, (code) => {
      if (code === 'PH') return words.publicHolidays;
      if (code === 'SH') return words.schoolHolidays;
      if (code === 'off' || code === 'closed') return words.closed;
      return formatter.format(new Date(Date.UTC(2024, 0, DAYS.indexOf(code as (typeof DAYS)[number]) + 1)));
    });
  }).join('"');
}
