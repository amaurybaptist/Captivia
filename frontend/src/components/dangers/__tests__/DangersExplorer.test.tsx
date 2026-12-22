import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import de from '../../../../messages/de.json';
import fr from '../../../../messages/fr.json';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { DANGER_ITEMS } from '@/lib/dangers/data';
import { writeCountry } from '@/lib/dangers/emergency';
import DangersExplorer from '../DangersExplorer';
import { DangersLink } from '../DangersLink';
import type { DangerTexts } from '../texts';

// Les vrais textes : la page se lit ici comme une personne inquiète la lirait.
jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: { getMyAnimals: jest.fn(), getSpecies: jest.fn() } }));

// 252 fiches rendues : chercher par rôle sans recalculer la visibilité de chaque nœud.
configure({ defaultHidden: true, asyncUtilTimeout: 5000 });
jest.setTimeout(20_000);

const page = (locale = 'fr', messages = fr) => (
  <NextIntlClientProvider locale={locale} messages={messages} timeZone="Europe/Paris">
    <DangersExplorer texts={messages.dangersData as unknown as DangerTexts} />
  </NextIntlClientProvider>
);
const open = async (url = '/dangers', { locale = 'fr', messages = fr }: { locale?: string; messages?: typeof fr } = {}) => {
  window.history.replaceState(null, '', url);
  render(page(locale, messages));
  await act(async () => {});
};
const animal = () => screen.getByRole('combobox', { name: /Pour quel animal/ }) as HTMLSelectElement;
const search = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
const answer = () => screen.getByRole('article');

beforeEach(() => {
  localStorage.clear();
  writeCountry('FR');
  (useAuth as jest.Mock).mockReturnValue({ user: null, token: null });
  (api.getMyAnimals as jest.Mock).mockReset();
  (api.getSpecies as jest.Mock).mockReset();
  jest.useFakeTimers({ now: new Date('2026-12-22T14:00:00Z'), doNotFake: ['queueMicrotask', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setImmediate', 'nextTick'] });
});
afterEach(() => jest.useRealTimers());

describe("l'appel, en tête de page", () => {
  it('donne le numéro, les horaires, le coût et la consigne, avant la recherche', async () => {
    await open();
    const block = screen.getByRole('region', { name: 'En cas d’ingestion, appelez' });
    expect(within(block).getByRole('link', { name: /CAPAE-Ouest.*02 40 68 77 40/ })).toHaveAttribute('href', 'tel:+33240687740');
    expect(block).toHaveTextContent('Ouvert en ce moment');
    expect(block).toHaveTextContent('Appel gratuit');
    expect(block).toHaveTextContent('Ne le faites pas vomir, ne lui donnez rien.');
    expect(block.compareDocumentPosition(screen.getByRole('searchbox')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('la nuit, renvoie au vétérinaire au lieu d’un centre fermé', async () => {
    jest.setSystemTime(new Date('2026-12-22T01:00:00Z'));
    await open();
    const block = screen.getByRole('region', { name: 'En cas d’ingestion, appelez un vétérinaire' });
    expect(block).toHaveTextContent('Votre vétérinaire doit répondre à toute demande');
    expect(block.querySelector('.danger-call__button')).toBeNull();
  });

  it('retient le pays choisi, et reste honnête pour un pays sans centre connu', async () => {
    await open();
    fireEvent.change(screen.getByRole('combobox', { name: 'Pays' }), { target: { value: 'BE' } });
    expect(localStorage.getItem('captivia.emergency-country')).toBe('BE');
    expect(screen.getByRole('link', { name: /070 245 245/ })).toHaveAttribute('href', 'tel:+3270245245');
    fireEvent.change(screen.getByRole('combobox', { name: 'Pays' }), { target: { value: 'OTHER' } });
    expect(screen.getByRole('region', { name: 'En cas d’ingestion, appelez un vétérinaire' })).toBeInTheDocument();
    expect(document.querySelector('.danger-call a[href^="tel:"]')).toBeNull();
  });
});

describe('la réponse', () => {
  it('répond pour l’animal choisi, avec les signes, les autres animaux et les sources', async () => {
    await open('/dangers?groupe=cat');
    expect(animal().value).toBe('cat');
    search('lys');
    await waitFor(() => expect(answer()).toHaveTextContent('Dangereux pour le chat'));
    expect(within(answer()).getByRole('heading', { level: 2 })).toHaveTextContent('Lis Lilium spp.');
    expect(answer()).toHaveTextContent('insuffisance rénale');
    expect(answer()).toHaveTextContent('Prudence pour le chien');
    expect(within(answer()).getAllByRole('link').every((link) => link.getAttribute('href')?.startsWith('https://'))).toBe(true);
  });

  it('ne présente jamais l’absence de source comme une absence de danger', async () => {
    const item = DANGER_ITEMS.find((entry) => !entry.levels.fish && entry.id === 'chocolate')!;
    await open(`/dangers?groupe=fish&q=${item.id}`);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(item.names.fr);
    expect(answer()).toHaveTextContent('Rien de sourcé pour les poissons');
    expect(answer()).toHaveTextContent('Cela ne prouve pas qu’il n’y a pas de danger.');
    search('trottinette');
    expect((await screen.findByText('Nous n’avons pas de fiche sur « trottinette »')).parentElement).toHaveTextContent('Cela ne prouve pas qu’il n’y a pas de danger.');
  });

  it('un filtre de rubrique ne cache pas la réponse cherchée', async () => {
    await open('/dangers?groupe=dog');
    fireEvent.click(screen.getByRole('button', { name: 'Plantes' }));
    expect(screen.getByRole('button', { name: 'Plantes' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.getElementById('chocolate')).toBeNull();
    search('chocolat');
    await waitFor(() => expect(answer()).toHaveTextContent('Dangereux pour le chien'));
  });

  it('rappelle la règle générale de l’association du lapin sur les plantes d’intérieur', async () => {
    await open('/dangers?groupe=rabbit&q=sago-palm');
    expect(answer()).toHaveTextContent('considérer toutes les plantes d’intérieur comme toxiques');
    expect(within(answer()).getAllByRole('link', { name: /rabbitwelfare\.co\.uk/ }).length).toBeGreaterThan(0);
  });

  it('tient l’adresse à jour, pour la partager telle quelle', async () => {
    await open('/dangers');
    fireEvent.change(animal(), { target: { value: 'dog' } });
    search('raisin');
    await waitFor(() => expect(window.location.search).toBe('?q=raisin&groupe=dog'));
  });

  it('garde le pays, l’animal et le mot choisis avant que la page réponde aux gestes', async () => {
    window.history.replaceState(null, '', '/dangers?q=raisin&groupe=dog');
    // La page telle qu'elle arrive du serveur, avant tout script.
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(page());
    localStorage.clear();
    (screen.getByRole('combobox', { name: 'Pays' }) as HTMLSelectElement).value = 'BE';
    animal().value = 'cat';
    (screen.getByRole('searchbox') as HTMLInputElement).value = 'lys';
    render(page(), { container, hydrate: true });
    await waitFor(() => expect(answer()).toHaveTextContent('Dangereux pour le chat'));
    expect(animal()).toHaveValue('cat');
    expect(screen.getByRole('link', { name: /070 245 245/ })).toHaveAttribute('href', 'tel:+3270245245');
    await waitFor(() => expect(window.location.search).toBe('?q=lys&groupe=cat'));
  });

  it('se lit dans la langue de la personne, lien partagé compris', async () => {
    await open('/dangers?q=chocolate&groupe=dog', { locale: 'de', messages: de as unknown as typeof fr });
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toMatch(/Schokolade/);
    expect(answer()).toHaveTextContent('Gefährlich für Hunde');
  });
});

describe('le choix de l’animal', () => {
  const cat = { scientificName: 'Felis catus', class: 'Mammalia' };
  const gecko = { scientificName: 'Eublepharis macularius', class: 'Squamata' };
  const mine = (list: unknown[]) => {
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'u' }, token: 'jeton' });
    (api.getMyAnimals as jest.Mock).mockResolvedValue(list);
    (api.getSpecies as jest.Mock).mockImplementation(async (id: string) => (id === '1' ? cat : gecko));
  };

  it('sans animal connu, montre tous les animaux plutôt que d’en supposer un', async () => {
    await open();
    expect(animal().value).toBe('');
    expect(screen.queryByRole('button', { name: /Imprimer/ })).toBeNull();
  });

  it('présélectionne le seul animal du compte', async () => {
    mine([{ id: 'a', name: 'Moka', speciesId: '1' }]);
    await open();
    await waitFor(() => expect(animal().selectedOptions[0]).toHaveTextContent('Moka'));
    expect(screen.getByRole('heading', { level: 3, name: 'Dangereux pour le chat' })).toBeInTheDocument();
  });

  it('réunit plusieurs animaux, sans supposer lequel a mangé quoi', async () => {
    mine([{ id: 'a', name: 'Moka', speciesId: '1' }, { id: 'b', name: 'Kiwi', speciesId: '2' }]);
    await open();
    await waitFor(() => expect(animal().value).toBe('mine'));
    search('lis');
    await waitFor(() => expect(answer()).toHaveTextContent('Dangereux pour le chat'));
    expect(answer()).toHaveTextContent('Rien de sourcé pour les reptiles');
  });

  it('garde le dernier groupe choisi pour la visite suivante', async () => {
    await open();
    fireEvent.change(animal(), { target: { value: 'bird' } });
    expect(localStorage.getItem('captivia.dangers-group')).toBe('bird');
  });

  it('fonctionne sans réseau : les fiches restent là quand le compte ne répond pas', async () => {
    mine([]);
    (api.getMyAnimals as jest.Mock).mockRejectedValue(new TypeError('Failed to fetch'));
    await open();
    expect(document.querySelectorAll('.danger-row')).toHaveLength(DANGER_ITEMS.length);
  });
});

it('imprime une liste par rubrique, avec le numéro et sans rien promettre du reste', async () => {
  await open('/dangers?groupe=cat');
  expect(screen.getByRole('button', { name: 'Imprimer la liste pour le frigo' })).toBeInTheDocument();
  const sheet = document.querySelector('.fridge') as HTMLElement;
  expect(sheet).toHaveTextContent('À garder loin : dangereux pour le chat');
  expect(sheet).toHaveTextContent('02 40 68 77 40');
  expect(sheet).toHaveTextContent('Lis Lilium spp.');
  expect(sheet).toHaveTextContent('Un produit absent de cette liste n’est pas forcément sans danger.');
});

it('le raccourci des fiches ouvre la page sur le bon groupe', () => {
  render(
    <NextIntlClientProvider locale="fr" messages={fr}>
      <DangersLink group="bird" />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('link', { name: 'Aliments et plantes à éviter' })).toHaveAttribute('href', '/dangers?groupe=bird');
});
