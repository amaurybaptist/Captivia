/**
 * Valeur déjà à l'écran quand la page s'installe. Sur un téléphone lent, on choisit et on écrit avant que
 * la page réponde ; React remettrait alors chaque liste à sa valeur de départ, sans rien dire.
 */
export const onScreen = (selector: string): string =>
  typeof document === 'undefined' ? '' : (document.querySelector<HTMLInputElement | HTMLSelectElement>(selector)?.value ?? '');
