import { BadRequestException } from '@nestjs/common';
import { assertNewPassword, passwordIssue } from './password-policy';

describe('nouveau mot de passe', () => {
  it.each([
    'password123',
    'Password123!',
    'MotDePasse2026',
    'motdepasse',
    'azertyuiop',
    'Contraseña1',
    'passwort2024',
    '1234567890',
    '0987654321',
    'abcdefghij',
    'aaaaaaaaaa',
    'ababababab',
    '          ',
    'captivia2026',
  ])('refuse « %s », trop courant', (password) => {
    expect(passwordIssue(password)).toBe('WEAK_PASSWORD');
  });

  it('refuse l’adresse e-mail et son début, sans tenir compte de la casse', () => {
    expect(
      passwordIssue('Marie.Durand@example.com', 'marie.durand@example.com'),
    ).toBe('WEAK_PASSWORD');
    expect(passwordIssue('Marie.Durand', 'marie.durand@example.com')).toBe(
      'WEAK_PASSWORD',
    );
  });

  it.each([
    'gecko-lent-42',
    'trois tortues au soleil',
    'Xk9$vLq2pT',
    'пятьдесят черепах',
  ])('accepte « %s »', (password) => {
    expect(passwordIssue(password, 'marie@example.com')).toBeNull();
  });

  it('borne à 72 octets UTF-8, ce que bcrypt lit réellement', () => {
    const phrase =
      'gecko-lent-et-tortue-rapide-dans-un-jardin-de-pierres-et-de-mousse-verte';
    expect(phrase).toHaveLength(72);
    expect(passwordIssue(phrase)).toBeNull();
    expect(passwordIssue(`${phrase}x`)).toBe('PASSWORD_TOO_LONG');
    // 40 lettres accentuées = 80 octets.
    expect(passwordIssue('éàùçôêîïüœ'.repeat(4))).toBe('PASSWORD_TOO_LONG');
  });

  it('lève une 400 avec un code stable', () => {
    try {
      assertNewPassword('password123');
      throw new Error('aurait dû être refusé');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: 'WEAK_PASSWORD',
      });
    }
  });
});
