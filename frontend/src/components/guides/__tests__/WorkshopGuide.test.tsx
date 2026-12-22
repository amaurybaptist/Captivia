import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/fr.json';
import HabitatStudio from '@/components/habitat/studio/HabitatStudio';
import { useAuth } from '@/contexts/AuthContext';
import { guideCategoryForSpecies } from '@/lib/guides';
import { habitatSpeciesId } from '@/lib/habitat/studio/match';
import { HABITAT_SPECIES, getHabitatSpecies } from '@/lib/habitat/studio/species';
import { WorkshopGuide, workshopCategory } from '../WorkshopGuide';

let mockSearch = '';
// Vrais textes : on compare ce que lit la personne sur les deux écrans.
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

const inFrench = (node: ReactNode) =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      {node}
    </NextIntlClientProvider>,
  );
const rows = (region: HTMLElement) => [...region.querySelectorAll('dl > div')].map((row) => [...row.children].map((cell) => cell.textContent));
const lines = () =>
  screen.getAllByRole('checkbox').map((box) => {
    const [label, quantity] = box.id ? [document.querySelector(`label[for="${box.id}"]`), document.querySelector(`label[for="${box.id}"] + span`)] : [box.nextElementSibling, box.nextElementSibling?.nextElementSibling];
    // L'atelier ajoute devant certains noms le numéro du repère dans la scène, imprimé seulement.
    const name = [...(label?.childNodes ?? [])].filter((node) => !(node instanceof HTMLElement && node.getAttribute('aria-hidden'))).map((node) => node.textContent).join('');
    return `${name} ${(quantity?.textContent ?? '').replace(/(?: · )?Facultatif$/, '')}`.trim();
  });

beforeEach(() => {
  localStorage.clear();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  (useAuth as jest.Mock).mockReturnValue({ user: null, token: null });
});

describe('une seule source pour le guide et pour l’atelier', () => {
  it.each(HABITAT_SPECIES.map((species) => species.id))('%s : mêmes réglages et même liste, quantités comprises', async (id) => {
    inFrench(<WorkshopGuide species={getHabitatSpecies(id)!} />);
    const guide = { conditions: rows(screen.getByRole('region', { name: 'Les réglages à viser' })), list: lines(), text: document.body.textContent!.replace(/\s/g, '') };
    cleanup();
    mockSearch = `espece=${id}`;
    inFrench(<HabitatStudio />);
    await screen.findByText(/La vue 3D ne fonctionne pas sur cet appareil/, {}, { timeout: 4000 });
    expect(guide.conditions.length).toBeGreaterThan(0);
    expect(guide.conditions).toEqual(rows(screen.getByRole('region', { name: 'Les réglages à viser' })));
    expect([...guide.list].sort()).toEqual(lines().sort());
    // La taille pour laquelle le guide compte le matériel est celle sur laquelle l'atelier s'ouvre.
    const size = screen.getAllByRole('spinbutton').slice(0, 3).map((input) => (input as HTMLInputElement).value);
    expect(size.every(Boolean)).toBe(true);
    expect(guide.text).toContain(`${size.join('×')}cm`);
  });

  it('ce qui est coché dans le guide l’est aussi dans l’atelier', async () => {
    inFrench(<WorkshopGuide species={getHabitatSpecies('leopard')!} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /^Thermostat/ }));
    cleanup();
    mockSearch = 'espece=leopard';
    inFrench(<HabitatStudio />);
    await screen.findByText(/La vue 3D ne fonctionne pas sur cet appareil/, {}, { timeout: 4000 });
    expect(screen.getByRole('checkbox', { name: /^Thermostat/ })).toBeChecked();
  });
});

describe('les 27 espèces de l’atelier', () => {
  it.each(HABITAT_SPECIES.map((species) => [species.id, species] as const))('%s : reconnue, rangée et décrite sans donnée inventée', (id, species) => {
    expect(habitatSpeciesId(species.scientificName)).toBe(id);
    const gbif = { fish: 'Actinopterygii', reptile: 'Squamata', amphibian: 'Amphibia', mammal: 'Mammalia', invertebrate: 'Insecta' }[species.group];
    const category = workshopCategory(species, guideCategoryForSpecies({ scientificName: species.scientificName, class: gbif }));
    expect(category).not.toBeNull();
    if (species.group === 'fish') expect(category).toBe(species.layout === 'marine' ? 'marine' : 'freshwater');
    inFrench(<WorkshopGuide species={species} />);
    const sizes = screen.getByRole('region', { name: 'Sa taille' });
    // Un côté que la source ne donne pas n'est pas complété par le guide.
    const reference = species.recommended ?? species.minimum;
    if (reference && !reference.height) expect(within(sizes).queryByText(/Hauteur/)).toBeNull();
    expect(within(sizes).getAllByRole('link').every((link) => link.getAttribute('href')?.startsWith('https://'))).toBe(true);
  });

  it('montre une taille publiée incomplète telle quelle', () => {
    inFrench(<WorkshopGuide species={getHabitatSpecies('corydoras')!} />);
    expect(screen.getByRole('region', { name: 'Sa taille' })).toHaveTextContent('Longueur 80 cm, Profondeur 30 cm · 80 L');
    expect(screen.getByRole('region', { name: 'Sa taille' })).toHaveTextContent('pour 5 animaux');
  });
});
