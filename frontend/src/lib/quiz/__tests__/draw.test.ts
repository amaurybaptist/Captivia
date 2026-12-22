import { dayNumber, drawOrder, loopIndex, seededRandom } from '../draw';

describe('tirages déterministes', () => {
  it('donne la même suite pour une même graine, et une autre pour une autre graine', () => {
    const take = (seed: string) => Array.from({ length: 5 }, seededRandom(seed));
    expect(take('a')).toEqual(take('a'));
    expect(take('a')).not.toEqual(take('b'));
    expect(take('a').every((value) => value >= 0 && value < 1)).toBe(true);
    // Valeur figée : un changement d'algorithme donnerait des énigmes différentes selon la version installée.
    expect(Math.floor(seededRandom('captivia')() * 1e9)).toBe(648883324);
  });

  it('compte les jours du calendrier, changements d’heure et années bissextiles compris', () => {
    expect(dayNumber('1970-01-02')).toBe(1);
    expect(dayNumber('2027-03-29')! - dayNumber('2027-03-28')!).toBe(1);
    expect(dayNumber('2028-03-01')! - dayNumber('2028-02-28')!).toBe(2);
    for (const bad of ['', '2027-02-29', '2027-13-01', '27-01-01', '2027-1-1', '2027-01-01T00:00'])
      expect(dayNumber(bad)).toBeNull();
  });

  it('boucle aussi avant zéro', () => {
    expect([-4, -1, 0, 2, 3].map((index) => loopIndex(index, 3))).toEqual([2, 2, 0, 2, 0]);
  });

  it('garde chaque élément une fois et évite deux voisins de même nature', () => {
    const items = 'aaaaabbbccd'.split('').map((kind, index) => ({ kind, index }));
    for (let seed = 0; seed < 50; seed++) {
      const order = drawOrder(items, seededRandom(String(seed)), ({ kind }) => kind);
      expect(new Set(order).size).toBe(items.length);
      order.slice(1).forEach(({ kind }, index) => expect(kind).not.toBe(order[index].kind));
    }
    expect(drawOrder([], Math.random)).toEqual([]);
    expect(
      drawOrder(
        ['a', 'a', 'a', 'b'],
        () => 0,
        (kind) => kind,
      ),
    ).toHaveLength(4);
  });
});
