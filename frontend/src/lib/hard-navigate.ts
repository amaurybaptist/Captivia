/** Navigation pleine page (rechargement complet). Isolée dans un module pour pouvoir la simuler en test. */
export function hardNavigate(url: string): void {
  window.location.assign(url);
}

/** Rechargement de la page ouverte. */
export function hardReload(): void {
  window.location.reload();
}

/**
 * Un autre compte a pris la place : l'app repart de son accueil, sans repasser par la page ouverte,
 * dont l'adresse peut citer un animal de l'ancien compte.
 */
export function hardRestart(): void {
  const prefix = /^\/(?:fr|en|es|de|it|pt)(?=\/|$)/.exec(window.location.pathname)?.[0] ?? '';
  window.location.replace(`${prefix}/mes-animaux`);
}
