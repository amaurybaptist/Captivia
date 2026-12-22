import { render, screen } from '@testing-library/react';
import EmptyState from '../EmptyState';
import AnimalSilhouette from '../AnimalSilhouette';

describe('ui/EmptyState', () => {
  it('un constat, un bénéfice, une action', () => {
    render(
      <EmptyState
        title="Aucune pesée enregistrée"
        benefit="Une pesée par mois suffit à repérer une perte de poids avant les premiers symptômes."
        action={<button type="button">Ajouter une pesée</button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Aucune pesée enregistrée' })).toBeInTheDocument();
    expect(screen.getByText(/Une pesée par mois/)).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('format page : décor de l’animal, décoratif, à la place de la silhouette', () => {
    const { container } = render(
      <EmptyState
        title="Aucun animal"
        benefit="Ajoutez votre premier animal pour ouvrir son carnet de santé."
        illustration={<AnimalSilhouette kind="reptile" />}
        headingLevel={2}
        size="page"
        place="desert"
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Aucun animal' }).className).toContain('text-h2');
    expect(container.querySelector('[data-place="desert"] .cv-scene')).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('format en ligne : la silhouette reste décorative', () => {
    const { container } = render(<EmptyState title="Aucune pesée" benefit="Une pesée par mois suffit." illustration={<AnimalSilhouette kind="reptile" />} />);
    expect(container.querySelector('svg')!.parentElement!).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.cv-scene')).not.toBeInTheDocument();
  });
});
