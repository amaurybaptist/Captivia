import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import messages from '../../../messages/fr.json';
import { ApiError, type Animal, type AnimalMeasurement, type BreedingRecord, type Medication, type Vaccination, type VetAppointment } from '@/lib/api';
import type { Records } from '../[locale]/(app)/mes-animaux/[id]/_components/useRecords';

jest.unmock('next-intl');

const calls: Record<string, jest.Mock> = {};
jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  api: new Proxy({}, { get: (_target, name: string) => (calls[name] ??= jest.fn(() => Promise.resolve({}))) }),
}));
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import BreedingSection from '../[locale]/(app)/mes-animaux/[id]/_components/BreedingSection';
import HealthRecordsSection from '../[locale]/(app)/mes-animaux/[id]/_components/HealthRecordsSection';
import MeasurementsSection from '../[locale]/(app)/mes-animaux/[id]/_components/MeasurementsSection';
import MedicationsSection from '../[locale]/(app)/mes-animaux/[id]/_components/MedicationsSection';
import VaccinationsSection from '../[locale]/(app)/mes-animaux/[id]/_components/VaccinationsSection';
import VetAppointmentsSection from '../[locale]/(app)/mes-animaux/[id]/_components/VetAppointmentsSection';

const NOW = new Date('2026-06-15T10:00:00');
const animal: Animal = { id: 'a1', name: 'Pistache', speciesId: 1 };
const reload = jest.fn(() => Promise.resolve());
const notify = jest.fn();
const ready = <T,>(items: T[], status: Records<T>['status'] = 'ready'): Records<T> => ({ items, status, reload });
const shared = { animal, token: 'tok', now: NOW, notify };

const show = (ui: ReactElement) =>
  render(
    <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
      {ui}
    </NextIntlClientProvider>,
  );
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (entry: string, action: string) => {
  press(`Actions pour « ${entry} »`);
  fireEvent.click(screen.getByRole('menuitem', { name: action }));
};
const save = async () => {
  await act(async () => press('Enregistrer'));
};

beforeAll(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'queueMicrotask', 'nextTick', 'setImmediate', 'performance'] });
});
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  for (const name of Object.keys(calls)) delete calls[name];
  reload.mockClear();
  notify.mockClear();
  window.localStorage.clear();
});

const medication = (over: Partial<Medication> = {}): Medication =>
  ({ id: 'm1', name: 'Metacam', dose: '0,2', unit: 'ml', frequency: 'daily', startDate: '2026-06-01T00:00:00.000Z', endDate: null, active: true, notes: null, ...over }) as Medication;

describe('traitements (CARNET-07, CARNET-12)', () => {
  it('un traitement se modifie : le formulaire reprend ses valeurs et seul le PATCH part', async () => {
    show(<MedicationsSection {...shared} records={ready([medication()])} />);
    choose('Metacam', 'Modifier');
    expect(screen.getByLabelText(/Nom du produit/)).toHaveValue('Metacam');
    expect(screen.getByLabelText(/Date de début/)).toHaveValue('2026-06-01');
    type(/^Dose/, '0,3');
    await save();
    expect(calls.updateMedication).toHaveBeenCalledWith('a1', 'm1', expect.objectContaining({ dose: '0,3', kind: 'treatment', startDate: '2026-06-01' }), 'tok');
    expect(calls.createMedication).toBeUndefined();
    expect(reload).toHaveBeenCalled();
  });

  it('vermifuge tous les trois mois : type, rythme et heure envoyés', async () => {
    show(<MedicationsSection {...shared} records={ready<Medication>([])} createRequest={1} />);
    type('Type', 'dewormer');
    type(/Nom du produit/, 'Milbemax');
    type(/^Dose/, '1');
    type(/Fréquence/, 'every_x_months');
    type(/Nombre de mois/, '3');
    press('Ajouter une heure');
    type('Prise 1', '19:00');
    await save();
    expect(calls.createMedication).toHaveBeenCalledWith(
      'a1',
      expect.objectContaining({ kind: 'dewormer', frequency: 'every_x_months', intervalCount: 3, times: ['19:00'], startDate: '2026-06-15' }),
      'tok',
    );
  });

  it('champs manquants et dates incohérentes : dits au bon endroit, rien n’est envoyé', async () => {
    show(<MedicationsSection {...shared} records={ready<Medication>([])} createRequest={1} />);
    type(/Date de fin/, '2026-06-01');
    await save();
    expect(screen.getByText('Indiquez le nom du produit.')).toBeInTheDocument();
    expect(screen.getByText('Indiquez la dose.')).toBeInTheDocument();
    expect(screen.getByText('La date de fin ne peut pas précéder la date de début.')).toBeInTheDocument();
    expect(calls.createMedication).toBeUndefined();
  });

  it('un traitement arrêté reprend depuis son menu, sans garder la date de fin passée', async () => {
    show(<MedicationsSection {...shared} records={ready([medication({ active: false, endDate: '2026-06-10T00:00:00.000Z' })])} />);
    expect(screen.getByText('Arrêté')).toBeInTheDocument();
    press('Actions pour « Metacam »');
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Reprendre' })));
    expect(calls.updateMedication).toHaveBeenCalledWith('a1', 'm1', { active: true, endDate: null }, 'tok');
  });
});

describe('traitements, relecture adverse', () => {
  it('arrêt par erreur : la reprise retrouve la fin prévue', async () => {
    const planned = medication({ endDate: '2026-07-11T00:00:00.000Z' });
    const ui = (item: Medication) => (
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        <MedicationsSection {...shared} records={ready([item])} />
      </NextIntlClientProvider>
    );
    const { rerender } = render(ui(planned));
    press('Actions pour « Metacam »');
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Arrêter' })));
    expect(calls.updateMedication).toHaveBeenLastCalledWith('a1', 'm1', { active: false, endDate: '2026-06-15' }, 'tok');
    rerender(ui({ ...planned, active: false, endDate: '2026-06-15T00:00:00.000Z' }));
    press('Actions pour « Metacam »');
    await act(async () => fireEvent.click(screen.getByRole('menuitem', { name: 'Reprendre' })));
    expect(calls.updateMedication).toHaveBeenLastCalledWith('a1', 'm1', { active: true, endDate: '2026-07-11' }, 'tok');
  });

  it('fin corrigée à la main après un arrêt : l’ancienne prévision ne revient jamais', async () => {
    const ui = (item: Medication) => (
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        <MedicationsSection {...shared} records={ready([item])} />
      </NextIntlClientProvider>
    );
    const pick = async (name: string) => {
      press('Actions pour « Metacam »');
      await act(async () => fireEvent.click(screen.getByRole('menuitem', { name })));
    };
    const { rerender } = render(ui(medication({ endDate: '2026-07-11T00:00:00.000Z' })));
    await pick('Arrêter');
    // Repris, puis fin vidée (traitement au long cours), puis arrêté et repris de nouveau.
    rerender(ui(medication({ endDate: null })));
    await pick('Arrêter');
    rerender(ui(medication({ active: false, endDate: '2026-06-15T00:00:00.000Z' })));
    await pick('Reprendre');
    expect(calls.updateMedication).toHaveBeenLastCalledWith('a1', 'm1', { active: true, endDate: null }, 'tok');
    expect(notify.mock.lastCall[0]).toContain('sans date de fin');
  });

  it('animal archivé : une fin prévue après l’archivage n’est pas racontée comme un fait', () => {
    const archived: Animal = { ...animal, archivedAt: '2026-06-10T09:00:00.000Z', archiveReason: 'deceased' };
    show(
      <MedicationsSection
        {...shared}
        animal={archived}
        now={new Date('2027-01-05T10:00:00')}
        readOnly
        records={ready([medication({ endDate: '2026-12-31T00:00:00.000Z' })])}
      />,
    );
    expect(screen.getByText(/1 juin 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/31 déc/)).not.toBeInTheDocument();
    expect(screen.queryByText('Terminé')).not.toBeInTheDocument();
  });

  it('animal archivé avant le début d’un traitement : il est dit non commencé', () => {
    const archived: Animal = { ...animal, archivedAt: '2026-06-10T09:00:00.000Z', archiveReason: 'deceased' };
    show(<MedicationsSection {...shared} animal={archived} readOnly records={ready([medication({ startDate: '2026-06-14T00:00:00.000Z' })])} />);
    expect(screen.getByText('Non commencé')).toBeInTheDocument();
  });

  it('« toutes les X heures » : l’heure envoyée est celle qui s’affiche', async () => {
    show(<MedicationsSection {...shared} records={ready([medication({ times: ['20:00', '08:00'] })])} />);
    choose('Metacam', 'Modifier');
    type(/Fréquence/, 'every_x_hours');
    type(/Nombre d.heures|heures/i, '12');
    expect(screen.getByLabelText('Prise 1')).toHaveValue('20:00');
    await save();
    expect(calls.updateMedication).toHaveBeenCalledWith('a1', 'm1', expect.objectContaining({ times: ['20:00'], intervalHours: 12 }), 'tok');
  });

  it('animal archivé : rien n’est « en cours », « à venir » ni « à confirmer »', () => {
    show(
      <>
        <MedicationsSection {...shared} readOnly records={ready([medication()])} />
        <VaccinationsSection {...shared} readOnly records={ready([{ id: 'v1', name: 'Rage', date: '2026-02-25T00:00:00.000Z', nextDueDate: '2027-02-25T00:00:00.000Z' } as Vaccination])} />
        <VetAppointmentsSection
          {...shared}
          readOnly
          records={ready([
            { id: 'r1', vetName: 'Dr Avant', date: '2026-06-01T10:00:00.000Z', status: 'scheduled', reminderDays: [] },
            { id: 'r2', vetName: 'Dr Après', date: '2026-07-01T10:00:00.000Z', status: 'scheduled', reminderDays: [] },
          ] as unknown as VetAppointment[])}
        />
      </>,
    );
    for (const name of ['Metacam', 'Rage', 'Dr Avant', 'Dr Après']) expect(screen.getByText(name)).toBeInTheDocument();
    for (const gone of [/En cours/, /À venir/, /À confirmer/, /Prochain rappel/, /Depuis/]) expect(screen.queryByText(gone)).not.toBeInTheDocument();
  });
});

describe('erreurs et suppressions (CARNET-05, CARNET-08)', () => {
  it('une rubrique illisible le dit et se relit ; elle ne passe pas pour vide', async () => {
    show(<MedicationsSection {...shared} records={ready<Medication>([], 'error')} />);
    expect(screen.getByText("Ces données n'ont pas pu être chargées.")).toBeInTheDocument();
    expect(screen.queryByText(/notez la dose et le rythme/)).not.toBeInTheDocument();
    await act(async () => press('Réessayer'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('suppression confirmée ; un échec se dit dans la fenêtre, qui reste ouverte', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    calls.deleteMedication = jest.fn(() => Promise.reject(new ApiError(500, 'Internal server error')));
    show(<MedicationsSection {...shared} records={ready([medication()])} />);
    choose('Metacam', 'Supprimer');
    const dialog = screen.getByRole('alertdialog', { name: 'Supprimer « Metacam » ?' });
    expect(calls.deleteMedication).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Supprimer' })));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('La suppression a échoué');
    expect(reload).not.toHaveBeenCalled();
    (console.error as jest.Mock).mockRestore();
  });

  it('longue liste : cinq entrées, puis la suite à la demande', () => {
    const many = Array.from({ length: 30 }, (_, i) => medication({ id: `m${i}`, name: `Produit ${i}` }));
    show(<MedicationsSection {...shared} records={ready(many)} />);
    expect(screen.getAllByRole('button', { name: /^Actions pour/ })).toHaveLength(5);
    press('Afficher 20 de plus (sur 25)');
    expect(screen.getAllByRole('button', { name: /^Actions pour/ })).toHaveLength(25);
  });

  it('animal archivé : les entrées se lisent, aucune action n’est proposée', () => {
    show(<MedicationsSection {...shared} records={ready([medication()])} readOnly />);
    expect(screen.getByText('Metacam')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ajouter|Actions/ })).not.toBeInTheDocument();
  });
});

describe('vaccins (CARNET-04)', () => {
  it('une injection refaite remplace l’ancienne échéance dépassée', () => {
    const records = ready<Vaccination>([
      { id: 'v1', name: 'Rage', date: '2024-04-01T00:00:00.000Z', nextDueDate: '2025-04-01T00:00:00.000Z' } as Vaccination,
      { id: 'v2', name: 'rage ', date: '2026-04-01T00:00:00.000Z', nextDueDate: '2027-04-01T00:00:00.000Z' } as Vaccination,
    ]);
    show(<VaccinationsSection {...shared} records={records} />);
    expect(screen.getByText('Remplacé')).toBeInTheDocument();
    expect(screen.queryByText(/dépassé/)).not.toBeInTheDocument();
    expect(screen.queryByText('1 avr. 2025')).not.toBeInTheDocument();
    expect(screen.getByText('1 avr. 2027')).toBeInTheDocument();
  });
});

describe('un vermifuge noté en quelques gestes, relu six mois plus tard', () => {
  it('le rythme passe aux mois, le nombre reste à dire ; un choix déjà fait n’est pas touché', () => {
    show(<MedicationsSection {...shared} records={ready<Medication>([])} createRequest={1} />);
    type('Type', 'dewormer');
    expect(screen.getByLabelText(/Fréquence/)).toHaveValue('every_x_months');
    expect(screen.getByLabelText(/Nombre de mois/)).toHaveValue('');
    type('Type', 'treatment');
    expect(screen.getByLabelText(/Fréquence/)).toHaveValue('daily');
    type(/Fréquence/, 'every_x_days');
    type(/Nombre de jours/, '15');
    type('Type', 'antiparasitic');
    expect(screen.getByLabelText(/Fréquence/)).toHaveValue('every_x_days');
    expect(screen.getByLabelText(/Nombre de jours/)).toHaveValue('15');
  });

  it('la prochaine dose est datée, celle du jour aussi ; rien pour un traitement clos', () => {
    const monthly = (over: Partial<Medication>) => medication({ kind: 'dewormer', frequency: 'every_x_months', intervalCount: 1, ...over });
    show(
      <MedicationsSection
        {...shared}
        records={ready([
          monthly({ id: 'm1', name: 'Milbemax', startDate: '2026-01-31T00:00:00.000Z' }),
          monthly({ id: 'm2', name: 'Drontal', startDate: '2026-05-15T00:00:00.000Z' }),
          monthly({ id: 'm3', name: 'Ancien', active: false }),
        ])}
      />,
    );
    expect(screen.getByText('Prochaine dose : 30 juin 2026')).toBeInTheDocument();
    expect(screen.getByText("À donner aujourd'hui, puis le 15 juil. 2026")).toBeInTheDocument();
    expect(screen.getAllByText(/Prochaine dose|À donner/)).toHaveLength(2);
  });
});

describe('rappel de vaccin fait', () => {
  const rabies = { id: 'v1', name: 'Rage', date: '2025-06-01T00:00:00.000Z', nextDueDate: '2026-06-01T00:00:00.000Z', vetName: 'Dr Lemaire' } as Vaccination;

  it.each(['menu', 'alerte'])('depuis le %s : nom et vétérinaire repris, nouvelle entrée créée', async (from) => {
    show(<VaccinationsSection {...shared} records={ready([rabies])} {...(from === 'alerte' ? { createRequest: 1, renewName: 'Rage' } : {})} />);
    if (from === 'menu') choose('Rage', 'Noter le rappel fait');
    expect(screen.getByLabelText(/Nom du vaccin/)).toHaveValue('Rage');
    expect(screen.getByLabelText('Vétérinaire')).toHaveValue('Dr Lemaire');
    expect(screen.getByLabelText('Prochain rappel')).toHaveValue('');
    await save();
    expect(calls.createVaccination).toHaveBeenCalledWith('a1', expect.objectContaining({ name: 'Rage', date: '2026-06-15', vetName: 'Dr Lemaire' }), 'tok');
    expect(calls.updateVaccination).toBeUndefined();
  });
});

describe('rendez-vous', () => {
  const visit: VetAppointment = { id: 'r1', vetName: 'Dr Lemaire', reason: 'Bilan', date: '2026-06-01T08:00:00.000Z', location: null, status: 'scheduled', reminderDays: [7, 1], reminderHours: 2, notes: null } as VetAppointment;

  it('rappel du jour même : le nombre d’heures choisi est envoyé', async () => {
    show(<VetAppointmentsSection {...shared} records={ready<VetAppointment>([])} createRequest={1} />);
    type(/Vétérinaire/, 'Dr Lemaire');
    type(/Date et heure/, '2026-07-01T09:30');
    type(/le jour du rendez-vous/, '3');
    await save();
    expect(calls.createVetAppointment).toHaveBeenCalledWith('a1', expect.objectContaining({ reminderHours: 3, date: new Date('2026-07-01T09:30').toISOString() }), 'tok');
  });

  it('date passée : une confirmation est demandée avant d’enregistrer', async () => {
    show(<VetAppointmentsSection {...shared} records={ready<VetAppointment>([])} createRequest={1} />);
    type(/Vétérinaire/, 'Dr Lemaire');
    type(/Date et heure/, '2026-05-01T09:30');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('Cette date est passée');
    expect(calls.createVetAppointment).toBeUndefined();
    await save();
    expect(calls.createVetAppointment).toHaveBeenCalledTimes(1);
  });

  it('après la visite, le compte rendu est gardé', async () => {
    show(<VetAppointmentsSection {...shared} records={ready([visit])} />);
    press(/^Actions pour/);
    fireEvent.click(screen.getByRole('menuitem', { name: 'La visite a eu lieu' }));
    type('Compte rendu', 'Rien à signaler.');
    await save();
    expect(calls.updateVetAppointment).toHaveBeenCalledWith('a1', 'r1', { status: 'done', notes: 'Rien à signaler.' }, 'tok');
  });
});

describe('pesées (CARNET-15, CARNET-26)', () => {
  const unitProps = { kind: 'reptile' as const, unit: 'g' as const, onUnitChange: jest.fn() };
  const weighing = (weightKg: number): AnimalMeasurement => ({ id: 'p1', weightKg, heightCm: null, measuredAt: '2026-06-01T00:00:00.000Z', notes: null }) as AnimalMeasurement;

  it('saisie en grammes, enregistrée en kilogrammes', async () => {
    show(<MeasurementsSection {...shared} {...unitProps} records={ready([weighing(0.06)])} createRequest={1} />);
    type('Poids', '61,5');
    await save();
    expect(calls.createMeasurement).toHaveBeenCalledWith('a1', expect.objectContaining({ weightKg: 0.0615, measuredAt: '2026-06-15' }), 'tok');
  });

  it('écart d’un facteur dix : signalé dans l’unité affichée, enregistré au second envoi', async () => {
    show(<MeasurementsSection {...shared} {...unitProps} records={ready([weighing(0.06)])} createRequest={1} />);
    type('Poids', '615');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(/615\sg.*60\sg/);
    expect(calls.createMeasurement).toBeUndefined();
    await save();
    expect(calls.createMeasurement).toHaveBeenCalledTimes(1);
  });

  it('première pesée invraisemblable pour la classe : l’unité est questionnée', async () => {
    show(<MeasurementsSection {...shared} {...unitProps} kind="mammal" records={ready<AnimalMeasurement>([])} createRequest={1} unit="kg" />);
    type('Poids', '4200');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('est-ce la bonne unité');
    expect(calls.createMeasurement).toBeUndefined();
  });

  it('l’espèce arrive pendant la saisie : l’unité lue au moment de taper reste celle du poids', async () => {
    const ui = (kind: 'other' | 'mammal', unit: 'g' | 'kg') => (
      <NextIntlClientProvider locale="fr" messages={messages} timeZone="Europe/Paris">
        <MeasurementsSection {...shared} records={ready<AnimalMeasurement>([])} kind={kind} unit={unit} onUnitChange={jest.fn()} createRequest={1} />
      </NextIntlClientProvider>
    );
    const { rerender } = render(ui('other', 'g'));
    type('Poids', '90');
    rerender(ui('mammal', 'kg'));
    expect(screen.getByRole('radio', { name: 'g' })).toBeChecked();
    await save();
    expect(calls.createMeasurement).toHaveBeenCalledWith('a1', expect.objectContaining({ weightKg: 0.09 }), 'tok');
  });

  it('classe inconnue : la première pesée se relit avec son unité avant d’être enregistrée', async () => {
    show(<MeasurementsSection {...shared} records={ready<AnimalMeasurement>([])} kind="other" unit="g" onUnitChange={jest.fn()} createRequest={1} />);
    type('Poids', '12');
    await save();
    expect(calls.createMeasurement).toBeUndefined();
    expect(screen.getByRole('alert')).toHaveTextContent(/12\sg/);
    await save();
    expect(calls.createMeasurement).toHaveBeenCalledWith('a1', expect.objectContaining({ weightKg: 0.012 }), 'tok');
  });

  it('classe inconnue : ajouter une note à la pesée enregistrée ne remet pas son poids en question', async () => {
    const only = { id: 'p1', measuredAt: '2026-06-01T00:00:00.000Z', weightKg: 0.54, heightCm: null, notes: null } as AnimalMeasurement;
    show(<MeasurementsSection {...shared} records={ready([only])} kind="other" unit="g" onUnitChange={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Actions pour/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Modifier' }));
    type('Notes', 'Après le repas');
    await save();
    expect(calls.updateMeasurement).toHaveBeenCalledWith('a1', 'p1', expect.objectContaining({ weightKg: 0.54, notes: 'Après le repas' }), 'tok');
  });

  it('date future refusée', async () => {
    show(<MeasurementsSection {...shared} {...unitProps} records={ready<AnimalMeasurement>([])} createRequest={1} />);
    type('Poids', '60');
    type(/^Date/, '2027-01-01');
    await save();
    expect(screen.getByText('Cette date est dans le futur.')).toBeInTheDocument();
    expect(calls.createMeasurement).toBeUndefined();
  });
});

describe('antécédents', () => {
  it('« Vaccin » n’est plus proposé, mais une ancienne entrée garde son type', () => {
    show(<HealthRecordsSection {...shared} records={ready([{ id: 'h1', type: 'vaccine', title: 'Rage', date: '2024-01-01T00:00:00.000Z', notes: null }])} />);
    press('Ajouter une entrée');
    expect(screen.queryByRole('radio', { name: 'Vaccin' })).not.toBeInTheDocument();
    press('Annuler');
    choose('Rage', 'Modifier');
    expect(screen.getByRole('radio', { name: 'Vaccin' })).toBeChecked();
  });
});

describe('reproduction (CARNET-06, CARNET-20)', () => {
  const options = () => within(screen.getByLabelText(/Type d'événement/)).getAllByRole('option').map((option) => option.textContent);

  it('un reptile pond : ponte, incubation et éclosion, avec leur nombre d’œufs', async () => {
    show(<BreedingSection {...shared} premium kind="reptile" records={ready<BreedingRecord>([])} createRequest={1} />);
    expect(options()).toEqual(['Accouplement', 'Ponte', 'Mise en incubation', 'Éclosion', 'Gestation', 'Naissance']);
    type(/Type d'événement/, 'laying');
    type(/Nombre d'œufs/, '12');
    await save();
    expect(calls.createBreedingRecord).toHaveBeenCalledWith('a1', expect.objectContaining({ eventType: 'laying', offspringCount: 12 }), 'tok');
  });

  it('un mammifère garde saillie, gestation et naissance', () => {
    show(<BreedingSection {...shared} premium kind="mammal" records={ready<BreedingRecord>([])} createRequest={1} />);
    expect(options()).toEqual(['Chaleurs', 'Saillie', 'Gestation', 'Naissance', 'Sevrage']);
  });

  it('refus 403 : la rubrique dit qu’elle demande Premium, sans message d’erreur', () => {
    show(<BreedingSection {...shared} premium kind="reptile" records={ready<BreedingRecord>([], 'locked')} />);
    expect(screen.getByText("Suivi de la reproduction disponible avec l'abonnement Premium")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un événement' })).not.toBeInTheDocument();
  });

  it('abonnement terminé : les entrées se lisent et se suppriment, sans ajout ni modification', () => {
    const entry = { id: 'b1', eventType: 'birth', date: '2024-05-04T00:00:00.000Z', offspringCount: 4, partnerName: null, notes: null } as unknown as BreedingRecord;
    show(<BreedingSection {...shared} premium={false} kind="mammal" records={ready([entry])} />);
    expect(screen.getByText(/se lisent, s’exportent et se suppriment toujours/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter un événement' })).not.toBeInTheDocument();
    press(/Naissance/);
    expect(screen.getByRole('menuitem', { name: 'Supprimer' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Modifier' })).not.toBeInTheDocument();
  });

  it('sans Premium et sans entrée : seulement ce que la rubrique demande', () => {
    show(<BreedingSection {...shared} premium={false} kind="mammal" records={ready<BreedingRecord>([])} />);
    expect(screen.getByText("Suivi de la reproduction disponible avec l'abonnement Premium")).toBeInTheDocument();
    expect(screen.queryByText(/se suppriment toujours/)).not.toBeInTheDocument();
  });

  it('une éclosion exige un nombre, zéro compris', async () => {
    show(<BreedingSection {...shared} premium kind="bird" records={ready<BreedingRecord>([])} createRequest={1} />);
    type(/Type d'événement/, 'hatching');
    await save();
    expect(screen.getByText('Indiquez un nombre, 0 compris.')).toBeInTheDocument();
    type(/Nombre d'éclosions/, '0');
    await save();
    await waitFor(() => expect(calls.createBreedingRecord).toHaveBeenCalledWith('a1', expect.objectContaining({ offspringCount: 0 }), 'tok'));
  });
});
