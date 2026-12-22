/**
 * Documents HTML autonomes remis par l'app native, où `window.print()` est sans effet : styles inclus,
 * lisibles dans tout navigateur et imprimables en PDF. L'envoi passe par `saveOrShareFile`.
 */
import { fileSlug } from './save-file';

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Document HTML autonome : `bodyHtml` est le balisage déjà rendu (échappé) par React. */
export function buildCarnetHtml({
  lang,
  title,
  css,
  bodyHtml,
}: {
  lang: string;
  title: string;
  css: string;
  bodyHtml: string;
}): string {
  return [
    '<!doctype html>',
    `<html lang="${escapeHtml(lang)}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title>`,
    // Le CSS est une constante de l'app : on empêche seulement la fermeture prématurée de <style>.
    `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`,
    '</head>',
    `<body><main class="carnet-page">${bodyHtml}</main></body>`,
    '</html>',
  ].join('\n');
}

/** Nom de fichier sûr : `carnet-<nom>-<YYYY-MM-DD>.html` (ou `.json` pour l'export de données). */
export function carnetFileName(animalName: string, day: string, extension: 'html' | 'json' = 'html'): string {
  return `carnet-${fileSlug(animalName, 'animal')}-${day}.${extension}`;
}

const htmlFile = (fileName: string, html: string) => new File([html], fileName, { type: 'text/html' });

/** Le navigateur sait-il confier un fichier HTML à une autre application (messagerie, courriel) ? */
export function canShareCarnetOnWeb(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [htmlFile('carnet.html', '')] });
}

export async function shareCarnetOnWeb({ fileName, html, title }: { fileName: string; html: string; title: string }): Promise<void> {
  await navigator.share({ title, files: [htmlFile(fileName, html)] });
}
