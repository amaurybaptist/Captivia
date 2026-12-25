import { useEffect, useRef } from 'react';

/** Adresse à reprendre sur l'écran de connexion (« Se connecter à ce compte »), lue une seule fois. */
const KEY = 'captivia.loginEmail';

export function rememberLoginEmail(email: string): void {
  try {
    sessionStorage.setItem(KEY, email);
  } catch {
    // ignoré : la personne ressaisit son adresse
  }
}

/** Champ rempli avec l'adresse laissée par l'inscription (« Se connecter à ce compte ») : une seule lecture. */
export function useLoginEmail(apply: (email: string) => void) {
  const taken = useRef(false);
  useEffect(() => {
    if (taken.current) return;
    taken.current = true;
    const known = takeLoginEmail();
    if (known) apply(known);
  }, [apply]);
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
