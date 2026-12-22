/**
 * Ce que l'app garde dans localStorage et qui appartient à la personne connectée : lien privé de
 * l'agenda, brouillon d'atelier, plans, records de quiz… Tout ce qui porte le préfixe de l'app part
 * avec la session, sauf les réglages de l'appareil ci-dessous : une clé oubliée ici est effacée,
 * jamais montrée au compte suivant.
 */
const DEVICE_KEYS = new Set([
  'captivia.theme',
  // Langue de l'app native, lue par son amorce (scripts/build-mobile.mjs).
  'captivia.locale',
  'captivia.installInvite',
  'captivia.chunkReload',
  'captivia.community',
  'captivia.community.autoload',
  // Retirés par leur propre déroulé de déconnexion, qui a besoin de les lire.
  'captivia.push.token',
  'captivia.offlineHeld',
]);

export function forgetPersonalEntries(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (/^captivia[.:]/.test(key) && !DEVICE_KEYS.has(key)) localStorage.removeItem(key);
    }
  } catch {
    // Stockage bloqué : rien n'y a été écrit.
  }
}
