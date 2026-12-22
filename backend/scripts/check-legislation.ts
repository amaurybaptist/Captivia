/**
 * Contrôle des citations de prisma/legislation/*.json : chaque extrait doit figurer mot pour mot dans
 * le texte officiel. À relancer à chaque mise à jour (docs/LEGISLATION.md). N'écrit rien, sauf avec --doc.
 *
 *   npm run check:legislation                     rouvre chaque texte à son adresse
 *   npm run check:legislation -- FR LU            seulement ces fichiers
 *   npm run check:legislation -- --from <dossier> lit <dossier>/<PAYS>/<id>.txt et compare l'empreinte
 *   npm run check:legislation -- --doc            réécrit la liste des textes de docs/LEGISLATION.md
 *
 * Sort en erreur si un extrait manque dans un texte lu. Un texte impossible à lire (page en
 * JavaScript, PDF, accès refusé) est listé : il reste à ouvrir à la main.
 */
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import {
  readLegislationFiles,
  type LegalText,
  type LegislationFile,
} from '../prisma/import-legislation';

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(parseInt(code, 16)),
    )
    .replace(/&#(\d+);/g, (_, code: string) =>
      String.fromCodePoint(Number(code)),
    )
    .replace(
      /&([a-z]+);/gi,
      (entity, name: string) => ENTITIES[name.toLowerCase()] ?? entity,
    );
}

/** Lettres et chiffres seulement : la mise en page d'une source change, pas ses mots. */
export const words = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');

export const fingerprint = (text: string) =>
  createHash('sha256').update(text.replace(/\s+/g, ' ').trim()).digest('hex');

export function missingExcerpts(
  file: LegislationFile,
  text: LegalText,
  content: string,
): string[] {
  const haystack = words(content);
  return Object.entries(file.excerpts)
    .filter(
      ([, excerpt]) =>
        excerpt.text === text.id && !haystack.includes(words(excerpt.quote)),
    )
    .map(([key, excerpt]) => `${key} (${excerpt.article})`);
}

export const DOC = path.resolve(__dirname, '../../docs/LEGISLATION.md');
const MARK = '<!-- textes : npm run check:legislation -- --doc -->';

/** Liste des textes lus et de ceux qui n'ont pas pu l'être, par pays. */
export function textsList(files: LegislationFile[]): string {
  const cell = (value: string) => value.replace(/\|/g, '\\|');
  return files
    .map((file) =>
      [
        `### ${file.country} (consulté le ${file.checkedOn})`,
        '',
        '| Texte | Version lue |',
        '| --- | --- |',
        ...file.texts.map(
          (text) => `| [${cell(text.title)}](${text.url}) | ${text.version} |`,
        ),
        ...(file.notOpened.length > 0
          ? [
              '',
              'Non lus :',
              '',
              ...file.notOpened.map((text) => `- ${text.title} : ${text.why}`),
            ]
          : []),
      ].join('\n'),
    )
    .join('\n\n');
}

/** Document avec sa liste à jour : tout ce qui suit la marque est réécrit. */
export function withTextsList(doc: string, files: LegislationFile[]): string {
  return `${doc.slice(0, doc.indexOf(MARK) + MARK.length)}\n\n${textsList(files)}\n`;
}

async function open(text: LegalText): Promise<string | null> {
  try {
    const response = await fetch(text.openedFrom, {
      headers: {
        Accept: 'application/xhtml+xml, text/html',
        'Accept-Language': text.lang,
      },
      signal: AbortSignal.timeout(60_000),
    });
    if (
      !response.ok ||
      !/html|xml|text\/plain/.test(response.headers.get('content-type') ?? '')
    )
      return null;
    return htmlToText(await response.text());
  } catch {
    return null;
  }
}

async function main(args: string[]) {
  if (args.includes('--doc')) {
    const doc = fs.readFileSync(DOC, 'utf-8');
    fs.writeFileSync(DOC, withTextsList(doc, readLegislationFiles()));
    return;
  }
  const from = args.includes('--from')
    ? args[args.indexOf('--from') + 1]
    : null;
  const only = args.filter((arg) => /^[A-Z]{2}(-[A-Z]{3})?$/.test(arg));
  let failures = 0;
  for (const file of readLegislationFiles().filter(
    (f) => only.length === 0 || only.includes(f.country),
  )) {
    for (const text of file.texts) {
      const saved = from
        ? path.join(from, file.country, `${text.id}.txt`)
        : null;
      const content = saved
        ? fs.existsSync(saved)
          ? fs.readFileSync(saved, 'utf-8')
          : null
        : await open(text);
      const label = `${file.country} ${text.id} (version du ${text.version})`;
      if (content === null) {
        console.log(`À OUVRIR  ${label} : ${text.url}`);
        continue;
      }
      const missing = missingExcerpts(file, text, content);
      const changed = saved && fingerprint(content) !== text.sha256;
      if (missing.length > 0 || changed) failures++;
      console.log(
        `${missing.length > 0 ? 'ABSENT   ' : changed ? 'MODIFIÉ  ' : 'OK       '} ${label}${missing.length > 0 ? ` : ${missing.join(', ')}` : ''}`,
      );
    }
  }
  if (failures > 0) process.exitCode = 1;
}

if (require.main === module) void main(process.argv.slice(2));
