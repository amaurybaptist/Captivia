import { isPartialAnswer } from './public-cache.interceptor';

describe('isPartialAnswer', () => {
  it.each([
    [{ key: 1, name: 'Chat' }],
    [[]],
    [{ products: [], count: 0, page: 1 }],
    [{ speciesPlus: { status: 'disabled' } }],
    [{ pubmedAvailable: true }],
  ])('%j : complète, conservable', (body) => {
    expect(isPartialAnswer(body)).toBe(false);
  });

  it.each([
    [null],
    [undefined],
    [{ degraded: true }],
    [{ products: [], stale: true }],
    [{ pubmedAvailable: false }],
    [{ speciesPlus: { status: 'unavailable' } }],
  ])('%j : à redemander', (body) => {
    expect(isPartialAnswer(body)).toBe(true);
  });
});
