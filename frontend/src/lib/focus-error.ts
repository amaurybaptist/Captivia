/** Place le focus sur le champ refusé, une fois l'erreur affichée (le bouton d'envoi était désactivé). */
export function focusField(id: string): void {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}
