/**
 * Message à montrer sur l'écran SUIVANT (« Kaa a été supprimé » après le retour à la liste) : une
 * confirmation posée dans l'état de la page qu'on quitte disparaît avec elle.
 */
const KEY = 'captivia:flash';

export function setFlash(message: string): void {
  try {
    window.sessionStorage.setItem(KEY, message);
  } catch {
    /* stockage refusé : le message n'est qu'une confirmation */
  }
}

/** Lit le message en attente et l'efface : il ne s'affiche qu'une fois. */
export function takeFlash(): string | null {
  try {
    const message = window.sessionStorage.getItem(KEY);
    if (message) window.sessionStorage.removeItem(KEY);
    return message;
  } catch {
    return null;
  }
}
