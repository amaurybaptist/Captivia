/** Images attendues au plus : après une réponse de l'API, React peut afficher plus tard que la suivante. */
const MAX_FRAMES = 30;

/**
 * Place le focus une fois l'écran à jour : sur le champ refusé (le bouton d'envoi était désactivé),
 * ou sur ce qui remplace le bouton qui vient de disparaître.
 */
export function focusField(id: string): void {
  let frames = 0;
  const attempt = () => {
    const target = document.getElementById(id);
    target?.focus();
    frames += 1;
    if ((!target || document.activeElement !== target) && frames < MAX_FRAMES) requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}
