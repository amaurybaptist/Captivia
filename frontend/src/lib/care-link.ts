/**
 * Adresse d'un soin dans l'agenda (sans locale), à partir des données d'une notification : celles
 * du push de l'API, ou celles posées par `local-reminders`. Miroir de `careUrl` dans `public/sw.js`.
 */
export function careLink(data: unknown): string {
  const { eventId, careType, sourceId, occurrenceAt } = (data ?? {}) as Record<string, unknown>;
  const params = new URLSearchParams();
  const put = (name: string, value: unknown) => {
    if (typeof value === 'string' && value) params.set(name, value);
  };
  put('soin', eventId);
  if (careType && sourceId && occurrenceAt) {
    put('soinType', careType);
    put('source', sourceId);
    put('heure', occurrenceAt);
  }
  const query = params.toString();
  return query ? `/agenda?${query}` : '/agenda';
}
