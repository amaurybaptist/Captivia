import { TextEncoder } from 'node:util';
import { fireEvent, render, screen } from '@testing-library/react';

// jsdom ne fournit pas TextEncoder, dont la bibliothèque de QR code a besoin (tous les navigateurs l'ont).
Object.assign(globalThis, { TextEncoder });

jest.unmock('next-intl');
let mockQuery = '';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }));
const mockRouter = { push: jest.fn() };
jest.mock('@/i18n/navigation', () => ({
  useRouter: () => mockRouter,
  Link: ({ href, children, 'aria-current': current }: { href: string; children: React.ReactNode; 'aria-current'?: 'page' }) => (
    <a href={href} aria-current={current}>
      {children}
    </a>
  ),
}));
let mockAuth: Record<string, unknown> = {};
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuth }));

import { NextIntlClientProvider } from 'next-intl';
import { api, type LostNoticeState, type PublicAnimalProfile } from '@/lib/api';
import PosterView from '@/app/[locale]/(app)/mes-animaux/[id]/affiche/PosterView';
import { POSTER_CSS } from '@/app/[locale]/(app)/mes-animaux/[id]/affiche/poster-styles';
import fr from '../../../messages/fr.json';

const url = 'https://app.example.test/fr/animal-public/abc';
const notice = { active: true, online: true, slug: 'abc', url } as LostNoticeState;
const profile: PublicAnimalProfile = {
  name: 'Moka',
  species: { commonName: 'Chat domestique', scientificName: 'Felis catus', category: 'mammifère', names: {} },
  sex: 'female',
  birthYear: 2021,
  photo: 'data:image/png;base64,AA',
  lost: {
    since: '2026-12-01',
    place: 'Montreuil',
    message: 'Craintive',
    contact: { kind: 'phone', value: '06 12 34 56 78' },
    distinctiveMarks: 'Collier rouge',
    sterilized: false,
    identified: true,
    relay: true,
  },
};

const renderPoster = () =>
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Europe/Paris">
      <PosterView id="a1" />
    </NextIntlClientProvider>,
  );

describe('affiche et étiquette à imprimer', () => {
  const getLost = jest.spyOn(api, 'getLostNotice');
  const getLink = jest.spyOn(api, 'getAnimalPublicLink');
  const getPublic = jest.spyOn(api, 'getPublicAnimal');

  beforeEach(() => {
    mockQuery = '';
    mockAuth = { user: { isPremium: false }, token: 't', isLoading: false };
    mockRouter.push.mockReset();
    jest.spyOn(api, 'getAnimal').mockResolvedValue({ id: 'a1', name: 'Moka', identificationNumber: '250269000000001' } as never);
    getLost.mockReset().mockResolvedValue(notice);
    getLink.mockReset().mockResolvedValue({ enabled: false, showHealth: false, slug: 'abc', url });
    getPublic.mockReset().mockResolvedValue(profile);
  });

  it('reprend la page publique et rien de plus : jamais le numéro d’identification', async () => {
    const { container } = renderPoster();
    expect(await screen.findByRole('heading', { level: 2, name: 'PERDUE' })).toBeInTheDocument();
    const sheet = container.querySelector('.poster-sheet')!;
    for (const text of ['Moka', 'Perdue depuis le 1 décembre 2026', 'Montreuil', 'Collier rouge', 'Craintive', '06 12 34 56 78', 'Animal identifié']) {
      expect(sheet).toHaveTextContent(text);
    }
    expect(container.innerHTML).not.toContain('250269000000001');
    expect(screen.getByRole('img', { name: 'QR code de la page publique de Moka' })).toBeInTheDocument();
    expect(getPublic).toHaveBeenCalledWith('abc');
  });

  it('sans photo : un emplacement à compléter, jamais la silhouette d’un autre animal', async () => {
    getPublic.mockResolvedValue({ ...profile, photo: null });
    const { container } = renderPoster();
    expect(await screen.findByText('Photo à coller ici')).toBeInTheDocument();
    expect(container.querySelector('.poster-sheet svg[data-kind]')).toBeNull();
  });

  it('beaucoup de lignes courtes : la feuille se resserre, seul le texte libre peut céder', async () => {
    getPublic.mockResolvedValue({ ...profile, lost: { ...profile.lost!, message: Array.from({ length: 10 }, (_, i) => `Ligne ${i}`).join('\n') } });
    const { container } = renderPoster();
    await screen.findByRole('heading', { level: 2, name: 'PERDUE' });
    expect(container.querySelector('.poster-sheet')).toHaveAttribute('data-density', 'high');
    expect(POSTER_CSS).toContain('.poster-sheet>*{flex-shrink:0}');
  });

  it('avis hors ligne : proposer de le remettre en ligne, pas de le recommencer', async () => {
    getLost.mockResolvedValue({ ...notice, active: false, lapsed: true } as LostNoticeState);
    renderPoster();
    expect(await screen.findByText('L’avis de recherche est hors ligne')).toBeInTheDocument();
  });

  it('languettes facultatives, impression par le navigateur', async () => {
    const print = jest.fn();
    window.print = print;
    const { container } = renderPoster();
    const strips = await screen.findByRole('checkbox', { name: 'Languettes à détacher avec le numéro' });
    expect(container.querySelectorAll('.poster-strips span')).toHaveLength(9);
    fireEvent.click(strips);
    expect(container.querySelector('.poster-strips')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Imprimer' }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('sans avis : expliquer où le publier, pas d’affiche vide', async () => {
    getLost.mockResolvedValue({ ...notice, active: false, slug: null, url: null });
    const { container } = renderPoster();
    expect(await screen.findByRole('heading', { level: 2, name: /L’affiche se remplit/ })).toBeInTheDocument();
    expect(container.querySelector('.poster-sheet')).toBeNull();
    expect(getPublic).not.toHaveBeenCalled();
  });

  it('étiquette : seulement si la page permanente est en ligne, sinon le QR code deviendrait muet', async () => {
    mockQuery = 'modele=etiquette';
    const free = renderPoster();
    expect(await screen.findByRole('link', { name: 'Étiquette de médaille' })).toHaveAttribute('aria-current', 'page');
    expect(free.container.querySelector('.label-tag')).toBeNull();
    free.unmount();

    mockAuth = { user: { isPremium: true }, token: 't', isLoading: false };
    getLink.mockResolvedValue({ enabled: true, showHealth: false, slug: 'abc', url });
    const premium = renderPoster();
    expect((await screen.findAllByRole('img', { name: /QR code/ })).length).toBeGreaterThan(0);
    expect(premium.container.querySelectorAll('.label-tag')).toHaveLength(9);
    // Plus petit, le QR code ne se lit plus dès que la photo est un peu floue.
    expect(premium.container).toHaveTextContent('30 mm');
    expect(premium.container).not.toHaveTextContent('25 mm');
  });

  it('sans session : retour à la connexion, aucune donnée lue', () => {
    mockAuth = { user: null, token: null, isLoading: false };
    renderPoster();
    expect(mockRouter.push).toHaveBeenCalledWith('/login');
    expect(getLost).not.toHaveBeenCalled();
  });

  it('une page A4, sans marge du navigateur', () => {
    expect(POSTER_CSS).toContain('@page{size:A4;margin:0}');
  });
});
