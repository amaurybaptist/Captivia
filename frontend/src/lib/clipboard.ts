/**
 * Copie d'un texte. `navigator.clipboard` n'existe qu'en contexte sécurisé, ce que l'app iOS
 * (`capacitor://localhost`) n'est pas toujours : repli sur la sélection d'un champ hors écran.
 */
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Refusé par le navigateur : on tente la sélection.
    }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position:fixed;top:0;left:-9999px;font-size:16px';
  const focused = document.activeElement;
  // Dans une modale, le focus est piégé : le champ est ajouté à côté de l'élément actif.
  (focused?.parentElement ?? document.body).appendChild(field);
  field.select();
  field.setSelectionRange(0, text.length);
  const copied = typeof document.execCommand === 'function' && document.execCommand('copy');
  field.remove();
  if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  if (!copied) throw new Error('copy refused');
}
