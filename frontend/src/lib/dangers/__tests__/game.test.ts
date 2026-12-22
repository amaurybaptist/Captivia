import { DANGER_ITEMS, isDisputed } from '../data';
import sources from '../../../../../docs/DANGERS-SOURCES.json';
import type { DangerGroup } from '../groups';
import { DECK_SIZE, PLAYABLE_GROUPS, drawDeck, gameCards, gameLevels, isGood, judge, markSeenCards, readDeck, readSeenCards, saveDeck, type DeckRound } from '../game';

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

  // Ces règles relisent les sources brutes, sans passer par la liste des cas écartés.
  it('ne donne jamais pour vraie une réponse que ses propres sources contredisent', () => {
    interface Raw { id: string; species: { evidence: { quote: string }; disputed?: { evidence?: { quote: string } | null } }[] }
    const quotes = new Map<string, string>();
    for (const { id, species } of [...sources.foods, ...sources.plants] as Raw[]) {
      const text = species.flatMap(({ evidence, disputed }) => [evidence.quote, disputed?.evidence?.quote ?? '']).join('\n');
      quotes.set(id.replaceAll('_', '-'), text);
    }
    const names: Partial<Record<DangerGroup, string>> = { dog: 'Dogs', cat: 'Cats', horse: 'Horses' };
    for (const group of PLAYABLE_GROUPS) {
      for (const { item, level } of gameCards(group)) {
        const text = quotes.get(item.id) ?? '';
        if (level !== 'safe_small' && names[group]) expect(`${group}/${item.id}: ${text}`).not.toContain(`Non-Toxic to ${names[group]}`);
      }
    }
    expect(gameCards('rabbit').map(({ item }) => item.id)).not.toContain('grape-raisin');
  });

  it('ne propose de « limiter » que ce qui se mange, et jamais ce dont les signes sont graves', () => {
    const grave = ['seizures', 'sudden_death', 'kidney_failure', 'liver_failure', 'breathing_difficulty', 'abnormal_heart_rhythm'];
    for (const group of PLAYABLE_GROUPS) {
      for (const { item } of gameCards(group).filter(({ level }) => level === 'caution')) {
        const where = `${group}/${item.id}`;
        expect([where, item.kinds.some((kind) => kind === 'food' || kind === 'plant')]).toEqual([where, true]);
        const signs = item.signs.filter(({ groups }) => !groups.length || groups.includes(group)).flatMap((entry) => entry.signs);
        expect([where, signs.filter((sign) => grave.includes(sign))]).toEqual([where, []]);
      }
    }
  });

  it('ne joue pas une carte dont le nom donne la réponse', () => {
    const animals = /chien|chat|\bdogs?\b|\bcats?\b|perro|gato|Hund|Katze|\bcani\b|gatti|cães/i;
    for (const group of PLAYABLE_GROUPS)
      for (const { item, level } of gameCards(group))
        if (level === 'safe_small') for (const name of Object.values(item.names)) expect(name).not.toMatch(animals);
  });

  it('n’offre le jeu qu’aux animaux dont les sources permettent plusieurs réponses', () => {
    expect(PLAYABLE_GROUPS).toEqual(['dog', 'cat', 'rabbit', 'horse', 'bird']);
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
    // Beaucoup de sources disent seulement « toxique » : répondre « dangereux » n'y est pas une erreur.
    expect(judge('caution', 'dangerous')).toBe('careful');
    expect(isGood('careful')).toBe(true);
    expect(judge('caution', 'safe_small')).toBe('under');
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
