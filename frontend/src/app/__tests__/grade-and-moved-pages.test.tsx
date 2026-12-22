/** La page Grade, et les anciennes adresses qui mènent à leur page unique. */
import { fireEvent, screen, waitFor } from '@testing-library/react';

jest.unmock('next-intl');
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('@/i18n/navigation', () => jest.requireActual('@/test-support/care').navigationMock(() => mockRouter));
const mockSession = { user: { id: 'u1', email: 'a@b.c' }, token: 'jwt', isLoading: false };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockSession }));

import { fakeApi, jsonResponse, renderFrench } from '@/test-support/care';
import CalendarRedirect from '../[locale]/(app)/agenda/calendrier/page';
import GradePage from '../[locale]/(app)/parametres/grade/page';
import ReportsRedirect from '../[locale]/(app)/parametres/grade/rapports/page';
import AdvancedRedirect from '../[locale]/(app)/parametres/notifications/avance/page';

const grade = { points: 620, grade: 'silver', nextGrade: 'gold', pointsInCurrent: 120, pointsNeededForNext: 1000, progressPercent: 12 };

it('dit où en est la personne, ce qui rapporte des points, et renvoie vers les soins', async () => {
  fakeApi({ 'GET /users/me/grade': grade });
  renderFrench(<GradePage />);
  expect(await screen.findByText('Vers Or')).toBeInTheDocument();
  const bar = screen.getByRole('progressbar', { name: 'Progression vers le prochain grade' });
  expect(bar).toHaveAttribute('aria-valuenow', '620');
  expect(bar).toHaveAttribute('aria-valuemax', '1500');
  expect(screen.getByText('Encore 880 points avant Or')).toBeInTheDocument();
  expect(screen.getByText(/vaut 2 points/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Voir les soins du jour' })).toHaveAttribute('href', '/mes-animaux');
});

it('un échec propose de réessayer', async () => {
  const api = fakeApi({ 'GET /users/me/grade': jsonResponse({}, 500) });
  renderFrench(<GradePage />);
  expect(await screen.findByText('Votre grade n’a pas pu être chargé.')).toBeInTheDocument();
  api.routes['GET /users/me/grade'] = grade;
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
  expect(await screen.findByText('Vers Or')).toBeInTheDocument();
});

it.each([
  ['calendrier', CalendarRedirect, '/agenda?vue=mois'],
  ['réglages avancés', AdvancedRedirect, '/parametres/notifications'],
  ['rapports', ReportsRedirect, '/parametres/grade'],
])('l’ancienne page « %s » mène à la nouvelle, avec un lien si le navigateur ne suit pas', async (_name, Page, href) => {
  mockRouter.replace.mockReset();
  renderFrench(<Page />);
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith(href));
  expect(screen.getByRole('link')).toHaveAttribute('href', href);
});
