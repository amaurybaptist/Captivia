import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../../messages/fr.json';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import HabitatStudio from '../HabitatStudio';

let mockSearch = '';
// Les vrais textes français : le test lit l'atelier comme une personne, pluriels et chiffres compris.
jest.unmock('next-intl');
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mockSearch) }));
jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/api', () => ({ ...jest.requireActual('@/lib/api'), api: { getMyAnimals: jest.fn(), getSpecies: jest.fn() } }));

const mockedAuth = useAuth as jest.Mock;
const open = async () => {
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      <HabitatStudio />
    </NextIntlClientProvider>,
  );
  // jsdom n'a pas de WebGL : l'atelier montre le plan coté, comme sur un appareil sans 3D.
  await screen.findByText(/La vue 3D ne fonctionne pas sur cet appareil/, {}, { timeout: 4000 });
};
const species = () => screen.getByRole('combobox', { name: 'Espèce' }) as HTMLSelectElement;
const field = (name: string) => screen.getByRole('spinbutton', { name }) as HTMLInputElement;

beforeEach(() => {
  mockSearch = '';
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  localStorage.clear();
  mockedAuth.mockReturnValue({ user: null, token: null });
});

describe('HabitatStudio', () => {
  it('sans compte ni 3D : plan coté, chiffres et liste complète', async () => {
    await open();
    // Un plan à l'écran, un autre réservé à l'impression.
    expect(screen.getAllByRole('img', { name: /Plan vu de dessus, Combattant/ })).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 2, name: 'Tout ce qu’il faut' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Aquarium' })).not.toBeChecked();
    expect(screen.getByRole('link', { name: 'Voir l’abonnement Premium' })).toHaveAttribute('href', '/parametres/abonnement');
    expect(screen.queryByRole('button', { name: 'Modifier le décor' })).not.toBeInTheDocument();
  });

  it('le plan de repli permet de désactiver et réactiver les repères sans masquer la liste', async () => {
    await open();
    const markers = screen.getByRole('button', { name: 'Repères', exact: true });
    const details = screen.getAllByRole('button', { name: /^Voir le repère/ });
    fireEvent.click(details[0]);
    expect(screen.getByRole('button', { name: 'Fermer le détail' })).toBeVisible();
    fireEvent.click(markers);
    expect(markers).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Fermer le détail' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Voir le repère/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Aquarium' })).toBeVisible();
    fireEvent.click(markers);
    expect(markers).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: /^Voir le repère/ })).toHaveLength(details.length);
  });

  it('la taille change le verdict et les quantités en direct', async () => {
    mockSearch = 'espece=leopard&l=120&p=60&h=60';
    await open();
    expect(screen.getByText('Taille conseillée atteinte')).toBeInTheDocument();
    fireEvent.change(field('Longueur'), { target: { value: '60' } });
    expect(screen.getByText('Trop petit')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /Gecko léopard, 60 × 60 × 60/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Taille minimale' }));
    expect(field('Longueur')).toHaveValue(90);
  });

  it('sur téléphone : « Dimensions » ouvre les trois réglages sous la scène, Échap les referme', async () => {
    mockSearch = 'espece=leopard&l=120&p=60&h=60';
    await open();
    const button = screen.getByRole('button', { name: 'Dimensions' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    const panel = document.getElementById(button.getAttribute('aria-controls')!)!;
    fireEvent.change(within(panel).getByRole('slider', { name: 'Longueur' }), { target: { value: '60' } });
    expect(within(panel).getByText('Trop petit')).toBeInTheDocument();
    expect(within(panel).getByText('60 × 60 × 60 cm')).toBeInTheDocument();
    fireEvent.keyDown(within(panel).getByRole('slider', { name: 'Longueur' }), { key: 'Escape' });
    expect(panel).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('une saisie incomplète attend la sortie du champ, puis reste dans les bornes', async () => {
    await open();
    fireEvent.change(field('Hauteur'), { target: { value: '9000' } });
    expect(screen.queryByRole('heading', { level: 2, name: /9000/ })).not.toBeInTheDocument();
    fireEvent.blur(field('Hauteur'));
    expect(field('Hauteur')).toHaveValue(300);
  });

  it('la recherche trouve une espèce sans accent ni majuscule et ouvre sa cage', async () => {
    await open();
    const search = screen.getByRole('combobox', { name: 'Chercher une espèce' });
    fireEvent.change(search, { target: { value: 'cavia' } });
    expect(screen.getByRole('option', { name: /Cavia porcellus/ })).toBeInTheDocument();
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(species()).toHaveDisplayValue("Cochon d'Inde");
    expect(search).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'Cage' })).toBeInTheDocument();
    expect(screen.getByText(/La source ne précise pas combien/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lire sa fiche' })).toHaveAttribute('href', expect.stringMatching(/\/species\/\d+$/));
    fireEvent.change(search, { target: { value: 'licorne' } });
    expect(screen.getByText('Aucune espèce ne correspond.')).toBeInTheDocument();
  });

  it('cocher la liste survit à un rechargement', async () => {
    jest.useFakeTimers();
    try {
      const view = render(
        <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
          <HabitatStudio />
        </NextIntlClientProvider>,
      );
      await act(async () => jest.advanceTimersByTimeAsync(20));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Filtre' }));
      await act(async () => jest.advanceTimersByTimeAsync(600));
      view.unmount();
    } finally {
      jest.useRealTimers();
    }
    await open();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Filtre' })).toBeChecked());
  });

  it('un lien partagé ouvre la bonne espèce, à la bonne taille', async () => {
    mockSearch = 'espece=clownfish&l=120&p=50&h=55';
    await open();
    expect(species().value).toBe('clownfish');
    expect([field('Longueur').value, field('Profondeur').value, field('Hauteur').value]).toEqual(['120', '50', '55']);
    expect(screen.getByRole('checkbox', { name: 'Roches vivantes' })).toBeInTheDocument();
  });

  it('un animal enregistré choisit son espèce', async () => {
    mockSearch = 'animal=a1';
    mockedAuth.mockReturnValue({ user: { id: 'u1', isPremium: false }, token: 'jeton' });
    (api.getMyAnimals as jest.Mock).mockResolvedValue([{ id: 'a1', name: 'Pépite', speciesId: 5221172 }]);
    (api.getSpecies as jest.Mock).mockResolvedValue({ profile: { scientificName: 'Eublepharis macularius' } });
    await open();
    await waitFor(() => expect(species().value).toBe('leopard'));
    expect(screen.getByRole('combobox', { name: 'Pour quel animal ?' })).toHaveDisplayValue('Pépite');
  });

  it('abonnement terminé : les projets s’ouvrent et se suppriment, sans enregistrement', async () => {
    mockedAuth.mockReturnValue({ user: { id: 'u1', isPremium: false }, token: 'jeton' });
    (api.getMyAnimals as jest.Mock).mockResolvedValue([]);
    const snapshot = { version: 3, speciesId: 'leopard', dimensions: { width: 90, depth: 45, height: 45 }, variant: 1, animalId: '', notes: '', checked: [], items: null };
    const list = [{ id: 'p1', name: 'Terrarium de Rango', revision: 1, updatedAt: '2026-05-04T10:00:00.000Z', snapshot }];
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => list, text: async () => JSON.stringify(list), headers: new Headers() }) as unknown as typeof fetch;
    await open();
    expect(await screen.findByText('Terrarium de Rango')).toBeInTheDocument();
    expect(screen.getByText(/s’ouvrent et se suppriment toujours/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Supprimer Terrarium de Rango' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Enregistrer ce projet' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await waitFor(() => expect(species().value).toBe('leopard'));
  }, 20_000);

  it('compte gratuit sans projet : aucune liste vide', async () => {
    mockedAuth.mockReturnValue({ user: { id: 'u1', isPremium: false }, token: 'jeton' });
    (api.getMyAnimals as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [], text: async () => '[]', headers: new Headers() }) as unknown as typeof fetch;
    await open();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Mes projets' })).not.toBeInTheDocument();
  }, 20_000);

  it('Premium : ajouter un décor, puis annuler', async () => {
    mockSearch = 'espece=betta';
    mockedAuth.mockReturnValue({ user: { id: 'u1', isPremium: true }, token: 'jeton' });
    (api.getMyAnimals as jest.Mock).mockResolvedValue([]);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [], text: async () => '[]', headers: new Headers() }) as unknown as typeof fetch;
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le décor' }));
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Roche' }));
    const tools = screen.getByRole('group', { name: 'Modifier : Roche' });
    fireEvent.click(within(tools).getByRole('button', { name: 'Vers la droite' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled();
    expect(await screen.findByText('Aucun projet enregistré pour le moment.')).toBeInTheDocument();
    // Une douzaine de recherches par rôle dans un grand écran : plus de cinq secondes sur une machine chargée.
  }, 20_000);
});
