import { reminderOf, type LegislationDetails, type LegislationItem } from '@/lib/legislation';

const citation = { article: 'art. 1', quote: 'extrait', lang: 'fr', text: { title: 'Texte', url: 'https://example.org/', version: '2026-01-01' } };
const line = (details: Partial<LegislationDetails>, country = 'BE-BRU'): LegislationItem => ({ country, details: { citations: [citation], ...details } });
const kind = (...items: LegislationItem[]) => reminderOf(items)?.reminder ?? null;

describe('rappel avant d’ajouter un animal', () => {
  it('suit le régime, le plus contraignant d’abord', () => {
    expect(kind(line({ regime: 'declaration' }), line({ regime: 'prohibited' }, 'BE-WAL'))).toBe('prohibited');
    expect(kind(line({ regime: 'free' }))).toBeNull();
  });
  it('dit une interdiction d’acquérir ou une démarche même sans régime établi', () => {
    expect(kind(line({ regime: null, reasonCode: 'acquisition_banned' }))).toBe('acquisition');
    expect(kind(line({ regime: null, reasonCode: 'first_animal_formality' }))).toBe('formality');
    expect(kind(line({ regime: null, reasonCode: 'annex_unread' }))).toBeNull();
  });
  it('se tait sans texte cité et pour une forme domestique', () => {
    expect(kind({ country: 'BE-BRU', details: { regime: 'prohibited' } })).toBeNull();
    expect(kind(line({ regime: 'authorisation', variants: [{ code: 'domestic_form', regime: 'domestic' }] }))).toBeNull();
  });
});
