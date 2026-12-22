/** Fuseau IANA de l'appareil (« Europe/Paris »), envoyé à l'inscription : il règle l'heure des rappels. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
