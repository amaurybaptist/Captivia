import { act, fireEvent, render, screen, within } from '@testing-library/react';

const getAllAnimals = jest.fn();
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: {
    getAllAnimals: (...args: unknown[]) => getAllAnimals(...args),
    getSpecies: () => Promise.resolve(null),
    searchSpecies: jest.fn(),
  },
}));

const logout = jest.fn();
// Objet stable : comme dans l'app, `user` ne change pas d'identité à chaque rendu.
const mockSession = { user: { id: 'u1', isPremium: true }, token: 'tok', isLoading: false, logout };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));

jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/mes-animaux/liste',
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import MyAnimalsPage from '../[locale]/(app)/mes-animaux/liste/page';

/** Revue frontend, constat 10 : plus de bouton ni de lien imbriqué dans le lien de la carte. */
describe('mes-animaux : cartes', () => {
  beforeEach(() => {
    getAllAnimals.mockReset().mockResolvedValue([
      { id: 'a1', name: 'Rango', speciesId: 1, photos: [] },
      { id: 'a2', name: 'Nala', speciesId: 2, photos: ['data:image/png;base64,xx'] },
    ]);
  });

  it('carte en <article> : lien étiré sur le nom, lien « carnet » frère, aucun élément interactif imbriqué', async () => {
    const { container } = render(<MyAnimalsPage />);

    const name = await screen.findByRole('link', { name: 'Rango' });
    expect(name).toHaveAttribute('href', '/mes-animaux/a1');
    expect(name.className).toContain('after:absolute');
    expect(name.className).toContain('after:inset-0');

    const card = name.closest('article')!;
    expect(card).not.toBeNull();
    expect(card.className).toContain('relative');

    const carnet = within(card).getByRole('link', { name: 'carnetPrint.title' });
    expect(carnet).toHaveAttribute('href', '/mes-animaux/a1/carnet');
    expect(carnet.className).toContain('relative');
    expect(carnet.className).toContain('z-10');

    const photo = within(card).getByRole('button', { name: 'animals.changePhoto' });
    expect(photo.className).toContain('z-10');

    // HTML valide : aucun <a> ou <button> à l'intérieur d'un autre <a> ou <button>.
    expect(container.querySelectorAll('a a, a button, button a, button button')).toHaveLength(0);
    expect(container.querySelectorAll('article')).toHaveLength(2);
    expect(logout).not.toHaveBeenCalled();
  });

  it('photo entière : vignette indépendante du lien de la fiche en mode carte', async () => {
    const { container } = render(<MyAnimalsPage />);
    const sky = await screen.findByRole('link', { name: 'Nala' });
    const card = sky.closest('article')!;
    fireEvent.click(within(card).getByRole('button', { name: 'animals.photo.viewFull' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,xx');
    fireEvent.click(within(dialog).getByRole('button', { name: 'close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(container.querySelectorAll('a button, button a')).toHaveLength(0);
  });

  it('CARNET-05 : une liste qui ne charge pas le dit et se relit, au lieu d’annoncer « aucun animal »', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    getAllAnimals.mockReset().mockRejectedValueOnce(new Error('down')).mockResolvedValue([{ id: 'a1', name: 'Rango', speciesId: 1, photos: [] }]);
    render(<MyAnimalsPage />);

    expect(await screen.findByText('animals.list.loadError')).toBeInTheDocument();
    expect(screen.queryByText('animals.noAnimals')).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'common.retry' })));
    expect(await screen.findByRole('link', { name: 'Rango' })).toBeInTheDocument();
    (console.error as jest.Mock).mockRestore();
  });

  it('CARNET-19 : un animal archivé sort des cartes mais son carnet reste à portée', async () => {
    getAllAnimals.mockReset().mockResolvedValue([
      { id: 'a1', name: 'Rango', speciesId: 1, photos: [] },
      { id: 'a3', name: 'Moka', speciesId: 1, photos: [], archivedAt: '2026-02-03T09:00:00.000Z', archiveReason: 'deceased' },
    ]);
    const { container } = render(<MyAnimalsPage />);

    const region = await screen.findByRole('region', { name: 'animals.archive.listTitle' });
    expect(within(region).getByRole('link', { name: /Moka/ })).toHaveAttribute('href', '/mes-animaux/a3');
    expect(within(region).getByText(/animals\.archive\.status\.deceased/)).toBeInTheDocument();
    expect(container.querySelectorAll('article')).toHaveLength(1);
  });

  it('plus que des carnets archivés : ni accueil de débutant, ni illustration, un ajout discret', async () => {
    getAllAnimals.mockReset().mockResolvedValue([
      { id: 'a3', name: 'Moka', speciesId: 1, photos: [], archivedAt: '2026-02-03T09:00:00.000Z', archiveReason: 'deceased' },
    ]);
    render(<MyAnimalsPage />);
    expect(await screen.findByRole('link', { name: /Moka/ })).toBeInTheDocument();
    expect(screen.queryByText('animals.noAnimals')).not.toBeInTheDocument();
    expect(screen.queryByText('animals.list.emptyBenefit')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'animals.addAnimal' })).toBeInTheDocument();
  });

  it('vingt animaux : une ligne chacun, qui mène à la fiche', async () => {
    getAllAnimals.mockReset().mockResolvedValue(Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, name: `Diamant ${i}`, speciesId: 1, photos: i === 7 ? ['data:image/png;base64,xx'] : [], groupName: 'Volière' })));
    const { container } = render(<MyAnimalsPage />);
    expect(await screen.findByRole('link', { name: /Diamant 7/ })).toHaveAttribute('href', '/mes-animaux/n7');
    expect(screen.getAllByRole('link', { name: /Diamant/ })).toHaveLength(20);
    expect(container.querySelectorAll('article')).toHaveLength(0);
    expect(container.querySelectorAll('a button, button a')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'animals.photo.viewFull' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('img')).toHaveAttribute('src', 'data:image/png;base64,xx');
    fireEvent.click(within(dialog).getByRole('button', { name: 'close' }));
  });

  it('PARCOURS-27 : un sexe inconnu n’occupe pas de ligne', async () => {
    render(<MyAnimalsPage />);
    await screen.findByRole('link', { name: 'Rango' });
    expect(screen.queryByText('animals.sex')).not.toBeInTheDocument();
  });
});
