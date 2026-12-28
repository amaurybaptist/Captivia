import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../../messages/fr.json';
import { getStudioSpecies, STUDIO_SPECIES } from '@/lib/habitat/studio/catalog';
import { speciesCategory, speciesSection, SPECIES_CATEGORIES, SPECIES_SECTIONS } from '@/lib/habitat/studio/species-categories';
import { StudioControls } from '../StudioControls';

jest.unmock('next-intl');

function Controls() {
  const [id, setId] = useState('leopard');
  return <StudioControls species={getStudioSpecies(id)!} dimensions={{ width: 100, depth: 60, height: 60 }}
    animals={[{ id: 'my-animal', name: 'Mon poisson', speciesId: 'goldfish' }]} animalId=""
    onSpecies={setId} onAnimal={() => setId('goldfish')} onDimensions={() => {}} />;
}

it('each species is assigned once, with habitat-specific subsections and unknown climate not guessed', () => {
  for (const species of STUDIO_SPECIES) {
    const category = speciesCategory(species);
    expect(SPECIES_CATEGORIES).toContain(category);
    expect(SPECIES_SECTIONS[category]).toContain(speciesSection(species));
  }
  expect(speciesCategory(getStudioSpecies('hamster')!)).toBe('cage');
  expect(speciesSection(getStudioSpecies('hamster')!)).toBe('cageBurrowing');
  expect(speciesSection(getStudioSpecies('leopard')!)).toBe('groundDry');
  expect(speciesSection(getStudioSpecies('dartfrog')!)).toBe('groundHumid');
  expect(speciesSection(getStudioSpecies('corn')!)).toBe('groundDry');
  expect(speciesSection(getStudioSpecies('crested')!)).toBe('arboreal');
  expect(speciesSection(getStudioSpecies('lampropeltis_californiae')!)).toBe('terrestrial');
  expect(speciesCategory(getStudioSpecies('goldfish')!)).toBe('aquarium');
  expect(speciesCategory(getStudioSpecies('testudo_hermanni')!)).toBe('other');
});

it('filters without changing the existing project; search remains global', () => {
  render(<NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris"><Controls /></NextIntlClientProvider>);
  const select = screen.getByRole('combobox', { name: 'Espèce' }) as HTMLSelectElement;
  expect(select.options.length).toBe(STUDIO_SPECIES.filter((s) => speciesCategory(s) === 'terrarium').length);
  const family = (name: string) => screen.getByRole('button', { name, exact: true });
  fireEvent.click(family('Cage'));
  expect(family('Cage')).toHaveAttribute('aria-pressed', 'true');
  expect(select.value).toBe('leopard');
  expect(within(select).getByRole('group', { name: 'Espèce actuellement affichée' })).toBeVisible();
  expect([...select.options].map((o) => o.value).sort()).toEqual(['leopard', ...STUDIO_SPECIES.filter((s) => speciesCategory(s) === 'cage').map((s) => s.id)].sort());
  expect(within(select).getByRole('option', { name: 'Hamster doré' })).toBeInTheDocument();
  fireEvent.change(select, { target: { value: 'hamster' } });
  expect(select.value).toBe('hamster');
  expect(within(select).queryByRole('group', { name: 'Espèce actuellement affichée' })).not.toBeInTheDocument();
  fireEvent.click(family('Terrarium'));
  const search = screen.getByRole('combobox', { name: 'Chercher une espèce' });
  fireEvent.change(search, { target: { value: 'Carassius auratus' } });
  expect(screen.getByRole('option', { name: /Carassius auratus/ })).toBeInTheDocument();
  fireEvent.keyDown(search, { key: 'Enter' });
  expect(select.value).toBe('goldfish');
  expect(family('Aquarium')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(family('Tous les habitats'));
  expect(select.options.length).toBe(STUDIO_SPECIES.length);
  expect(select.value).toBe('goldfish');
});
