import fs from 'fs';
import path from 'path';
import { setFlash, takeFlash } from '../flash';
import { rememberLoginEmail, takeLoginEmail } from '../login-email';
import { forgetParkedGuest, parkGuest, readParkedGuests } from '../parked-guests';
import { isPasswordIssueCode, passwordIssue } from '../password';
import { clearSessionEnd, maskEmail, noteSessionEnd, readSessionEnd } from '../session-end';
import { TERMS_VERSION } from '../terms';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('conditions d’utilisation', () => {
  it('la version affichée ici est celle que l’API enregistre', () => {
    const constants = fs.readFileSync(path.join(__dirname, '../../../../backend/src/auth/auth.constants.ts'), 'utf8');
    expect(/CURRENT_TERMS_VERSION = '([^']+)'/.exec(constants)?.[1]).toBe(TERMS_VERSION);
  });
});

describe('règle du mot de passe', () => {
  it('compte 10 caractères au moins, 72 octets au plus (limite de bcrypt)', () => {
    expect(passwordIssue('123456789')).toBe('auth.passwordMin');
    expect(passwordIssue('trois mots simples')).toBeNull();
    expect(passwordIssue('a'.repeat(72))).toBeNull();
    expect(passwordIssue('a'.repeat(73))).toBe('auth.passwordTooLong');
    // 40 caractères, mais 80 octets.
    expect(passwordIssue('é'.repeat(40))).toBe('auth.passwordTooLong');
  });

  it('reconnaît les refus de l’API qui concernent le champ', () => {
    expect(isPasswordIssueCode('WEAK_PASSWORD')).toBe(true);
    expect(isPasswordIssueCode('INVALID_PASSWORD')).toBe(false);
    expect(isPasswordIssueCode(undefined)).toBe(false);
  });
});

describe('fin de session', () => {
  it('garde la raison et une adresse masquée, jamais l’adresse entière', () => {
    noteSessionEnd('ended', { email: 'marie@example.com' });
    expect(readSessionEnd()).toEqual({ reason: 'ended', email: 'm•••@example.com', guest: false });
    expect(sessionStorage.getItem('captivia.sessionEnd')).not.toContain('marie');
    clearSessionEnd();
    expect(readSessionEnd()).toBeNull();
  });

  it('distingue une session sans compte, et n’écrit rien sans utilisateur', () => {
    noteSessionEnd('ended', { email: null, isGuest: true });
    expect(readSessionEnd()).toMatchObject({ guest: true, email: null });
    clearSessionEnd();
    noteSessionEnd('ended', null);
    expect(readSessionEnd()).toBeNull();
  });

  it('ignore une note illisible', () => {
    sessionStorage.setItem('captivia.sessionEnd', '{"reason":"autre"}');
    expect(readSessionEnd()).toBeNull();
    expect(maskEmail('@x')).toBe('•••');
  });
});

describe('message après navigation', () => {
  it('n’est lu qu’une fois', () => {
    setFlash({ key: 'account.languageSaved' });
    expect(takeFlash()).toEqual({ key: 'account.languageSaved' });
    expect(takeFlash()).toBeNull();
  });

  it('attend sa page quand elle est précisée', () => {
    setFlash({ key: 'k', to: '/mes-animaux' });
    expect(takeFlash('/parametres')).toBeNull();
    expect(takeFlash('/mes-animaux')).toMatchObject({ key: 'k' });
  });
});

describe('adresse reprise à la connexion', () => {
  it('n’est lue qu’une fois', () => {
    rememberLoginEmail('a@b.fr');
    expect(takeLoginEmail()).toBe('a@b.fr');
    expect(takeLoginEmail()).toBe('');
  });
});

describe('sessions sans compte mises de côté', () => {
  const NOW = Date.parse('2026-06-01T10:00:00Z');

  it('expirent quand l’API efface l’invité', () => {
    parkGuest('r1', 'Rex', 90, NOW);
    expect(readParkedGuests(NOW)).toEqual([{ refreshToken: 'r1', animalName: 'Rex', expiresAt: '2026-08-30T10:00:00.000Z' }]);
    expect(readParkedGuests(NOW + 91 * 86_400_000)).toEqual([]);
  });

  it('gardent plusieurs carnets, un seul par jeton', () => {
    parkGuest('r1', null);
    parkGuest('r2', 'Milo');
    parkGuest('r1', 'Rex');
    expect(readParkedGuests().map((g) => [g.refreshToken, g.animalName])).toEqual([
      ['r2', 'Milo'],
      ['r1', 'Rex'],
    ]);
    forgetParkedGuest('r2');
    forgetParkedGuest('r1');
    expect(localStorage.getItem('parkedGuests')).toBeNull();
  });

  it('un stockage illisible ne casse rien', () => {
    localStorage.setItem('parkedGuests', '{');
    expect(readParkedGuests()).toEqual([]);
    localStorage.setItem('parkedGuests', '[{"refreshToken":3},null]');
    expect(readParkedGuests()).toEqual([]);
  });
});
