import { fireEvent, render, screen } from '@testing-library/react';
import { EMPTY_MEDICAL_FILTERS, filterMedicalHistory, MedicalFilters } from './MedicalFilters';
import type { SheetEvent } from '@/lib/today';

jest.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const entries: SheetEvent[] = [
  { id: 'vacc', date: '2026-03-01T12:00:00', allDay: true, title: 'Rappel', status: 'done', kind:'vaccine' },
  { id: 'due', date: '2026-05-01T12:00:00', allDay: true, title: 'Rappel', status: 'planned', kind:'vaccineDue' },
  { id: 'visit', date: '2026-03-01T12:00:00', allDay: true, title: 'Vétérinaire', detail: 'Sky', status: 'done', kind:'visit' },
];

describe('suivi médical avancé', () => {
  it('filtre par catégorie, dates inclusives et recherche sans diacritiques sans modifier les données', () => {
    expect(filterMedicalHistory(entries, { ...EMPTY_MEDICAL_FILTERS, category: 'vaccine' }).map(e=>e.id)).toEqual(['vacc','due']);
    expect(filterMedicalHistory(entries, { ...EMPTY_MEDICAL_FILTERS, category: 'vaccine', from: '2026-03-01', to: '2026-03-01' }).map(e=>e.id)).toEqual(['vacc']);
    expect(filterMedicalHistory(entries, { ...EMPTY_MEDICAL_FILTERS, search: 'veterinaire' }).map(e=>e.id)).toEqual(['visit']);
    expect(filterMedicalHistory(entries, { ...EMPTY_MEDICAL_FILTERS, search: 'Sky' }).map(e=>e.id)).toEqual(['visit']);
    expect(filterMedicalHistory(entries, EMPTY_MEDICAL_FILTERS)).toEqual(entries);
  });

  it('réserve uniquement les contrôles de filtre aux comptes Premium', () => {
    const onChange = jest.fn();
    const view = render(<MedicalFilters premium={false} filters={EMPTY_MEDICAL_FILTERS} onChange={onChange} />);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href','/parametres/abonnement');
    view.rerender(<MedicalFilters premium filters={EMPTY_MEDICAL_FILTERS} onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'vaccine' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY_MEDICAL_FILTERS, category: 'vaccine' });
    fireEvent.click(screen.getByRole('button'));
    expect(onChange).toHaveBeenLastCalledWith(EMPTY_MEDICAL_FILTERS);
  });
});
