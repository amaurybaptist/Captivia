/**
 * Ajoute ou remplace la photo d'un animal du quiz, depuis Wikimedia Commons ou iNaturalist.
 *
 *   node scripts/add-quiz-photo.mjs "Lynx lynx" "File:Lynx lynx poing.jpg"
 *   node scripts/add-quiz-photo.mjs "Lynx lynx" https://www.inaturalist.org/observations/123 [--photo 2]
 *
 * --dry-run        affiche la fiche sans rien écrire
 * --synonym "…"    nom employé par iNaturalist quand il diffère du nôtre
 *
 * La licence est lue à la source (CC0, CC BY, CC BY-SA ou domaine public, sinon refus). La photo est
 * réduite à 800 px, convertie en WebP et inscrite dans `image-assets.json` avec son auteur. Regardez
 * la photo : le script ne sait pas si c'est le bon animal. Ensuite :
 * `node scripts/build-quiz-catalogs.mjs --prune`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestFile = path.join(root, 'src/lib/quiz/image-assets.json');
const MAX_SIDE = 800;
/** Première taille et première qualité dont le résultat tient dans le budget (une texture fine pèse lourd). */
const STEPS = [[MAX_SIDE, 72], [MAX_SIDE, 62], [MAX_SIDE, 52], [MAX_SIDE, 42], [640, 42]];
const BUDGET = 110 * 1024;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'dry-run': { type: 'boolean' }, synonym: { type: 'string' }, photo: { type: 'string', default: '1' } },
});
const [taxon, reference] = positionals;
const observation = /^https:\/\/www\.inaturalist\.org\/observations\/(\d+)$/.exec(reference ?? '')?.[1];
if (!/^[A-Z][a-z]+( [a-z]+){0,2}$/.test(taxon ?? '') || !(observation || /^File:.+/.test(reference ?? ''))) {
  console.error('Usage : node scripts/add-quiz-photo.mjs "<nom scientifique>" "File:<fichier Commons>" | <adresse d\'une observation iNaturalist>');
  process.exit(1);
}

const get = async (url) => {
  const response = await fetch(url, { headers: { 'User-Agent': 'quiz-photo-import/1.0' }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response;
};
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

async function fromCommons(file) {
  const text = (field) =>
    String(field?.value ?? '')
      .replace(/<[^>]*>/g, ' ')
      .replaceAll('&amp;', '&')
      .replace(/&(?:quot|#34);/g, '"')
      .replace(/&(?:#39|apos);/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', titles: file, prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: '1280' });
  const page = (await (await get(`https://commons.wikimedia.org/w/api.php?${query}`)).json()).query?.pages?.[0];
  const info = page?.imageinfo?.[0];
  if (!info) throw new Error(`Fichier introuvable sur Commons : ${file}`);
  const meta = info.extmetadata;
  const licenseName = text(meta.LicenseShortName).replace(/^CC0$/i, 'CC0 1.0');
  return {
    sourceType: 'commons-manual',
    download: info.thumburl ?? info.url,
    sourcePage: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replaceAll(' ', '_')).replaceAll('%3A', ':')}`,
    title: page.title.replace(/^File:/, ''),
    creator: text(meta.Artist).replace(/^photo(?:graphy captured|graphed)? by /i, ''),
    licenseName,
    licenseUrl: /^public domain$/i.test(licenseName) ? 'https://creativecommons.org/publicdomain/mark/1.0/' : text(meta.LicenseUrl).replace(/^http:/, 'https:').replace(/\/?(?:deed\.\w+)?$/, '/'),
    description: text(meta.ImageDescription),
  };
}

async function fromINaturalist(id) {
  const row = (await (await get(`https://api.inaturalist.org/v1/observations/${id}`)).json()).results?.[0];
  const photo = row?.photos?.[Number(options.photo) - 1];
  if (!photo) throw new Error(`Observation ou photo introuvable : ${id}`);
  const expected = options.synonym ?? taxon;
  if (row.taxon?.name !== expected && !row.taxon?.name?.startsWith(`${expected} `)) throw new Error(`Animal identifié : ${row.taxon?.name ?? 'aucun'}, et non ${expected}`);
  const licences = {
    cc0: ['CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/'],
    'cc-by': ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'],
    'cc-by-sa': ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  };
  const [licenseName = photo.license_code ?? '', licenseUrl = ''] = licences[photo.license_code] ?? [];
  const creator = row.user?.name?.trim() || row.user?.login || '';
  return {
    sourceType: 'inaturalist-manual',
    download: photo.url.replace('/square.', '/large.'),
    sourcePage: `https://www.inaturalist.org/observations/${id}`,
    title: `${row.taxon.name}, observation ${id}`,
    creator,
    licenseName,
    licenseUrl,
    description: `iNaturalist, ${row.quality_grade} grade, photo ${photo.id}`,
  };
}

const { download, ...found } = observation ? await fromINaturalist(observation) : await fromCommons(reference);
if (!/^(?:CC0 1\.0|CC BY(?:-SA)? [0-9.]+|Public domain)$/i.test(found.licenseName) || !found.licenseUrl.startsWith('https://creativecommons.org/'))
  throw new Error(`Licence refusée : ${found.licenseName || 'inconnue'} (${found.licenseUrl || 'sans lien'})`);
if (!found.creator) throw new Error('Auteur absent : la photo ne peut pas être créditée.');

const source = Buffer.from(await (await get(download)).arrayBuffer());
let result;
for (const [side, quality] of STEPS) {
  result = await sharp(source)
    .rotate()
    .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .webp({ quality, effort: 6 }).toBuffer({ resolveWithObject: true });
  if (result.data.length <= BUDGET) break;
}
const digest = sha256(result.data);
const src = `/quiz/images/${taxon.toLowerCase().replaceAll(' ', '-')}-${digest.slice(0, 10)}.webp`;
const record = {
  src,
  width: result.info.width,
  height: result.info.height,
  bytes: result.data.length,
  sha256: digest,
  ...found,
  sourceSha256: sha256(source),
  changes: `Resized to ${MAX_SIDE} px at most and converted to WebP`,
};

if (options['dry-run']) console.log(JSON.stringify(record, null, 2));
else {
  const manifest = JSON.parse(await fs.readFile(manifestFile, 'utf8'));
  const previous = manifest[taxon]?.src;
  await fs.writeFile(path.join(root, 'public', src), result.data);
  if (previous && previous !== src) await fs.rm(path.join(root, 'public', previous), { force: true });
  manifest[taxon] = record;
  await fs.writeFile(manifestFile, `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`${taxon} : ${found.creator}, ${found.licenseName}, ${Math.round(record.bytes / 1024)} Ko. Regardez public${src}, puis lancez build-quiz-catalogs.mjs --prune.`);
}
