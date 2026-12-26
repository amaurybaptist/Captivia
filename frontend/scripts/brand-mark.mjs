/**
 * Logo maître D-15, proposition n°14 choisie le 26 décembre 2026.
 * Géométrie vectorielle unique partagée par BrandMark, les icônes web et mobiles.
 */
import { readFileSync } from 'node:fs';

const design = JSON.parse(readFileSync(new URL('../src/components/ui/brand-mark.json', import.meta.url), 'utf8'));

/** Jetons de l'interface et fond neutre du logo. Les couleurs du symbole restent fixes. */
export const TOKEN = {
  paper: '#F6F3EC',
  onAccent: '#FFFDF8',
  accent: '#2F5D46',
  accentDark: '#8CC5A2',
  inkDark: '#121714',
  brandBg: '#FFFDF8',
};

export function brandBody({ simple = false } = {}) {
  return design.shapes.filter((shape) => !simple || !shape.detail)
    .map(({ d, fill }) => `<path d="${d}" fill="${fill}"/>`).join('\n');
}

/** Motif centré. À 1, diamètre ≈ 80 % du carré ; à .78, zone sûre adaptative. */
export function mark({ scale = 1, simple = false } = {}) {
  return `<g transform="translate(512 512) scale(${3.65 * scale}) translate(-120 -120)">
    ${brandBody({ simple })}
  </g>`;
}

/** Silhouette évidée, dédiée aux notifications où seules les valeurs alpha comptent. */
export const notificationMark = `<g transform="translate(512 512) scale(3.9) translate(-120 -120)" fill="white">
  <path d="M156 13C100-5 38 29 17 77 5 103 11 124 31 139c24 20 52 15 68-7 12-17 13-38 17-62 6-29 17-44 40-57Z"/>
  <path d="M141 24c39-9 83 39 91 88 10 54-22 96-69 114 22-20 21-45 5-64-17-24-57-33-78-43 20-16 29-34 34-56 4-17 7-32 17-39Z"/>
  <path d="M10 115C5 164 30 205 80 222c-25-21-26-42-6-62-29 3-48-19-64-45Z"/>
  <path d="M56 202c20-27 56-46 113-37-15 44-60 71-113 37Z"/>
</g>`;

export const svg = (size, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`);
