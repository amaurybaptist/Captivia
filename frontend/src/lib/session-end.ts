/**
 * Pourquoi la session s'est terminée sans que la personne l'ait demandé (déconnexion à distance, mot
 * de passe changé ailleurs, 30 jours d'absence). Sans ce mot, elle retrouvait l'accueil d'un nouveau
 * venu et pouvait croire son carnet perdu. Gardé pour l'onglet seulement.
 */
const KEY = 'captivia.sessionEnd';

export interface SessionEnd {
  /** `everywhere` : la personne vient de déconnecter tous ses appareils. */
  reason: 'ended' | 'everywhere';
  /** Adresse masquée (`m•••@example.com`) ; l'adresse entière ne reste pas sur l'appareil. */
  email: string | null;
  /** Session sans compte : « reconnectez-vous » n'aurait aucun sens. */
  guest: boolean;
}

export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return at < 1 ? '•••' : `${email[0]}•••${email.slice(at)}`;
}

export function noteSessionEnd(
  reason: SessionEnd['reason'],
  user: { email?: string | null; isGuest?: boolean } | null,
): void {
  if (!user) return;
  const note: SessionEnd = { reason, email: user.email ? maskEmail(user.email) : null, guest: user.isGuest === true };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(note));
  } catch {
    // Stockage indisponible : l'écran de connexion s'affiche sans explication.
  }
}

export function readSessionEnd(): SessionEnd | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<SessionEnd> | null;
    if (!raw || (raw.reason !== 'ended' && raw.reason !== 'everywhere')) return null;
    return { reason: raw.reason, email: typeof raw.email === 'string' ? raw.email : null, guest: raw.guest === true };
  } catch {
    return null;
  }
}

export function clearSessionEnd(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignoré
  }
}
