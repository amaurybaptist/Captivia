import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

jest.mock('next-intl', () => ({ useLocale: () => 'fr', useTranslations: () => (key: string) => key }));
jest.mock('@/i18n/navigation', () => ({ Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a> }));
jest.mock('@/lib/api', () => {
  const actual = jest.requireActual('@/lib/api');
  return { ...actual, api: { ...actual.api, searchSpecies: jest.fn(), getMedia: jest.fn() } };
});
jest.mock('@/components/usePhotoPicker', () => ({ usePhotoPicker: () => ({ inputRef: { current: null }, open: jest.fn(), onChange: jest.fn() }) }));

import { api } from '@/lib/api';
import AddAnimalFlow from '../[locale]/(app)/mes-animaux/_components/AddAnimalFlow';
const mockApi = api as typeof api & { searchSpecies: jest.Mock; getMedia: jest.Mock };

describe('choix d’espèce dans l’ajout d’un animal', () => {
  beforeEach(() => {
    jest.useRealTimers();
    mockApi.searchSpecies.mockReset();
    mockApi.getMedia.mockReset();
  });

  it('montre la photo exacte et son crédit, puis permet de sélectionner l’espèce', async () => {
    mockApi.searchSpecies.mockResolvedValue({ results: [{
      key: 5221172,
      scientificName: 'Eublepharis macularius',
      canonicalName: 'Gecko Léopard',
      vernacularName: 'Gecko Léopard',
    }] });
    const onCreated = jest.fn();
    const onClose = jest.fn();
    render(<AddAnimalFlow token="token" isGuest={false} onCreated={onCreated} onClose={onClose} />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'gecko' } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

    const photo = await screen.findByRole('img');
    expect(photo.getAttribute('src')).toContain('/images/animals/leopard-gecko');
    // Les crédits sont sous la liste, hors des choix : toucher une espèce n'ouvre pas un autre site.
    expect(photo.closest('li')!.querySelector('a')).toBeNull();
    screen.getByText('speciesSearch.photoCredits').closest('details')!.open = true;
    expect(screen.getByRole('link', { name: 'George Chernilevsky' })).toHaveAttribute('href', expect.stringContaining('commons.wikimedia.org/wiki/File:'));
    expect(screen.getByRole('link', { name: 'publicDomain' }).getAttribute('rel')).toContain('license');
    fireEvent.click(screen.getByRole('option', { name: /Gecko Léopard/ }));
    expect(await screen.findByText(/onboarding\.speciesChosen/)).toBeInTheDocument();
    expect(mockApi.getMedia).not.toHaveBeenCalled();
  });

  it('rappelle la règle du pays à qui arrive d’une fiche espèce, sans l’étape du choix', async () => {
    localStorage.setItem('captivia.legal-country', 'BE');
    const citations = [{ article: 'art. 77', quote: 'x', lang: 'fr', text: { title: 'Ordonnance', url: 'https://example.org/a', version: '2012-04-17' } }];
    const rules = jest.spyOn(api, 'getSpeciesLegislation').mockResolvedValue({ editorial: [{ country: 'BE-BRU', details: { regime: null, reasonCode: 'acquisition_banned', citations } }] } as never);
    render(<AddAnimalFlow token="token" isGuest preselected={{ id: 2498388, name: 'Aix galericulata' }} onCreated={jest.fn()} onClose={jest.fn()} />);

    expect(await screen.findByText(/reminder\.acquisition/)).toBeInTheDocument();
    expect(rules).toHaveBeenCalledWith('2498388', 'BE');
    expect(screen.getByRole('link', { name: 'reminder.link' })).toHaveAttribute('href', '/species/2498388#legislation');
    localStorage.clear();
    rules.mockRestore();
  });
});
