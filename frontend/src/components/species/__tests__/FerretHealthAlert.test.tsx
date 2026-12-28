import { render, screen } from '@testing-library/react';
import { FerretHealthAlert } from '../FerretHealthAlert';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

it('affiche la prévention de la furette uniquement pour le furet domestique', () => {
  const { rerender } = render(<FerretHealthAlert speciesId={5282447} />);
  expect(screen.getByText('title')).toBeInTheDocument();
  expect(screen.getByText('urgent')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'source' })).toHaveAttribute('href', 'https://www.msdvetmanual.com/exotic-and-laboratory-animals/ferrets/management-of-ferrets');
  rerender(<FerretHealthAlert speciesId={5287871} />);
  expect(screen.queryByText('title')).not.toBeInTheDocument();
});
