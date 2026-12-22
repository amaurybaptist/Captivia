/**
 * Logo provisoire (décision D-15) : géométrie et couleurs partagées par les icônes de l'app
 * (make-mobile-assets.mjs) et du site (make-web-icons.mjs).
 */

/** Jetons de la direction artistique (DESIGN.md § 3.1). */
export const TOKEN = {
  paper: '#F6F3EC',
  onAccent: '#FFFDF8',
  accent: '#2F5D46', // mousse (clair)
  accentDark: '#8CC5A2', // mousse (sombre)
  inkDark: '#121714', // papier sombre
  amber: '#E7A64B', // pastille du logo provisoire
};

/** Géométrie du logo provisoire (viewBox 1024 × 1024, public/brand/captivia-mark.svg). */
export const LEAF_PATH =
  'M512 232C712 292 788 468 740 640C700 780 584 832 512 792C440 832 324 780 284 640C236 468 312 292 512 232Z';
export const VEIN_MIDRIB = 'M512 330V790';
export const VEIN_SIDES =
  'M512 520C456 508 410 470 384 420M512 620C450 608 400 568 372 516M512 520C568 508 614 470 640 420M512 620C574 608 624 568 652 516';
export const DOT = { cx: 742, cy: 282, r: 48 };

/** Motif complet, centré sur (512, 512) puis réduit de `scale`. */
export function mark({ leaf, vein, dot, scale = 1 }) {
  const t = `translate(512 512) scale(${scale}) translate(-512 -512)`;
  return `<g transform="${t}">
    <path d="${LEAF_PATH}" fill="${leaf}"/>
    <path d="${VEIN_MIDRIB}" stroke="${vein}" stroke-width="34" stroke-linecap="round" fill="none"/>
    <path d="${VEIN_SIDES}" stroke="${vein}" stroke-width="26" stroke-linecap="round" fill="none"/>
    ${dot ? `<circle cx="${DOT.cx}" cy="${DOT.cy}" r="${DOT.r}" fill="${dot}"/>` : ''}
  </g>`;
}

export const svg = (size, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`);
