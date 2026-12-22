/**
 * Identifiant choisi par l'appareil pour ce qu'il crée : le même envoi répété (réseau lent, double appui,
 * « Rétablir ») retrouve la même ligne côté API.
 */
export function newId(): string {
  // `randomUUID` n'existe que sur une page sécurisée ; l'aperçu local sur téléphone ne l'est pas.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
