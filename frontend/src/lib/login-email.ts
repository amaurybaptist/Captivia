/** Adresse à reprendre sur l'écran de connexion (« Se connecter à ce compte »), lue une seule fois. */
const KEY = 'captivia.loginEmail';

export function rememberLoginEmail(email: string): void {
  try {
    sessionStorage.setItem(KEY, email);
  } catch {
    // ignoré : la personne ressaisit son adresse
  }
}

export function takeLoginEmail(): string {
  try {
    const email = sessionStorage.getItem(KEY) ?? '';
    sessionStorage.removeItem(KEY);
    return email;
  } catch {
    return '';
  }
}
