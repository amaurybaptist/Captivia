import fs from 'node:fs';
import path from 'node:path';
import { LEGAL_AUTHORITIES } from '@/content/legal-sources';

// Les fichiers de réglementation ne portent que des codes : chacun doit avoir sa phrase dans les six langues.
const DATA = path.resolve(__dirname, '../../../../backend/prisma/legislation');
const MESSAGES = path.resolve(__dirname, '../../../messages');
/** Codes sans phrase propre : l'un choisit une autre tournure, les autres ont la leur dans le bloc européen. */
const ELSEWHERE = new Set(['adults_only', 'eu_travel', 'eu_chip_dog_2036', 'eu_chip_cat_2041', 'eu_ban_2027']);

type Rule = { regime?: string | null; above?: string | null };
type File = {
  country: string;
  authority: { name: string; url: string };
  entries: (Rule & { conditions: string[]; reasonCode?: string | null; variants: (Rule & { code: string })[] })[];
  breedRules: { rule: string }[];
};
const files = fs
  .readdirSync(DATA)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')) as File);

const used = new Set<string>();
for (const { country, entries, breedRules } of files) {
  if (country.includes('-')) used.add(`region.${country}`);
  for (const entry of entries) {
    for (const rule of [entry, ...entry.variants]) {
      if (rule.regime && !['free_up_to'].includes(rule.regime)) used.add(`rule.${rule.regime}`);
      if (rule.above) used.add(`above.${rule.above}`);
    }
    entry.variants.forEach((v) => used.add(`variant.${v.code}`));
    entry.conditions.filter((c) => !ELSEWHERE.has(c)).forEach((c) => used.add(`condition.${c}`));
    if (entry.reasonCode) used.add(`unknown.${entry.reasonCode}`);
  }
  breedRules.forEach((b) => used.add(`breed.${b.rule}`));
}

describe.each(['fr', 'en', 'de', 'es', 'it', 'pt'])('codes de réglementation en %s', (locale) => {
  const law = JSON.parse(fs.readFileSync(path.join(MESSAGES, `${locale}.json`), 'utf8')).species.law;
  it('ont tous une phrase', () => {
    expect(used.size).toBeGreaterThan(20);
    const missing = [...used].filter((key) => {
      const [group, code] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
      return typeof law[group]?.[code] !== 'string';
    });
    expect(missing).toEqual([]);
  });
});

it('l’administration indiquée est la même avec ou sans texte cité', () => {
  for (const { country, authority } of files.filter((f) => f.country !== 'EU')) {
    expect(LEGAL_AUTHORITIES.find((a) => a.country === country)).toMatchObject(authority);
  }
});
