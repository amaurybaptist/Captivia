import { render, screen, waitFor } from '@testing-library/react';
import { SpeciesCard } from '../SpeciesCard';

let mockLocale = 'fr';
jest.mock('next-intl', () => ({
  useLocale: () => mockLocale,
  useTranslations: () => (key: string, values?: Record<string, string>) =>
    Object.entries(values ?? {}).reduce((text, [name, value]) => text.replace(`{${name}}`, value), key),
}));

jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('@/lib/api', () => ({ api: { getMedia: jest.fn() } }));

import { api } from '@/lib/api';
const mockGetMedia = api.getMedia as jest.Mock;

describe('carte d’espèce avec correspondance de photo éditoriale', () => {
  beforeEach(() => {
    mockGetMedia.mockReset();
    mockLocale = 'fr';
  });

  it.each([
    { id: 2000000003, commonNameFr: 'Golden Retriever', latin: 'Canis lupus familiaris', path: '/images/animals/dog-golden-retriever', author: 'Dietmar Rabich' },
    { id: 5281802, commonNameFr: 'Chat domestique', latin: 'Felis catus', path: '/images/animals/cat-straw', author: 'Basile Morin' },
    { id: 5221172, commonNameFr: 'Gecko Léopard', latin: 'Eublepharis macularius', path: '/images/animals/eublepharis-macularius', author: 'Viktor Strenada' },
  ])('%s affiche sa photo réelle, son crédit et sa licence', async (species) => {
    render(
      <ul>
        <SpeciesCard species={{ id: species.id, commonNameFr: species.commonNameFr, latin: species.latin, group: null, silhouette: 'other', iucn: null, euInvasive: false }} />
      </ul>,
    );

    const photo = await screen.findByRole('img');
    expect(photo.getAttribute('src')).toContain(species.path);
    expect(screen.getByRole('link', { name: species.author })).toHaveAttribute('href', expect.stringMatching(/commons\.wikimedia\.org\/wiki\/File:|inaturalist\.org\/observations\//));
    expect(screen.getByRole('link', { name: /CC BY|publicDomain/ }).getAttribute('rel')).toContain('license');
    expect(mockGetMedia).not.toHaveBeenCalled();
  });

  it('ne remplace pas une photo précise de race par celle d’une autre race', async () => {
    mockGetMedia.mockResolvedValue([]);
    render(
      <ul>
        <SpeciesCard species={{ id: 2000000001, commonNameFr: 'Berger allemand', latin: 'Canis lupus familiaris', group: null, silhouette: 'dog', iucn: null, euInvasive: false }} />
      </ul>,
    );

    await waitFor(() => expect(screen.getByTestId('species-card').querySelector('.cv-photo__fallback')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Dietmar Rabich' })).not.toBeInTheDocument();
    expect(mockGetMedia).not.toHaveBeenCalled();
  });

  const shepherd = { id: 2000000001, commonNameFr: 'Berger allemand', latin: 'Canis lupus familiaris', group: null, silhouette: 'dog', iucn: null, euInvasive: false } as const;

  it('le nom de la race suit la langue ; sans traduction, le nom français est annoncé comme tel', () => {
    mockLocale = 'de';
    const { rerender } = render(<SpeciesCard species={{ ...shepherd, names: { de: 'Deutscher Schäferhund' } }} />);
    expect(screen.getByRole('link', { name: 'Deutscher Schäferhund' })).toHaveAttribute('href', '/species/2000000001');
    rerender(<SpeciesCard species={shepherd} />);
    expect(screen.getByText('Berger allemand')).toHaveAttribute('lang', 'fr');
    expect(screen.getByText('Canis lupus familiaris')).toHaveAttribute('lang', 'la');
  });

  it('signale une espèce de la liste des espèces exotiques envahissantes', () => {
    render(<SpeciesCard species={{ ...shepherd, euInvasive: true }} />);
    expect(screen.getByText('species.euInvasive.short')).toBeInTheDocument();
  });
});
