export type DeliveryChannel = 'email' | 'push' | 'both';

export function normalizeChannel(value: unknown): DeliveryChannel {
  return value === 'email' || value === 'both' ? value : 'push';
}

/**
 * Canal réellement utilisé : aucun e-mail de rappel ne part vers une adresse absente (invité) ou
 * non vérifiée (elle peut appartenir à quelqu'un d'autre) ; restent le push et l'app.
 */
export function effectiveChannel(
  value: unknown,
  email: string | null | undefined,
  emailVerifiedAt: Date | null | undefined,
): DeliveryChannel {
  return email && emailVerifiedAt ? normalizeChannel(value) : 'push';
}

/**
 * E-mail de repli quand le push n'atteint aucun appareil : actif sauf refus. Rangé dans
 * `NotificationPreference.schedule` avec les autres réglages de réception.
 */
export function emailFallbackEnabled(schedule: unknown): boolean {
  return (
    !schedule ||
    typeof schedule !== 'object' ||
    (schedule as Record<string, unknown>).emailFallback !== false
  );
}
