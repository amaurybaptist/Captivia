import { escapeHtml } from '@/lib/carnet-share';

export interface PrintableLine {
  name: string;
  why: string;
  quantity: string | null;
  checked: boolean;
  /** Repère sur le plan. */
  number?: number;
  /** « Facultatif », le cas échéant. */
  note?: string;
}

export interface PrintableHabitat {
  heading: string;
  /** Balisage SVG du plan, déjà rendu (échappé) par React. */
  planSvg: string;
  groups: { title: string; lines: PrintableLine[] }[];
  link: string;
}

/** Couleurs fixes : le plan du site s'appuie sur les variables du thème, absentes du fichier remis. */
export const HABITAT_CSS = `
:root{--ink:#17211b;--ink-2:#4b574f;--ink-3:#7b867e;--line:#cfd6d0;--surface:#fff;--sunken:#eef1ee;--accent:#2f6b47;--accent-soft:#dcebe1;--accent-text:#24573a;--on-accent:#fff;--warn:#a3590c;--font-mono:ui-monospace,Menlo,Consolas,monospace}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{max-width:46rem;margin:0 auto;padding:24px 16px}
h1{font-size:1.5rem;line-height:1.25;margin:0 0 16px}
h2{font-size:1.1rem;margin:24px 0 0;padding-bottom:6px;border-bottom:1px solid var(--ink)}
svg{display:block;width:100%;height:auto;max-height:22rem}
ul{list-style:none;margin:0;padding:0}
li{display:grid;grid-template-columns:1.75rem 1fr;padding:8px 0;border-bottom:1px solid var(--line);break-inside:avoid}
li p{margin:0;color:var(--ink-2);font-size:.9rem}
b{font-weight:600}
.q,.n{font-family:var(--font-mono);font-size:.9rem}
.q{margin-left:.75rem}
.n{color:var(--accent-text);margin-right:.5rem}
.l{margin-top:24px;font-size:.85rem;overflow-wrap:anywhere}
@page{size:A4;margin:16mm}
@media print{main{padding:0;max-width:none}}
`;

/** Corps du document remis par l'app : plan coté puis liste par rayon, cases comprises. */
export function habitatBodyHtml({ heading, planSvg, groups, link }: PrintableHabitat): string {
  const line = (entry: PrintableLine) =>
    `<li><span aria-hidden="true">${entry.checked ? '☑' : '☐'}</span><div>` +
    (entry.number === undefined ? '' : `<span class="n">${entry.number}</span>`) +
    `<b>${escapeHtml(entry.name)}</b>` +
    (entry.quantity ? `<span class="q">${escapeHtml(entry.quantity)}</span>` : '') +
    `<p>${escapeHtml(entry.why)}${entry.note ? ` (${escapeHtml(entry.note)})` : ''}</p></div></li>`;
  return [
    `<h1>${escapeHtml(heading)}</h1>`,
    planSvg,
    ...groups.map((group) => `<section><h2>${escapeHtml(group.title)}</h2><ul>${group.lines.map(line).join('')}</ul></section>`),
    `<p class="l"><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
  ].join('\n');
}
