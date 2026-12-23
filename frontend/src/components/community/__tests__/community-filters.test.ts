import { feedQuery, normalizeSearch, parseFeedFilters } from '../filters';

describe('filtres du fil dans l’adresse', () => {
  it('aller et retour : le même fil au retour d’une publication', () => {
    const filters = { type: 'QUESTION', category: 'REPTILE', q: 'mue difficile' } as const;
    const query = feedQuery(filters);
    expect(query).toBe('?type=questions&espece=reptiles&q=mue+difficile');
    expect(parseFeedFilters(new URLSearchParams(query))).toEqual(filters);
    expect(feedQuery({})).toBe('');
  });

  it('valeurs inconnues ignorées', () => {
    expect(parseFeedFilters(new URLSearchParams('type=videos&espece=dragons&q=%20a%20'))).toEqual({ type: null, category: null, q: null });
  });

  it('recherche : espaces réduits, 2 à 80 caractères comme l’API', () => {
    expect(normalizeSearch('  gecko \n léopard ')).toBe('gecko léopard');
    expect(normalizeSearch('g')).toBeNull();
    expect(normalizeSearch(null)).toBeNull();
    expect(normalizeSearch('x'.repeat(120))).toHaveLength(80);
  });
});
