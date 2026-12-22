import { screen } from '@testing-library/react';
import { renderFr } from '@/test-utils/render-fr';

jest.unmock('next-intl');

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const contactMailto = jest.fn<string | null, []>();
jest.mock('@/lib/legal', () => {
  const actual = jest.requireActual('@/lib/legal');
  return {
    ...actual,
    contactMailto: () => contactMailto(),
    get LEGAL() {
      return contactMailto() ? { ...actual.LEGAL, contactEmail: 'aide@example.com' } : actual.LEGAL;
    },
  };
});

import SuppressionComptePage from '../[locale]/(marketing)/suppression-compte/page';

describe('page publique « supprimer son compte »', () => {
  it('adresse de contact pas encore connue : un chemin qui marche, jamais un marqueur', () => {
    contactMailto.mockReturnValue(null);
    const { container } = renderFr(<SuppressionComptePage />);
    expect(container.textContent).not.toMatch(/COMPL[ÉE]TER|\[/);
    expect(screen.getByRole('link', { name: 'Mot de passe oublié ?' })).toHaveAttribute('href', '/forgot-password');
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it('adresse connue : la demande par e-mail s’ajoute, objet prérempli', () => {
    contactMailto.mockReturnValue('mailto:aide@example.com');
    renderFr(<SuppressionComptePage />);
    expect(screen.getByRole('link', { name: 'aide@example.com' })).toHaveAttribute(
      'href',
      'mailto:aide@example.com?subject=Suppression%20de%20mon%20compte',
    );
  });
});
