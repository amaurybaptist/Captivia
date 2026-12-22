import { act, fireEvent, render, screen } from '@testing-library/react';
import { InstallCard, InstallInvite } from '../InstallApp';
import { INSTALL_CHANGE_EVENT, visitAllowsInvite } from '@/lib/install';

let pathname = '/mes-animaux';
jest.mock('@/i18n/navigation', () => ({ usePathname: () => pathname }));
let user: Record<string, unknown> | null = null;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));

const prompt = jest.fn();
const offer = (outcome = 'accepted') =>
  act(() => {
    window.captiviaInstallPrompt = Object.assign(new Event('beforeinstallprompt'), {
      prompt: prompt.mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: outcome as 'accepted' | 'dismissed' }),
    });
    window.dispatchEvent(new Event(INSTALL_CHANGE_EVENT));
  });
const yesterday = () => visitAllowsInvite(new Date(Date.now() - 86_400_000));

beforeEach(() => {
  localStorage.clear();
  window.captiviaInstallPrompt = null;
  pathname = '/mes-animaux';
  user = { id: 'a', email: 'a@exemple.test', emailVerified: true };
  prompt.mockClear();
});

it('rien le premier jour, l’invitation le lendemain', () => {
  const first = render(<InstallInvite />);
  offer();
  expect(screen.queryByText('installTitle')).toBeNull();
  first.unmount();

  localStorage.clear();
  yesterday();
  render(<InstallInvite />);
  offer();
  expect(screen.getByRole('heading', { name: 'installTitle' })).toBeInTheDocument();
});

it.each([
  ['invité', { id: 'a', email: null, isGuest: true }, '/mes-animaux'],
  ['adresse à vérifier', { id: 'a', email: 'a@exemple.test', emailVerified: false }, '/mes-animaux'],
  ['autre page', { id: 'a', email: 'a@exemple.test', emailVerified: true }, '/agenda'],
  ['visiteur', null, '/mes-animaux'],
])('pas d’invitation : %s', (_, who, path) => {
  user = who;
  pathname = path;
  yesterday();
  render(<InstallInvite />);
  offer();
  expect(screen.queryByText('installTitle')).toBeNull();
});

it('refusée une fois, elle ne revient plus ; « Compte » garde la proposition', () => {
  yesterday();
  const invite = render(<InstallInvite />);
  offer();
  fireEvent.click(screen.getByRole('button', { name: 'installDismiss' }));
  expect(screen.queryByText('installTitle')).toBeNull();
  invite.unmount();
  render(<InstallInvite />);
  expect(screen.queryByText('installTitle')).toBeNull();
  render(<InstallCard />);
  expect(screen.getByRole('button', { name: 'installAction' })).toBeInTheDocument();
});

it('« Installer » ouvre la fenêtre du navigateur ; un refus vaut réponse', async () => {
  yesterday();
  render(<InstallInvite />);
  offer('dismissed');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'installAction' })));
  expect(prompt).toHaveBeenCalledTimes(1);
  expect(visitAllowsInvite()).toBe(false);
});

it('iPhone : la marche à suivre remplace le bouton', () => {
  const agent = jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)');
  render(<InstallCard />);
  expect(screen.getByText(/installSteps/)).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
  agent.mockRestore();
});

it('app déjà installée ou navigateur sans installation : rien', () => {
  render(<InstallCard />);
  expect(screen.queryByText('installTitle')).toBeNull();
});
