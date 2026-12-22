/** Ce que l'appareil permet pour les notifications du site (hors application native). */

/** iPhone et iPad (l'iPad se présente comme un Mac, mais il a un écran tactile). */
export function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** Site ouvert depuis l'écran d'accueil (PWA). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
}

/** Sur iPhone, Safari n'autorise les notifications qu'à un site ajouté à l'écran d'accueil. */
export function needsHomeScreen(): boolean {
  return isIosBrowser() && !isStandalone();
}
