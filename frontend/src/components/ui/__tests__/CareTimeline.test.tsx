import { render, screen, within } from '@testing-library/react';
import CareTimeline, { type CareStatus, type CareTimelineItem } from '../CareTimeline';

const STATUS: Record<CareStatus, string> = {
  done: 'Fait',
  due: 'À faire',
  overdue: 'En retard',
  planned: 'Prévu',
  skipped: 'Sauté',
};

const items: CareTimelineItem[] = [
  { id: 'a', date: '2026-10-02T08:00:00Z', title: 'Nourrissage', detail: 'Kaa · 1 rat moyen', status: 'due', kind: 'Routine' },
  { id: 'b', date: '2026-10-02T20:00:00Z', title: 'Baytril 2,5 %', detail: 'Nala · 0,2 ml', status: 'done', kind: 'Médicament' },
  { id: 'c', date: '2026-10-04T00:00:00Z', allDay: true, title: 'Vermifuge', status: 'overdue' },
  { id: 'd', date: '2026-10-07T14:00:00Z', title: 'Bilan annuel', status: 'skipped' },
];

function renderTimeline(extra: Partial<Parameters<typeof CareTimeline>[0]> = {}) {
  return render(
    <CareTimeline
      items={items}
      statusLabels={STATUS}
      label="Soins à venir"
      allDayLabel="Journée"
      locale="fr-FR"
      timeZone="UTC"
      {...extra}
    />,
  );
}

describe('ui/CareTimeline', () => {
  it('liste ordonnée nommée, une entrée par soin dans l’ordre', () => {
    renderTimeline();
    const list = screen.getByRole('list', { name: 'Soins à venir' });
    expect(list.tagName).toBe('OL');
    const entries = within(list).getAllByRole('listitem');
    expect(entries).toHaveLength(4);
    expect(entries.map((li) => li.getAttribute('data-status'))).toEqual(['due', 'done', 'overdue', 'skipped']);
  });

  it('statut toujours écrit (pas seulement la couleur) et nature du soin', () => {
    renderTimeline();
    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByText('À faire')).toHaveClass('text-warn');
    expect(within(first).getByText('Routine')).toBeInTheDocument();
    expect(within(second).getByText('Fait')).toHaveClass('text-ok');
    expect(first.querySelector('svg[data-status="due"]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('dates en <time datetime>, jour écrit au changement de jour seulement, heure sinon', () => {
    renderTimeline();
    const [first, second, third] = screen.getAllByRole('listitem');
    expect(first.querySelector('time')).toHaveAttribute('dateTime', '2026-10-02T08:00:00.000Z');
    expect(first.querySelector('time')).toHaveTextContent(/02 oct\./);
    expect(first.querySelector('time')).toHaveTextContent('08:00');
    expect(second.querySelector('time')).not.toHaveTextContent(/oct\./);
    expect(second.querySelector('time')).toHaveTextContent('20:00');
    expect(third.querySelector('time')).toHaveTextContent(/04 oct\./);
    expect(third.querySelector('time')).toHaveTextContent('Journée');
  });

  it('jour relatif : écrit une fois par jour, sans <time> qui annoncerait une date inventée', () => {
    renderTimeline({
      items: [
        { ...items[0], dayLabel: 'demain' },
        { ...items[1], dayLabel: 'demain' },
        { ...items[2], dayLabel: 'dans 3 jours' },
      ],
    });
    const [first, second, third] = screen.getAllByRole('listitem');
    expect(document.querySelector('time')).toBeNull();
    expect(first).toHaveTextContent(/demain\s*08:00/);
    expect(second).not.toHaveTextContent('demain');
    expect(second).toHaveTextContent('20:00');
    expect(third).toHaveTextContent(/dans 3 jours\s*Journée/);
  });

  it('soin sauté : titre barré ; action propre à une entrée', () => {
    renderTimeline({
      items: [
        { ...items[3] },
        { ...items[0], action: <button type="button">Marquer comme fait</button> },
      ],
    });
    expect(screen.getByText('Bilan annuel')).toHaveClass('line-through');
    expect(screen.getByRole('button', { name: 'Marquer comme fait' })).toBeInTheDocument();
  });

  it('liste vide : aucune entrée', () => {
    renderTimeline({ items: [] });
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('l’année s’écrit dès qu’elle n’est pas celle en cours : un soin ancien ne passe pas pour récent', () => {
    const year = new Date().getUTCFullYear();
    renderTimeline({
      items: [
        { id: 'old', date: `${year - 1}-10-02T08:00:00Z`, title: 'Ancien', status: 'done' },
        { id: 'now', date: `${year}-10-02T08:00:00Z`, title: 'Récent', status: 'done' },
      ],
    });
    const [old, current] = screen.getAllByRole('listitem');
    expect(old.querySelector('time')).toHaveTextContent(String(year - 1));
    expect(current.querySelector('time')).not.toHaveTextContent(String(year));
  });
});
