import { renderHook } from '@testing-library/react';

let mockPathname = '/communaute/activite';
jest.mock('@/i18n/navigation', () => ({ usePathname: () => mockPathname }));
jest.mock('../../../i18n/routing', () => ({
  routing: { locales: ['fr', 'en', 'es', 'de', 'it', 'pt'], defaultLocale: 'fr' },
}));

import { APP_HOME_PATH, internalPath } from '../deep-links';
import { loginHref, useAuthHref, useNextPath, withNext } from '../return-path';

const at = (path: string) => window.history.replaceState(null, '', path);
afterEach(() => at('/'));

describe('page à retrouver après la connexion', () => {
  it('seuls les chemins connus de l’app sont suivis, jamais une adresse externe', () => {
    expect(internalPath('/communaute/activite')).toBe('/communaute/activite');
    expect(internalPath('/en/communaute?q=mue')).toBe('/communaute?q=mue');
    for (const hostile of ['https://evil.example/communaute', '//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)', '/login', '/inconnu', '', null]) {
      expect(internalPath(hostile)).toBeNull();
    }
  });

  it('les liens de session portent la page affichée, sauf l’accueil', () => {
    expect(renderHook(() => useAuthHref('/login')).result.current).toBe('/login?next=%2Fcommunaute%2Factivite');
    mockPathname = APP_HOME_PATH;
    expect(renderHook(() => useAuthHref('/login')).result.current).toBe('/login');
    expect(withNext('/register', null)).toBe('/register');
  });

  it('redirection hors rendu : la page et ses filtres', () => {
    at('/communaute?type=questions');
    expect(loginHref()).toBe('/login?next=%2Fcommunaute%3Ftype%3Dquestions');
    at('/login');
    expect(loginHref()).toBe('/login');
  });

  it('`next` lu dans l’adresse et validé', () => {
    at('/login?next=%2Fcommunaute%2Fprofil');
    expect(renderHook(() => useNextPath()).result.current).toBe('/communaute/profil');
    at('/login?next=https%3A%2F%2Fevil.example');
    expect(renderHook(() => useNextPath()).result.current).toBeNull();
  });
});
