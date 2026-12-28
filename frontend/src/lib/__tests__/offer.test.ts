import { readFileSync } from 'node:fs';
import path from 'node:path';
import { OFFER_FEATURES, OFFER_KEYS } from '../offer';
import { isShipped } from '../shipped-features';

const rank = { false: 0, one: 1, true: 1, unlimited: 2 } as const;

describe('offre', () => {
  const byKey = Object.fromEntries(OFFER_FEATURES.map((feature) => [feature.key, feature]));

  it('un animal sans Premium, plusieurs avec', () => {
    expect(byKey.animals).toMatchObject({ guest: 'one', free: 'one', premium: 'unlimited' });
  });

  it('carnet, rappels, fiches et atelier : ouverts sans compte', () => {
    for (const key of ['record', 'reminders', 'species', 'habitat']) expect(byKey[key].guest).toBe(true);
  });

  it('accès vétérinaire, page publique, projets d’habitat et reproduction : Premium seulement', () => {
    const premiumOnly = OFFER_FEATURES.filter((feature) => !feature.free && feature.premium).map((feature) => feature.key);
    expect(premiumOnly).toEqual(['vetQr', 'medicalFilters', 'clinicalVisit', 'publicPage', 'habitatProjects', 'breeding']);
  });

  it('chaque formule comprend au moins la précédente', () => {
    for (const { guest, free, premium } of OFFER_FEATURES) {
      expect(rank[`${free}`]).toBeGreaterThanOrEqual(rank[`${guest}`]);
      expect(rank[`${premium}`]).toBeGreaterThanOrEqual(rank[`${free}`]);
    }
  });

  it.each(['dangers', 'readings', 'expenses', 'sitter', 'lost'] as const)('%s : annoncée seulement une fois livrée', (key) => {
    expect(key in byKey).toBe(isShipped(key));
  });

  it.each(['fr', 'en', 'es', 'de', 'it', 'pt'])('%s : chaque ligne a son libellé, sans libellé en trop', (locale) => {
    const { plans } = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', `${locale}.json`), 'utf8'));
    expect(Object.keys(plans.features).sort()).toEqual([...OFFER_KEYS].sort());
  });
});
