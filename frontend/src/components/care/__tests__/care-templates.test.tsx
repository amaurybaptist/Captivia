/** Soins conseillés pour une espèce, au premier animal comme depuis la fiche. */
import { createRef } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';

jest.unmock('next-intl');

import FirstCareStep from '@/app/[locale]/(app)/mes-animaux/_components/FirstCareStep';
import type { SpeciesRoutineTemplate } from '@/lib/api';
import { fakeApi, jsonResponse, renderFrench } from '@/test-support/care';

const TEMPLATES = [
  { id: 't1', type: 'nourrissage', name: 'Repas', frequency: 'weekly', schedule: { time: '18:00', days: [1, 4] } },
  { id: 't2', type: 'nettoyage', name: null, frequency: 'daily', schedule: { time: '09:00' } },
] as unknown as SpeciesRoutineTemplate[];
const POST = 'POST /users/me/animals/a1/routines';
const onAdded = jest.fn();
const onClose = jest.fn();
const start = (templates = TEMPLATES) => {
  const api = fakeApi({ [POST]: { id: 'r' } });
  renderFrench(
    <FirstCareStep animalId="a1" name="Kaa" token="jwt" templates={templates} headingRef={createRef()} headingLevel={2} onAdded={onAdded} onClose={onClose} onBusyChange={() => undefined} />,
  );
  return api;
};
const add = () => fireEvent.click(screen.getByRole('button', { name: /^Ajouter/ }));

beforeEach(() => jest.clearAllMocks());

it('tout est coché, l’heure s’ajuste, et les jours conseillés sont gardés', async () => {
  const api = start();
  expect(screen.getByRole('checkbox', { name: /Repas/ })).toBeChecked();
  expect(screen.getByText(/lundi et jeudi/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /Nettoyage/ }));
  fireEvent.change(screen.getByLabelText('Heure : Repas'), { target: { value: '19:30' } });
  add();
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onAdded).toHaveBeenCalledWith(1);
  expect(api.writes().map(({ body }) => body)).toEqual([
    { type: 'nourrissage', name: 'Repas', frequency: 'weekly', schedule: expect.objectContaining({ days: [1, 4], time: '19:30' }), active: true },
  ]);
});

it('un envoi interrompu ne repart que pour ce qui manque', async () => {
  const api = start();
  let count = 0;
  api.routes[POST] = () => (++count === 2 ? jsonResponse({}, 500) : { id: 'r' });
  add();
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  add();
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(api.writes().map(({ body }) => (body as { type: string }).type)).toEqual(['nourrissage', 'nettoyage', 'nettoyage']);
  expect(onAdded).toHaveBeenCalledWith(2);
});

it('espèce sans soins conseillés : la page le dit et mène à la journée', () => {
  start([]);
  expect(screen.getByText(/Nous n’avons pas encore de soins conseillés/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Voir ma journée' }));
  expect(onClose).toHaveBeenCalled();
});
