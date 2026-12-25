import { feedQuery, normalizeSearch, parseFeedFilters } from '../filters';

describe('filtres du fil dans l’adresse', () => {
  it('aller et retour : le même fil au retour d’une publication', () => {
    const filters = { type: 'QUESTION', category: 'REPTILE', q: 'mue difficile' } as const;
    const query = feedQuery(filters);
    expect(query).toBe('?type=questions&espece=reptiles&q=mue+difficile');
    expect(parseFeedFilters(new URLSearchParams(query))).toEqual({ ...filters, scope: 'all', within: 'posts' });
    expect(feedQuery({})).toBe('');
  });

  it('fil « Abonnements », et recherche parmi les membres ou les espèces', () => {
    expect(feedQuery({ scope: 'following' })).toBe('?fil=abonnements');
    expect(parseFeedFilters(new URLSearchParams('fil=abonnements')).scope).toBe('following');
    expect(feedQuery({ q: 'nac', within: 'members' })).toBe('?q=nac&dans=membres');
    expect(parseFeedFilters(new URLSearchParams('q=gecko&dans=themes')).within).toBe('topics');
    // Une recherche porte sur toute la communauté, jamais sur les seuls abonnements.
    expect(feedQuery({ q: 'nac', scope: 'following' })).toBe('?q=nac');
  });

  it('valeurs inconnues ignorées', () => {
    expect(parseFeedFilters(new URLSearchParams('type=videos&espece=dragons&q=%20a%20'))).toEqual({ type: null, category: null, q: null, scope: 'all', within: 'posts' });
  });

  it('recherche : espaces réduits, 2 à 80 caractères comme l’API', () => {
    expect(normalizeSearch('  gecko \n léopard ')).toBe('gecko léopard');
    expect(normalizeSearch('g')).toBeNull();
    expect(normalizeSearch(null)).toBeNull();
    expect(normalizeSearch('x'.repeat(120))).toHaveLength(80);
  });
});
