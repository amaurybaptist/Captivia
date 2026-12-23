import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import de from '../../../../messages/de.json';
import en from '../../../../messages/en.json';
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

  it('garde le numéro à l’écran dès qu’il a défilé, et la consigne quand aucun centre ne répond', async () => {
    let seen: IntersectionObserverCallback = () => {};
    const watched: Element[] = [];
    const original = window.IntersectionObserver;
    window.IntersectionObserver = class {
      constructor(callback: IntersectionObserverCallback) {
        seen = callback;
      }
      observe(element: Element) {
        watched.push(element);
      }
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
    try {
      jest.setSystemTime(new Date('2026-12-22T01:00:00Z'));
      await open();
      // Le numéro lui-même, ou la consigne : pas le bloc entier, dont le bas reste visible quand le numéro ne l'est plus.
      expect(watched.at(-1)).toHaveClass('danger-call__vet');
      act(() => seen([{ isIntersecting: false, boundingClientRect: { top: -40 } } as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(document.querySelector('.danger-strip')).toHaveTextContent('En cas d’ingestion, appelez un vétérinaire');
      fireEvent.change(screen.getByRole('combobox', { name: 'Pays' }), { target: { value: 'AT' } });
      expect(watched.at(-1)).toHaveClass('danger-call__button');
      expect(document.querySelector('.danger-strip a')).toHaveAttribute('href', 'tel:+431250775555');
    } finally {
      window.IntersectionObserver = original;
    }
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
    await open(`/dangers?groupe=fish&fiche=${item.id}`);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe(item.names.fr);
    expect(answer()).toHaveTextContent('Rien de sourcé pour les poissons');
    expect(answer()).toHaveTextContent('Cela ne prouve pas qu’il n’y a pas de danger.');
    search('trottinette');
    expect((await screen.findByText('Nous n’avons pas de fiche sur « trottinette »')).parentElement).toHaveTextContent('Cela ne prouve pas qu’il n’y a pas de danger.');
  });

  it('ne prête pas au lapin les signes décrits chez le chat', async () => {
    await open('/dangers?groupe=rabbit&fiche=lily');
    expect(answer()).toHaveTextContent('Prudence pour le lapin');
    expect(answer()).toHaveTextContent('Signes décrits chez le chat. Données manquantes dans la source chez le lapin');
    expect(answer()).not.toHaveTextContent('Signes possibles chez le lapin');
  });

  it('affiche le désaccord des sources, avec les deux sources à lire', async () => {
    await open('/dangers?groupe=cat&fiche=spider-plant');
    expect(answer()).toHaveTextContent('Sources en désaccord pour le chat');
    expect(answer()).toHaveTextContent('Les sources se contredisent pour le chat.');
    expect(within(answer()).getByRole('link', { name: /merckvetmanual\.com/ })).toBeInTheDocument();
    expect(within(answer()).getAllByRole('link', { name: /aspca\.org/ }).length).toBeGreaterThan(0);
  });

  it('nomme le rongeur dont parle la source, au lieu de tous les rassurer', async () => {
    await open('/dangers?groupe=rodent&fiche=carrot');
    expect(answer()).toHaveTextContent('Petite quantité admise pour le cobaye');
    expect(answer()).not.toHaveTextContent('admise pour les rongeurs');
    // Recherche effacée : la liste, restée en attente, prend l'animal choisi et dit la même chose.
    search('');
    await waitFor(() => expect(document.querySelector('#carrot .danger-row__level')).toHaveTextContent('Petite quantité admise pour le cobaye'));
  });

  it('ouvre une ligne de la liste avec tout son détail', async () => {
    await open('/dangers?groupe=dog');
    await waitFor(() => expect(document.querySelector('#chocolate .danger-row__level')).toHaveTextContent(/^Dangereux$/));
    const row = document.querySelector('#chocolate')!;
    fireEvent.click(row.querySelector('summary')!);
    await waitFor(() => expect(row).toHaveTextContent('Signes possibles'));
    expect(within(row as HTMLElement).getByRole('link', { name: /merckvetmanual/ })).toBeInTheDocument();
  });

  it('dit que « prudence » est un minimum quand le lapin n’a qu’une règle générale', async () => {
    await open('/dangers?groupe=rabbit&fiche=sago-palm');
    expect(answer()).toHaveTextContent('« prudence » est un minimum');
  });

  it('un mot à plusieurs sens ne donne pas de verdict seul : la plus grave d’abord, et la raison', async () => {
    await open('/dangers?groupe=dog');
    search('palmier');
    expect(await screen.findByText(/^Ce mot peut désigner plusieurs fiches/)).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    const shown = within(screen.getByRole('region', { name: /Résultats pour/ })).getAllByRole('listitem');
    expect(shown[0]).toHaveTextContent('Cycas');
    expect(shown[0]).toHaveTextContent('Dangereux');
  });

  it('annonce le verdict au lecteur d’écran, et quoi faire quand le mot est inconnu', async () => {
    await open('/dangers?groupe=dog');
    const live = document.querySelector('.danger-results > [role="status"]')!;
    search('chocolat');
    await waitFor(() => expect(live).toHaveTextContent('Chocolat et cacao. Dangereux pour le chien'));
    search('trottinette');
    await waitFor(() => expect(live).toHaveTextContent(/Nous n’avons pas de fiche.*appelez sans attendre/));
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
    await open('/dangers?groupe=rabbit&fiche=sago-palm');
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
    // Attente sur un sélecteur, pas par rôle : relire 252 fiches toutes les 50 ms affame le rendu qu'on attend.
    await waitFor(() => expect(document.querySelector('.danger-results article')).not.toBeNull());
    expect(answer()).toHaveTextContent('Dangereux pour le chat');
    expect(animal()).toHaveValue('cat');
    expect(screen.getByRole('link', { name: /070 245 245/ })).toHaveAttribute('href', 'tel:+3270245245');
    await waitFor(() => expect(window.location.search).toBe('?q=lys&groupe=cat'));
  });

  it('un mot partagé reste une recherche : « bamboo » ne devient pas la réponse d’une seule plante', async () => {
    await open('/dangers?q=bamboo&groupe=cat', { locale: 'en', messages: en as unknown as typeof fr });
    expect(screen.getByRole('searchbox')).toHaveValue('bamboo');
    expect(screen.queryByRole('article')).toBeNull();
    // La prudence s'entend aussi, pas seulement le nombre de fiches.
    expect(screen.getAllByRole('status').map((node) => node.textContent).join(' ')).toContain('The most serious come first');
  });

  it('un lien vers une fiche l’ouvre, même quand son nom en désigne plusieurs', async () => {
    await open('/dangers?fiche=rose&groupe=cat');
    expect(answer()).toHaveTextContent('Sans danger pour le chat');
    await waitFor(() => expect(window.location.search).toBe('?fiche=rose&groupe=cat'));
    search('rose ');
    await waitFor(() => expect(screen.queryByRole('article')).toBeNull());
  });

  it('se lit dans la langue de la personne, lien partagé compris', async () => {
    await open('/dangers?fiche=chocolate&groupe=dog', { locale: 'de', messages: de as unknown as typeof fr });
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

  it('n’oublie aucun animal, même au-delà de douze espèces, et dit combien ne sont pas nommés', async () => {
    mine(Array.from({ length: 14 }, (_, at) => ({ id: `a${at}`, name: `Nom${at}`, speciesId: String(at + 1) })));
    await open();
    await waitFor(() => expect(animal().selectedOptions[0]).toHaveTextContent('Tous mes animaux (Nom0, Nom1, Nom2 et +11)'));
    expect(within(animal()).getByRole('option', { name: 'Nom13' })).toBeInTheDocument();
  });

  it('une espèce illisible ne fait pas passer l’animal restant pour le seul du compte', async () => {
    mine([{ id: 'a', name: 'Moka', speciesId: '1' }, { id: 'b', name: 'Coco', speciesId: '2' }]);
    (api.getSpecies as jest.Mock).mockImplementation(async (id: string) => {
      if (id === '2') throw new Error('réseau');
      return cat;
    });
    await open();
    expect(await screen.findByRole('option', { name: 'Moka' })).toBeInTheDocument();
    expect(animal().value).toBe('');
    expect(screen.queryByRole('option', { name: /Tous mes animaux/ })).toBeNull();
  });

  it('les animaux du compte passent avant un ancien choix', async () => {
    localStorage.setItem('captivia.dangers-group', 'dog');
    mine([{ id: 'a', name: 'Moka', speciesId: '1' }, { id: 'b', name: 'Kiwi', speciesId: '2' }]);
    await open();
    await waitFor(() => expect(animal().value).toBe('mine'));
    fireEvent.change(animal(), { target: { value: 'mine' } });
    expect(localStorage.getItem('captivia.dangers-group')).toBeNull();
  });

  it('en attendant les animaux du compte, ne suppose pas l’ancien choix', async () => {
    localStorage.setItem('captivia.dangers-group', 'dog');
    mine([]);
    (api.getMyAnimals as jest.Mock).mockReturnValue(new Promise(() => {}));
    await open();
    expect(animal()).toHaveValue('');
  });

  it('après une déconnexion, le menu dit le même animal que la réponse', async () => {
    mine([{ id: 'a', name: 'Moka', speciesId: '1' }, { id: 'b', name: 'Kiwi', speciesId: '2' }]);
    window.history.replaceState(null, '', '/dangers');
    const { rerender } = render(page());
    await waitFor(() => expect(animal().value).toBe('mine'));
    fireEvent.change(animal(), { target: { value: 'a:a' } });
    (useAuth as jest.Mock).mockReturnValue({ user: null, token: null });
    rerender(page('fr', { ...fr }));
    await waitFor(() => expect(animal()).toHaveValue('cat'));
  });

  it('sans rien à lister pour l’animal, l’impression garde la page', async () => {
    await open('/dangers?groupe=amphibian');
    expect(document.querySelector('.fridge')).toBeNull();
    expect(document.querySelector('.dangers-page')).not.toHaveClass('noprint');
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
  // La réserve se lit sur la même page que le numéro, jamais seule sur la suivante.
  expect(sheet.querySelector('.fridge-call + .fridge-note')).not.toBeNull();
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
