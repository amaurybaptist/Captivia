jest.mock('@/i18n/navigation', () => ({
  getPathname: ({ href, locale }: { href: string; locale: string }) => `/${locale}${href}`,
  usePathname: () => '/garde',
  useRouter: () => ({ replace: jest.fn() }),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, token: null, saveUser: jest.fn() }) }));
jest.mock('@/lib/hard-navigate', () => ({ hardNavigate: jest.fn() }));

import { act, renderHook } from '@testing-library/react';
import { hardNavigate } from '@/lib/hard-navigate';
import { useChangeLanguage } from '../use-change-language';

it('changer de langue garde la recherche et le fragment (lien de garde)', async () => {
  window.history.replaceState(null, '', '/garde?x=1#jeton-de-garde');
  const { result } = renderHook(() => useChangeLanguage());
  await act(() => result.current.changeLanguage('de'));
  expect(hardNavigate).toHaveBeenCalledWith('/de/garde?x=1#jeton-de-garde');
});
