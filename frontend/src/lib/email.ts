/** Adresse saisie : clé de l'erreur à afficher (`auth.*`), ou null si l'on peut l'envoyer. */
export function emailIssue(email: string): 'auth.emailRequired' | 'auth.emailInvalid' | null {
  const trimmed = email.trim();
  if (!trimmed) return 'auth.emailRequired';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? null : 'auth.emailInvalid';
}
