jest.mock('@/lib/api', () => ({ request: jest.fn().mockResolvedValue({}) }));

import { request } from '@/lib/api';
import { checkSharedCare, leaveSharedNote, periodProblem, sharedPhoto, tokenFromHash, viewSharedCare } from '../care-share';

const TOKEN = 'A'.repeat(20) + '-_' + 'b'.repeat(21);
const TODAY = '2026-12-22';

describe('lien de garde', () => {
  it('lit le jeton du fragment, ponctuation collée par la messagerie comprise', () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(`#${TOKEN}.`)).toBe(TOKEN);
    expect(tokenFromHash('')).toBeNull();
    expect(tokenFromHash(`#${TOKEN.slice(1)}`)).toBeNull();
    expect(tokenFromHash('#main-content')).toBeNull();
  });

  it('refuse une période avant l’envoi, selon les règles de l’API', () => {
    expect(periodProblem(TODAY, '', TODAY)).toBe('missing');
    expect(periodProblem('2026-12-25', '2026-12-24', TODAY)).toBe('order');
    expect(periodProblem(TODAY, '2027-02-19', TODAY)).toBeNull(); // 60 jours
    expect(periodProblem(TODAY, '2027-02-20', TODAY)).toBe('long');
    expect(periodProblem('2026-12-21', TODAY, TODAY)).toBe('past');
    expect(periodProblem('2028-01-01', '2028-01-02', TODAY)).toBe('far');
  });

  it('en modification : une période inchangée n’est pas revérifiée, une garde commencée se prolonge', () => {
    const held = { startsOn: '2026-12-10', endsOn: '2026-12-15' };
    expect(periodProblem('2026-12-10', '2026-12-15', TODAY, held)).toBeNull();
    expect(periodProblem('2026-12-10', '2026-12-30', TODAY, held)).toBeNull();
    expect(periodProblem('2026-12-10', '2026-12-20', TODAY, held)).toBe('past');
  });

  it('le jeton ne part que dans le corps d’un POST, jamais dans l’adresse', async () => {
    await viewSharedCare(TOKEN, 'fr');
    await sharedPhoto(TOKEN, 'a1');
    await checkSharedCare(TOKEN, 'i1', true);
    await leaveSharedNote(TOKEN, 'mot', null);
    for (const [url, init] of (request as jest.Mock).mock.calls) {
      expect(url).not.toContain(TOKEN);
      expect(init.method).toBe('POST');
      expect(JSON.parse(init.body).token).toBe(TOKEN);
      expect(init.headers.Authorization).toBeUndefined();
    }
  });
});
