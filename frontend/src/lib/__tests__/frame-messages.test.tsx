import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, token: null, isLoading: false, logout: jest.fn() }),
}));

import { NextIntlClientProvider } from 'next-intl';
import { MarketingFrame } from '@/components/frames/MarketingFrame';
import { NotFoundContent } from '@/components/NotFoundContent';
import { frameMessages } from '../frame-messages';

/** La 404 n'envoie qu'une partie des textes au navigateur : aucun de ceux qu'elle affiche ne doit manquer. */
describe('textes de la page 404', () => {
  it.each(['fr', 'en', 'es', 'de', 'it', 'pt'])('%s : cadre et contenu complets', (locale) => {
    const all = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', `${locale}.json`), 'utf8'));
    const missing: string[] = [];
    render(
      <NextIntlClientProvider locale={locale} messages={frameMessages(all)} timeZone="Europe/Paris" onError={(error) => missing.push(error.message)}>
        <MarketingFrame>
          <NotFoundContent />
        </MarketingFrame>
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(all.errors.notFoundTitle);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(missing).toEqual([]);
  });
});
