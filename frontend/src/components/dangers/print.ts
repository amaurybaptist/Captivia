import { buildCarnetHtml } from '@/lib/carnet-share';
import { saveOrShareFile } from '@/lib/save-file';
import { FRIDGE_CSS, FRIDGE_PAGE_CSS } from './fridge-styles';

/** App mobile : la liste pour le frigo part en fichier, `window.print()` y étant sans effet. */
export async function shareFridgeList(node: HTMLElement, { lang, title, filename }: { lang: string; title: string; filename: string }): Promise<void> {
  const html = buildCarnetHtml({ lang, title, css: FRIDGE_CSS + FRIDGE_PAGE_CSS, bodyHtml: node.outerHTML });
  await saveOrShareFile(new Blob([html], { type: 'text/html;charset=utf-8' }), filename, title);
}
