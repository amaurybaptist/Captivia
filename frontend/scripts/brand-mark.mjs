/**
 * Logo maître D-15 : proposition n°14, redessinée le 27 décembre 2026 (cercle plein, trois formes emboîtées).
 * Géométrie vectorielle unique partagée par BrandMark, les icônes web et mobiles.
 */
import { readFileSync } from 'node:fs';

const design = JSON.parse(readFileSync(new URL('../src/components/ui/brand-mark.json', import.meta.url), 'utf8'));

export const brandViewBox = design.viewBox;

/** Jetons de l'interface et fond neutre du logo. Les couleurs du symbole restent fixes. */
export const TOKEN = {
  paper: '#F6F3EC',
  onAccent: '#FFFDF8',
  accent: '#2F5D46',
  accentDark: '#8CC5A2',
  inkDark: '#121714',
  brandBg: '#FFFDF8',
};

/** `simple` : version des petites tailles, avec sa propre géométrie (interstices plus larges, sans écailles). */
export function brandBody({ simple = false } = {}) {
  return (simple ? design.smallShapes : design.shapes)
    .map(({ d, fill }) => `<path d="${d}" fill="${fill}"/>`).join('\n');
}

/** Motif centré. À 1, diamètre ≈ 80 % du carré ; à .78, zone sûre adaptative. */
export function mark({ scale = 1, simple = false } = {}) {
  return `<g transform="translate(512 512) scale(${1.703 * scale}) translate(-256 -256)">
    ${brandBody({ simple })}
  </g>`;
}

/** Silhouette évidée, dédiée aux notifications où seules les valeurs alpha comptent. */
const [, coral, paw, teal, eye, pupil, leafTop, leafBottom] = design.smallShapes.map(({ d }) => d);
export const notificationMark = `<g transform="translate(512 512) scale(1.82) translate(-256 -256)" fill="white" fill-rule="evenodd">
  <path d="${coral}${paw}"/>
  <path d="${teal}${eye}${pupil}"/>
  <path d="${leafTop}"/>
  <path d="${leafBottom}"/>
</g>`;

export const svg = (size, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`);
