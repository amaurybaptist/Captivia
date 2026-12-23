import { parseSnooze } from '../notification-preferences';

/** Un délai de report invalide n'est jamais envoyé (400 de l'API évité). */
describe('parseSnooze', () => {
  it('accepte un nombre entier de 5 à 120', () => {
    expect(parseSnooze(' 30 ')).toBe(30);
    expect(parseSnooze('5')).toBe(5);
    expect(parseSnooze('120')).toBe(120);
  });

  it('refuse un champ vide, un texte, un décimal ou une valeur hors bornes', () => {
    for (const raw of ['', '4', '121', 'abc', '7.5', '-10']) expect(parseSnooze(raw)).toBeNull();
  });
});
