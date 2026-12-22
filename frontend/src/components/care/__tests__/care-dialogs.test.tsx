/** Ajouter, modifier, supprimer un soin depuis l'agenda ; noter un vaccin, une pesée, une remarque. */
import { fireEvent, screen, waitFor } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock());

import type { AgendaItem } from '@/lib/agenda';
import { PARIS, TODAY, careItem, jsonResponse, renderFrench } from '@/test-support/care';
import { CareFormDialog, type CareFormRequest } from '../CareFormDialog';
import { DayNote, noteRecord } from '../DayNote';
import { VaccineDialog } from '../VaccineDialog';
import { WeighDialog } from '../WeighDialog';

const fetchMock = global.fetch as jest.Mock;
/** Ce que rend la lecture du soin à modifier ; les écritures rendent `{ id }`. */
let stored: unknown[] = [];
let writeStatus = 200;
const writes = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([url, init]) => ({ url: String(url), method: init.method as string, body: init.body ? JSON.parse(init.body) : null }));

const onClose = jest.fn();
const onSaved = jest.fn();
const open = (request: CareFormRequest, today = TODAY) =>
  renderFrench(
    <CareFormDialog
      request={request}
      token="jwt"
      animals={[{ id: 'a1', name: 'Kaa' }, { id: 'a2', name: 'Moka' }]}
      today={today}
      timeZone={PARIS}
      onClose={onClose}
      onSaved={onSaved}
    />,
  );
const edit = async (item: AgendaItem, source: object) => {
  stored = [{ id: item.sourceId, ...source }];
  open({ item }, item.day);
  await screen.findByRole('button', { name: 'Enregistrer' });
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { selector: ':not([type=radio])' }), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));

beforeEach(() => {
  jest.clearAllMocks();
  stored = [];
  writeStatus = 200;
  fetchMock.mockImplementation(async (_url, init) =>
    init?.method && init.method !== 'GET' ? jsonResponse(writeStatus < 400 ? { id: 'new' } : { message: 'internal detail' }, writeStatus) : jsonResponse(stored),
  );
});

describe('modifier un soin régulier', () => {
  const monthly = { name: 'Repas', type: 'nourrissage', frequency: 'monthly', schedule: { time: '08:00', dayOfMonth: 31, startDate: '2026-01-01' } };

  it('renommer en février ne déplace pas le 31 du mois', async () => {
    await edit(careItem({ day: '2026-02-28' }), monthly);
    type('Nom de la routine (facultatif)', 'Repas du soir');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', title: 'Repas du soir', action: 'updated' })));
    expect(writes()).toEqual([
      expect.objectContaining({
        method: 'PATCH',
        url: expect.stringContaining('/animals/a1/routines/r1'),
        body: expect.objectContaining({ name: 'Repas du soir', schedule: expect.objectContaining({ dayOfMonth: 31, startDate: '2026-01-01' }) }),
      }),
    ]);
  });

  it('un refus du serveur garde la fenêtre ouverte, avec un message lisible', async () => {
    await edit(careItem(), monthly);
    writeStatus = 500;
    save();
    expect(await screen.findByText('L’enregistrement n’a pas abouti. Réessayez dans un instant.')).toBeInTheDocument();
    expect(screen.queryByText(/internal detail/)).not.toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Modifier le soin' })).toBeInTheDocument();
  });

  it('supprimer demande une confirmation qui dit ce qui disparaît', async () => {
    await edit(careItem(), monthly);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    expect(writes()).toEqual([]);
    expect(screen.getByText(/Ce soin disparaît de l’agenda, passé et à venir/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' })));
    expect(writes()[0]).toMatchObject({ method: 'DELETE' });
  });

  it('un soin disparu entre-temps renvoie vers la fiche', async () => {
    open({ item: careItem() });
    expect(await screen.findByText(/Ce soin n’est plus modifiable d’ici/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir la fiche de Kaa' })).toBeInTheDocument();
  });

  it('un soin illisible (réseau coupé) n’est pas dit supprimé, et se relit', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    open({ item: careItem() });
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.queryByText(/a été supprimé/)).not.toBeInTheDocument();
    fetchMock.mockImplementation(async () => jsonResponse([{ id: 'r1', ...monthly }]));
    fireEvent.click(retry);
    expect(await screen.findByLabelText('Nom de la routine (facultatif)')).toHaveValue('Repas');
  });
});

describe('ajouter un soin', () => {
  it('depuis un jour du mois : un soin ponctuel, ce jour-là', async () => {
    open({ day: '2026-12-29', animalId: 'a2' });
    type('Nom de la routine (facultatif)', 'Bain');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ day: '2026-12-29', action: 'created' })));
    expect(writes()[0]).toMatchObject({
      url: expect.stringContaining('/animals/a2/routines'),
      body: { frequency: 'once', schedule: { recurrence: 'once', date: '2026-12-29', time: '08:00' }, active: true },
    });
  });

  it('un champ manquant se dit à côté du champ, rien ne part', () => {
    open({ kind: 'vet_appointment' });
    save();
    expect(screen.getByLabelText(/Vétérinaire ou clinique/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByText('Champ à remplir.')).toHaveLength(3);
    expect(writes()).toEqual([]);
  });

  it('un rendez-vous se note à l’heure du compte, avec ses rappels à l’avance', async () => {
    open({ kind: 'vet_appointment', reason: 'Rappel de vaccin : Rage' });
    type(/Vétérinaire ou clinique/, 'Clinique du parc');
    type(/^Date/, '2027-07-05');
    type(/^Heure/, '09:30');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(writes()[0].body).toEqual({ vetName: 'Clinique du parc', date: '2027-07-05T07:30:00.000Z', reason: 'Rappel de vaccin : Rage', reminderDays: [7, 1] });
  });

  it('une heure qui n’existe pas ce jour-là est expliquée', async () => {
    open({ kind: 'vet_appointment' });
    type(/Vétérinaire ou clinique/, 'Clinique');
    type(/^Date/, '2027-03-28');
    type(/^Heure/, '02:30');
    save();
    expect(await screen.findByText(/Cette heure n’existe pas ce jour-là/)).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('un traitement plusieurs fois par jour envoie son intervalle', async () => {
    open({ kind: 'medication' });
    type(/^Médicament/, 'Enrofloxacine');
    type(/^Dose/, '0,5');
    type(/^Fréquence/, 'every_x_hours');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(writes()[0].body).toEqual({ name: 'Enrofloxacine', dose: '0,5', startDate: TODAY, frequency: 'every_x_hours', intervalHours: 8 });
  });

  it('un vaccin ne se note pas à l’avance', () => {
    open({ kind: 'vaccination' });
    type(/^Vaccin/, 'Rage');
    type(/^Date de l’injection/, '2026-12-30');
    save();
    expect(screen.getByText(/Une injection se note une fois faite/)).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });

  it('depuis un jour à venir, un vaccin y place son prochain rappel, sans inventer d’injection', async () => {
    open({ day: '2026-12-30' });
    fireEvent.click(screen.getByRole('radio', { name: 'Vaccin' }));
    expect(screen.getByLabelText(/^Date de l’injection/)).toHaveValue('');
    expect(screen.getByLabelText(/^Prochain rappel/)).toHaveValue('2026-12-30');
    type(/^Vaccin/, 'Rage');
    save();
    expect(screen.getByLabelText(/^Date de l’injection/)).toHaveAttribute('aria-invalid', 'true');
    expect(writes()).toEqual([]);
    fireEvent.click(screen.getByRole('radio', { name: 'Traitement' }));
    expect(screen.getByLabelText(/^Première prise/)).toHaveValue('2026-12-30');
  });
});

it('un rendez-vous à l’heure doublée d’automne garde son instant si l’heure n’a pas bougé', async () => {
  const date = '2026-10-25T01:30:00.000Z';
  await edit(careItem({ type: 'vet_appointment', day: '2026-10-25', date, sourceId: 'v1' }), { vetName: 'Clinique', date, reason: null, location: null });
  type('Adresse ou lieu', 'Rue Haute');
  save();
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(writes()[0].body).toMatchObject({ date, location: 'Rue Haute' });
});

describe('vaccin coché', () => {
  const vaccine = careItem({ type: 'vaccination', title: 'Rage', allDay: true, sourceId: 'v1' });
  const show = (dismiss?: () => void) =>
    renderFrench(<VaccineDialog item={vaccine} token="jwt" today={TODAY} onClose={onClose} onSaved={onSaved} onDismissReminder={dismiss} />);

  it('écrit l’injection au carnet avec le prochain rappel', async () => {
    show();
    type(/^Prochain rappel/, '2027-12-22');
    fireEvent.click(screen.getByRole('button', { name: 'Noter l’injection' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(writes()[0]).toMatchObject({ url: expect.stringContaining('/animals/a1/vaccinations'), body: { name: 'Rage', date: TODAY, nextDueDate: '2027-12-22' } });
    expect(screen.queryByRole('button', { name: 'Ne plus me le rappeler' })).not.toBeInTheDocument();
  });

  it('refuse un rappel avant l’injection, et peut s’éteindre sans rien écrire', () => {
    const dismiss = jest.fn();
    show(dismiss);
    type(/^Prochain rappel/, TODAY);
    fireEvent.click(screen.getByRole('button', { name: 'Noter l’injection' }));
    expect(screen.getByText('Le prochain rappel vient après l’injection.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ne plus me le rappeler' }));
    expect(dismiss).toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });
});

describe('pesée', () => {
  const show = () =>
    renderFrench(
      <WeighDialog
        targets={[{ id: 'a1', name: 'Kaa', lastKg: 0.05 }, { id: 'a2', name: 'Moka' }]}
        token="jwt"
        today={TODAY}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

  it('propose les grammes pour un petit animal et enregistre en kilogrammes', async () => {
    show();
    expect(screen.getByLabelText('Unité')).toHaveValue('g');
    type(/^Poids/, '52,5');
    save();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Kaa', expect.any(String)));
    expect(writes()[0].body).toEqual({ weightKg: 0.0525, measuredAt: TODAY });
  });

  it.each(['', '0', 'abc', '-3', '9000000'])('refuse « %s »', (value) => {
    show();
    type(/^Poids/, value);
    save();
    expect(screen.getByText(/Indiquez un poids plus grand que zéro/)).toBeInTheDocument();
    expect(writes()).toEqual([]);
  });
});

describe('note du jour', () => {
  const show = () => renderFrench(<DayNote animals={[{ id: 'a1', name: 'Kaa' }]} token="jwt" today={TODAY} />);

  it('range la note au carnet de santé, en un geste', async () => {
    show();
    type(/Une observation sur Kaa/, ' A peu mangé ce matin ');
    fireEvent.click(screen.getByRole('button', { name: 'Garder la note' }));
    expect(await screen.findByRole('listitem')).toHaveTextContent('Noté : A peu mangé ce matin');
    expect(writes()[0].body).toEqual({ type: 'medical_history', date: TODAY, title: 'A peu mangé ce matin' });
    expect(screen.getByLabelText(/Une observation sur Kaa/)).toHaveValue('');
    expect(screen.getByRole('link', { name: 'Voir la fiche de Kaa' })).toHaveAttribute('href', '/mes-animaux/a1#sante');
  });

  it('un échec garde le texte dans le champ', async () => {
    writeStatus = 500;
    show();
    type(/Une observation sur Kaa/, 'Mue en cours');
    fireEvent.click(screen.getByRole('button', { name: 'Garder la note' }));
    expect(await screen.findByText(/La note n’a pas été enregistrée/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Une observation sur Kaa/)).toHaveValue('Mue en cours');
  });

  it('un long texte garde un titre court et le texte entier dans les notes', () => {
    const long = `${'mot '.repeat(40)}fin`;
    const { title, notes } = noteRecord(long);
    expect(title.length).toBeLessThanOrEqual(81);
    expect(title.endsWith('…')).toBe(true);
    expect(notes).toBe(long);
    expect(noteRecord('Selles molles\nà surveiller')).toEqual({ title: 'Selles molles', notes: 'Selles molles\nà surveiller' });
  });
});
