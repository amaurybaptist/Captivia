/**
 * Message affiché après un changement de page ou de langue (« Langue enregistrée », « Rex a rejoint
 * votre compte ») : la page qui l'a produit n'existe plus quand il doit être lu. Clé i18n et valeurs,
 * jamais un texte : il s'affiche dans la langue d'arrivée. À poser juste avant la navigation ; lu une
 * fois par `AccountNotices`, à l'arrivée.
 */
const KEY = 'captivia.flash';

export interface Flash {
  key: string;
  values?: Record<string, string | number>;
  tone?: 'success' | 'info';
  /** À n'afficher que sur cette page (sans langue), quand une page intermédiaire peut s'intercaler. */
  to?: string;
}

export function setFlash(flash: Flash): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(flash));
  } catch {
    // Stockage indisponible : l'action a eu lieu, seul le mot de confirmation manque.
  }
}

export function takeFlash(pathname?: string): Flash | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const flash = JSON.parse(raw) as Partial<Flash> | null;
    if (flash?.to && flash.to !== pathname) return null;
    sessionStorage.removeItem(KEY);
    return flash && typeof flash.key === 'string' ? (flash as Flash) : null;
  } catch {
    return null;
  }
}
