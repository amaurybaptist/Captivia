import { forgetPersonalEntries } from '../device-data';

beforeEach(() => localStorage.clear());

it('efface ce qui appartient au compte, y compris une clé inconnue ; garde les réglages de l’appareil', () => {
  for (const key of ['captivia.theme', 'captivia.locale', 'captivia.installInvite', 'captivia.push.token', 'captivia.calendar', 'captivia:brouillon', 'captivia.cleFuture', 'autre-site']) {
    localStorage.setItem(key, 'x');
  }
  forgetPersonalEntries();
  expect(Object.keys(localStorage).sort()).toEqual(['autre-site', 'captivia.installInvite', 'captivia.locale', 'captivia.push.token', 'captivia.theme']);
});

it('stockage bloqué : ne casse pas la déconnexion', () => {
  const blocked = jest.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new Error('SecurityError');
  });
  expect(forgetPersonalEntries).not.toThrow();
  blocked.mockRestore();
});
