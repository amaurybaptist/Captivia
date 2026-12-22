/**
 * Catalogues d'images du quiz : `src/lib/quiz/images/<thème>.json`, un fichier par thème, indexé par
 * nom scientifique. Source : `image-assets.json` (photos relues, licences comprises).
 *
 *   node scripts/build-quiz-catalogs.mjs            reconstruit les catalogues
 *   node scripts/build-quiz-catalogs.mjs --prune    retire aussi les photos qu'aucune question n'utilise
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quiz = path.join(root, 'src/lib/quiz');
const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const writeJson = (file, value) => fs.writeFile(file, `${JSON.stringify(value, null, 1)}\n`);

const manifest = await readJson(path.join(quiz, 'image-assets.json'));
const ranked = await readJson(path.join(root, '../backend/src/quiz/data/ranked.json'));
const taxaByCatalog = { photo: (await readJson(path.join(quiz, 'data/photo.json'))).map(({ taxon }) => taxon) };
for (const theme of ['birds', 'reptiles', 'insects', 'fish', 'mammals', 'unusual']) {
  const free = await readJson(path.join(quiz, `data/${theme}.json`));
  // Les parties classées montrent aussi leur photo ; la question et sa réponse restent côté serveur.
  taxaByCatalog[theme] = [...free, ...ranked.filter(({ category }) => category === theme)].map(({ taxon }) => taxon);
}

const used = new Set();
for (const [name, taxa] of Object.entries(taxaByCatalog)) {
  const catalog = {};
  for (const taxon of [...new Set(taxa)].sort()) {
    const image = manifest[taxon];
    assert.ok(image, `${taxon} : aucune photo`);
    assert.match(image.src, /^\/quiz\/images\/[a-z0-9-]+\.webp$/, taxon);
    assert.match(image.sourcePage, /^https:\/\/(?:commons\.wikimedia\.org\/wiki\/File:|www\.inaturalist\.org\/observations\/\d+$)/, taxon);
    assert.match(image.licenseName, /^CC0 1\.0$|^CC BY(?:-SA)? [0-9.]+$|^Public domain$/i, taxon);
    assert.match(image.licenseUrl, /^https:\/\/creativecommons\.org\//, taxon);
    assert.ok(image.creator?.trim() && image.title?.trim(), taxon);
    if (!used.has(taxon)) {
      const bytes = await fs.readFile(path.join(root, 'public', image.src));
      assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), image.sha256, taxon);
      used.add(taxon);
    }
    const { src, width, height, title, creator, licenseName, licenseUrl, sourcePage } = image;
    catalog[taxon] = { src, width, height, title, creator, licenseName, licenseUrl, sourcePage };
  }
  await fs.mkdir(path.join(quiz, 'images'), { recursive: true });
  await writeJson(path.join(quiz, `images/${name}.json`), catalog);
}

const unused = Object.keys(manifest).filter((taxon) => !used.has(taxon));
if (process.argv.includes('--prune')) {
  for (const taxon of unused) {
    await fs.rm(path.join(root, 'public', manifest[taxon].src), { force: true });
    delete manifest[taxon];
  }
  await writeJson(path.join(quiz, 'image-assets.json'), manifest);
}
console.log(`${used.size} animaux illustrés, ${unused.length} photos sans question${process.argv.includes('--prune') ? ' (retirées)' : ''}.`);
