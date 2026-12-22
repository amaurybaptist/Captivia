import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../../messages/fr.json';
import DailyPetQuestion, { type PetForQuestion } from '../DailyPetQuestion';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  Link: ({ children, href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}));

const cat: PetForQuestion = { id: 'a1', name: 'Mimi', speciesId: 5281802, scientificName: 'Felis catus', class: 'Mammalia', category: 'mammifère' };

const open = (pets: PetForQuestion[]) =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <DailyPetQuestion pets={pets} owner="7" />
    </NextIntlClientProvider>,
  );
const later = () => act(async () => { await jest.advanceTimersByTimeAsync(1500); });

beforeEach(() => {
  localStorage.clear();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

it('propose après la page une question repliée sur son animal, corrigée sans score ni envoi', async () => {
  const sent = jest.fn();
  global.fetch = sent;
  const view = open([cat]);
  expect(view.container.textContent).toBe('');
  await later();
  const details = view.container.querySelector('details')!;
  expect(details.open).toBe(false);
  expect(screen.getByText('Une question sur Mimi')).toBeTruthy();
  const answers = within(details.querySelector('ul')!).getAllByRole('button', { hidden: true });
  expect(answers).toHaveLength(4);
  fireEvent.click(answers[0]);
  // Les réponses ont disparu : le focus passe à la correction, lue par le lecteur d'écran.
  expect(document.activeElement?.textContent).toMatch(/C’est bien ça|La bonne réponse/);
  expect(view.container.textContent).not.toMatch(/score|série/i);
  expect(sent).not.toHaveBeenCalled();
});

it('se referme pour la journée', async () => {
  const first = open([cat]);
  await later();
  fireEvent.click(screen.getByRole('button', { name: 'Masquer la question pour aujourd’hui' }));
  expect(first.container.textContent).toBe('');
  first.unmount();
  const again = open([cat]);
  await later();
  expect(again.container.textContent).toBe('');
});

it('revient avec une nouvelle question quand l’app reste ouverte jusqu’au lendemain', async () => {
  jest.setSystemTime(new Date(2026, 11, 22, 22));
  const view = open([cat]);
  await later();
  fireEvent.click(screen.getByRole('button', { name: 'Masquer la question pour aujourd’hui' }));
  jest.setSystemTime(new Date(2026, 11, 23, 8));
  fireEvent(document, new Event('visibilitychange'));
  await later();
  expect(view.container.querySelector('details')).toBeTruthy();
});

it('ne montre rien quand aucune question ne concerne l’animal', async () => {
  const view = open([{ id: 'h', name: 'Tempête', speciesId: 1, scientificName: 'Equus caballus', class: 'Mammalia', category: 'mammifère' }]);
  await later();
  expect(view.container.textContent).toBe('');
});
