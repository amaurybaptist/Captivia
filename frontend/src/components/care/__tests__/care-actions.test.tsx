/** Cocher, passer, reporter, annuler : ce que la personne voit, et ce qui part à l'API. */
import { useCallback, useState } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());
const putOne = jest.fn();
const putMany = jest.fn();
jest.mock('@/lib/agenda', () => ({
  ...jest.requireActual('@/lib/agenda'),
  putOccurrence: (...args: unknown[]) => putOne(...args),
  putOccurrences: (...args: unknown[]) => putMany(...args),
}));

import { AgendaApiError, type AgendaItem, type OccurrenceInput } from '@/lib/agenda';
import { CARE_CHANGED_EVENT } from '@/lib/care-events';
import { PARIS, careItem, deferred, renderFrench, settle } from '@/test-support/care';
import { CareFeedback } from '../CareFeedback';
import { CareRow, type CareRowProps } from '../CareRow';
import { MissedCares } from '../MissedCares';
import { useCareActions } from '../useCareActions';
import type { AgendaPatches } from '../useAgenda';

const reload = jest.fn(async () => null);
const answer = (input: OccurrenceInput, over = {}) => ({
  id: `${input.type}:${input.sourceId}:${input.scheduledAt}`,
  // L'API rend un rendez-vous passé comme « annulé ».
  status: input.type === 'vet_appointment' && input.status === 'skipped' ? 'cancelled' : input.status,
  eventId: 'ev',
  snoozedUntil: input.snoozeMinutes ? '2026-12-22T07:25:00.000Z' : null,
  pointsAwarded: 0,
  ...over,
});

function Screen({ items: initial, missed = false, row = {} }: { items: AgendaItem[]; missed?: boolean; row?: Partial<CareRowProps> }) {
  const [items, setItems] = useState(initial);
  const patch = useCallback((patches: AgendaPatches) => setItems((list) => list.map((i) => ({ ...i, ...patches.get(i.id) }))), []);
  const actions = useCareActions({ token: 'jwt', timeZone: PARIS, patch, reload });
  return (
    <>
      {missed ? (
        <MissedCares items={items} timeZone={PARIS} showAnimal actions={actions} />
      ) : (
        <ul>
          {items.map((i) => (
            <CareRow key={i.id} item={i} timeZone={PARIS} actions={actions} snoozeMinutes={15} {...row} />
          ))}
        </ul>
      )}
      <CareFeedback feedback={actions.feedback} onDismiss={actions.dismiss} />
    </>
  );
}

const box = () => screen.getByRole('checkbox');
const status = () => screen.getByRole('status');
const undo = () => fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
const more = (title = 'Nourrissage') => fireEvent.click(screen.getByRole('button', { name: `Autres choix pour ${title}` }));
const sent = () => putOne.mock.calls.map(([, input]) => input as OccurrenceInput);

beforeEach(() => {
  jest.clearAllMocks();
  putOne.mockImplementation(async (_token, input) => ({ occurrence: answer(input) }));
  putMany.mockImplementation(async (_token, inputs: OccurrenceInput[]) => ({ occurrences: inputs.map((i) => answer(i)) }));
});

describe('cocher un soin', () => {
  it('se voit tout de suite, part à l’API, et s’annule', async () => {
    const changed = jest.fn();
    window.addEventListener(CARE_CHANGED_EVENT, changed);
    const reply = deferred<unknown>();
    putOne.mockReturnValueOnce(reply.promise);
    const item = careItem();
    renderFrench(<Screen items={[item]} />);

    fireEvent.click(box());
    expect(box()).toBeChecked();
    await settle();
    expect(putOne).toHaveBeenCalledWith('jwt', { type: 'routine', sourceId: 'r1', scheduledAt: item.date, status: 'done' });
    // Rien n'est annoncé avant que ce soit enregistré.
    expect(status()).toBeEmptyDOMElement();
    await act(async () => reply.resolve({ occurrence: answer(sent()[0], { pointsAwarded: 5 }) }));
    expect(status()).toHaveTextContent('Nourrissage : fait. +5 points');
    expect(changed).toHaveBeenCalledTimes(1);

    undo();
    expect(box()).not.toBeChecked();
    await waitFor(() => expect(status()).toHaveTextContent('Nourrissage : de nouveau à faire.'));
    expect(sent().map((i) => i.status)).toEqual(['done', 'pending']);
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
    window.removeEventListener(CARE_CHANGED_EVENT, changed);
  });

  it('un refus remet la case comme avant et le dit', async () => {
    putOne.mockRejectedValueOnce(new AgendaApiError('HTTP 500', 500));
    renderFrench(<Screen items={[careItem()]} />);
    fireEvent.click(box());
    await waitFor(() => expect(status()).toHaveTextContent('Le changement n’a pas été enregistré.'));
    expect(box()).not.toBeChecked();
    expect(reload).not.toHaveBeenCalled();
  });

  it('un soin supprimé entre-temps relit la liste', async () => {
    putOne.mockRejectedValueOnce(new AgendaApiError('HTTP 404', 404));
    renderFrench(<Screen items={[careItem()]} />);
    fireEvent.click(box());
    await waitFor(() => expect(status()).toHaveTextContent('Ce soin a changé ou n’existe plus.'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('cocher puis décocher vite : envoyés dans l’ordre, le dernier geste reste à l’écran', async () => {
    const first = deferred<unknown>();
    putOne.mockReturnValueOnce(first.promise);
    renderFrench(<Screen items={[careItem()]} />);
    fireEvent.click(box());
    fireEvent.click(box());
    await settle();
    expect(putOne).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve({ occurrence: answer(sent()[0]) }));
    await settle();
    expect(sent().map((i) => i.status)).toEqual(['done', 'pending']);
    expect(box()).not.toBeChecked();
  });

  it('un vaccin coché propose de noter l’injection au lieu de s’éteindre en silence', () => {
    const onVaccine = jest.fn();
    const vaccine = careItem({ type: 'vaccination', title: 'Rage', allDay: true });
    renderFrench(<Screen items={[vaccine]} row={{ onVaccine }} />);
    fireEvent.click(box());
    expect(onVaccine).toHaveBeenCalledWith(vaccine);
    expect(putOne).not.toHaveBeenCalled();
  });
});

describe('les autres choix', () => {
  it('reporter garde le soin à faire et donne l’heure du prochain rappel', async () => {
    renderFrench(<Screen items={[careItem({ late: true })]} />);
    expect(screen.getByText('En retard')).toBeInTheDocument();
    more();
    fireEvent.click(screen.getByRole('button', { name: 'Reporter de 15 min' }));
    await waitFor(() => expect(status()).toHaveTextContent('Nourrissage : prochain rappel à 08:25.'));
    expect(sent()[0]).toMatchObject({ status: 'pending', snoozeMinutes: 15 });
    expect(box()).not.toBeChecked();
    expect(screen.getByText('Rappel à 08:25')).toBeInTheDocument();

    undo();
    await waitFor(() => expect(sent()).toHaveLength(2));
    // `null` : l'API retire le report. Sans lui, le rappel resterait reporté malgré le message.
    expect(sent()[1]).toMatchObject({ status: 'pending', snoozeMinutes: null });
    await waitFor(() => expect(screen.getByText('En retard')).toBeInTheDocument());
  });

  it('le panneau refermé rend le focus au bouton qui l’a ouvert', async () => {
    renderFrench(<Screen items={[careItem()]} />);
    more();
    const later = screen.getByRole('button', { name: 'Reporter de 15 min' });
    later.focus();
    fireEvent.click(later);
    expect(screen.getByRole('button', { name: 'Autres choix pour Nourrissage' })).toHaveFocus();
    // « Annuler » disparaît lui aussi : retour au même endroit.
    const cancel = await screen.findByRole('button', { name: 'Annuler' });
    cancel.focus();
    fireEvent.click(cancel);
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'Autres choix pour Nourrissage' })).toHaveFocus();
  });

  it('passer, puis remettre à faire', async () => {
    renderFrench(<Screen items={[careItem()]} />);
    more();
    fireEvent.click(screen.getByRole('button', { name: 'Passer cette fois' }));
    await waitFor(() => expect(status()).toHaveTextContent('Nourrissage : passé.'));
    expect(sent()[0].status).toBe('skipped');
    more();
    fireEvent.click(screen.getByRole('button', { name: 'Remettre à faire' }));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1].status).toBe('pending');
  });

  it('un rendez-vous s’annule, il ne se « reporte » pas de quelques minutes', async () => {
    renderFrench(<Screen items={[careItem({ type: 'vet_appointment', title: 'Clinique' })]} />);
    more('Clinique');
    expect(screen.queryByRole('button', { name: /Reporter/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le rendez-vous' }));
    await waitFor(() => expect(status()).toHaveTextContent('Rendez-vous annulé : Clinique.'));
    expect(screen.getByRole('listitem')).toHaveAttribute('data-status', 'cancelled');
  });

  it('un rappel personnel se modifie dans les réglages, un soin dans sa fenêtre', () => {
    const onEdit = jest.fn();
    const care = careItem();
    renderFrench(<Screen items={[careItem({ type: 'reminder', title: 'Mue', animalId: null, animalName: null, sourceId: 'Mue' }), care]} row={{ onEdit }} />);
    more('Mue');
    expect(screen.getByRole('link', { name: 'Modifier' })).toHaveAttribute('href', '/parametres/notifications');
    more();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier' }));
    expect(onEdit).toHaveBeenCalledWith(care);
  });

  it('un jour à venir n’a pas de case ; un jour trop ancien se lit sans se modifier', () => {
    const { unmount } = renderFrench(<Screen items={[careItem()]} row={{ checkable: false }} />);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    more();
    expect(screen.getByRole('button', { name: 'Fait' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reporter/ })).not.toBeInTheDocument();
    unmount();
    renderFrench(<Screen items={[careItem()]} row={{ checkable: false, locked: true }} />);
    more();
    expect(screen.queryByRole('button', { name: 'Fait' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Passer cette fois' })).not.toBeInTheDocument();
  });
});

describe('soins oubliés', () => {
  const day = (n: number, over = {}) => careItem({ day: `2026-12-${n}`, ...over });

  it('un soin manqué trois fois tient sur une ligne et se règle d’un geste', async () => {
    renderFrench(<Screen missed items={[day(21), day(20), day(19), day(21, { sourceId: 'r2', title: 'Brossage', animalName: 'Moka' })]} />);
    const [meal] = screen.getAllByRole('listitem');
    expect(meal).toHaveTextContent('Kaa · 3 fois, la dernière lundi 21 à 08:00');
    fireEvent.click(within(meal).getByRole('button', { name: 'Fait : Nourrissage' }));
    await waitFor(() => expect(status()).toHaveTextContent('3 soins faits.'));
    expect(putMany.mock.calls[0][1]).toHaveLength(3);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    undo();
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
  });

  it('« Tout passer » règle la semaine, par envois de cent', async () => {
    const many = Array.from({ length: 130 }, (_, i) => day(21, { sourceId: `r${i}`, title: `Soin ${i}` }));
    renderFrench(<Screen missed items={many} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Voir 127 autres soins' }));
    expect(screen.getAllByRole('listitem')).toHaveLength(130);
    fireEvent.click(screen.getByRole('button', { name: 'Tout passer' }));
    await waitFor(() => expect(status()).toHaveTextContent('130 soins passés.'));
    expect(putMany.mock.calls.map(([, inputs]) => inputs.length)).toEqual([100, 30]);
    expect(screen.queryByText('Oubliés ?')).not.toBeInTheDocument();
  });

  it('un second envoi refusé : la liste est relue, le premier est peut-être enregistré', async () => {
    const many = Array.from({ length: 130 }, (_, i) => day(21, { sourceId: `r${i}`, title: `Soin ${i}` }));
    putMany.mockImplementationOnce(async (_token, inputs: OccurrenceInput[]) => ({ occurrences: inputs.map((i) => answer(i)) }));
    putMany.mockRejectedValueOnce(new AgendaApiError('network', 0));
    renderFrench(<Screen missed items={many} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tout passer' }));
    await waitFor(() => expect(status()).toHaveTextContent('Le changement n’a pas été enregistré.'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('une ligne réglée rend le focus à la section', async () => {
    renderFrench(<Screen missed items={[day(21), day(21, { sourceId: 'r2', title: 'Brossage' })]} />);
    const button = screen.getByRole('button', { name: 'Fait : Nourrissage' });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole('region', { name: 'Oubliés ?' })).toHaveFocus();
    await settle();
  });
});

describe('le message de confirmation', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('reste tant que la souris ou le focus est dessus, puis s’efface seul', () => {
    const onDismiss = jest.fn();
    renderFrench(<CareFeedback feedback={{ id: 1, text: 'Fait', undo: jest.fn() }} onDismiss={onDismiss} />);
    const button = screen.getByRole('button', { name: 'Annuler' });
    fireEvent.focus(button);
    act(() => void jest.advanceTimersByTime(20_000));
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.blur(button);
    act(() => void jest.advanceTimersByTime(8_000));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('la zone d’annonce est là avant le premier message', () => {
    renderFrench(<CareFeedback feedback={null} onDismiss={jest.fn()} />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  });
});
