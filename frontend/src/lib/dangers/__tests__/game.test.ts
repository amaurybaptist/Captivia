import { DANGER_ITEMS, isDisputed } from '../data';
import { DECK_SIZE, PLAYABLE_GROUPS, drawDeck, gameCards, gameLevels, judge, markSeenCards, readDeck, readSeenCards, saveDeck, type DeckRound } from '../game';

beforeEach(() => localStorage.clear());

describe('cartes de « Dangereux ou pas ? »', () => {
  it('ne joue que des cas établis, sans désaccord ni réserve de relecture', () => {
    for (const group of PLAYABLE_GROUPS) {
      for (const { item, level } of gameCards(group)) {
        expect(isDisputed(item, group)).toBe(false);
        expect(item.levels[group]?.[0]).toBe(level);
        expect(level).not.toBe('safe');
      }
    }
    const ids = (group: Parameters<typeof gameCards>[0]) => gameCards(group).map(({ item }) => item.id);
    expect(ids('cat')).not.toContain('xylitol');
    expect(ids('cat')).not.toContain('mistletoe');
    expect(ids('rabbit')).not.toContain('weeping-fig');
    expect(ids('horse')).not.toContain('raw-green-potato');
    expect(ids('dog')).not.toContain('rhubarb');
    expect(DANGER_ITEMS.some((item) => item.rabbitRule && ids('rabbit').includes(item.id))).toBe(false);
  });

  it('n’offre le jeu qu’aux animaux dont les sources permettent plusieurs réponses', () => {
    expect(PLAYABLE_GROUPS).toEqual(expect.arrayContaining(['dog', 'cat', 'rabbit', 'bird']));
    for (const group of ['rodent', 'fish', 'invertebrate', 'amphibian'] as const) expect(PLAYABLE_GROUPS).not.toContain(group);
    expect(gameLevels(gameCards('bird'))).toEqual(['dangerous', 'caution']);
  });

  it('tire dix cartes différentes, chaque réponse possible présente, la même graine donnant la même partie', () => {
    for (const group of PLAYABLE_GROUPS) {
      const deck = drawDeck(group, 'a');
      expect(new Set(deck).size).toBe(DECK_SIZE);
      const levels = new Map(gameCards(group).map((card) => [card.item.id, card.level]));
      expect(new Set(deck.map((id) => levels.get(id))).size).toBe(gameLevels(gameCards(group)).length);
      expect(drawDeck(group, 'a')).toEqual(deck);
    }
  });

  it('fait passer les cartes pas encore vues d’abord', () => {
    const first = drawDeck('dog', 'a');
    markSeenCards('appareil', first);
    const second = drawDeck('dog', 'b', readSeenCards('appareil'));
    expect(second.filter((id) => first.includes(id))).toEqual([]);
  });

  it('distingue la prudence de trop de la réponse trop confiante', () => {
    expect(judge('caution', 'caution')).toBe('right');
    expect(judge('safe_small', 'dangerous')).toBe('over');
    expect(judge('dangerous', 'caution')).toBe('under');
  });

  it('reprend une partie enregistrée et refuse celle qui contient une carte écartée depuis', () => {
    const round: DeckRound = { group: 'cat', animal: 'Mimi', ids: drawDeck('cat', 'a'), answers: ['dangerous'], feedback: true };
    saveDeck('7', round);
    expect(readDeck('7')).toEqual(round);
    saveDeck('7', { ...round, ids: ['xylitol'] });
    expect(readDeck('7')).toBeNull();
  });
});
