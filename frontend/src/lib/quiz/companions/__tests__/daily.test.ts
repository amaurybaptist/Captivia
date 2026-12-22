import { loadCompanionQuestions } from '../bank';
import { dailyQuestion, dailyQuestionForAnimals, questionsForAnimal } from '../daily';
import { companionPath, studioSpeciesId } from '../links';
import { isSameSpecies, scopesOf } from '../species';
import type { CompanionQuestion } from '../types';

let bank: CompanionQuestion[];
beforeAll(async () => {
  bank = await loadCompanionQuestions('fr');
});

const days = (from: string, count: number) =>
  Array.from({ length: count }, (_, index) => {
    const [year, month, day] = from.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day + index)).toISOString().slice(0, 10);
  });

const dog = { id: 'rex', scientificName: 'Canis lupus familiaris', category: 'mammifère' };

describe('question du jour d’un animal', () => {
  it('reste la même toute la journée et change d’un animal à l’autre', () => {
    expect(dailyQuestion(bank, dog, '2027-01-15')).toBe(
      dailyQuestion(bank, { ...dog }, '2027-01-15'),
    );
    expect(dailyQuestion([...bank].reverse(), dog, '2027-01-15')?.id).toBe(
      dailyQuestion(bank, dog, '2027-01-15')?.id,
    );
    const month = days('2027-01-01', 30);
    const series = (id: string) =>
      month.map((date) => dailyQuestion(bank, { ...dog, id }, date)!.id);
    expect(series('rex')).not.toEqual(series('milo'));
  });

  it('ne répète rien avant d’avoir tout posé, quel que soit le jour de départ', () => {
    for (const scientificName of [
      'Canis familiaris',
      'Felis catus',
      'Oryctolagus cuniculus',
      'Betta splendens',
      'Python regius',
    ]) {
      const animal = { id: 'a1', scientificName };
      const total = questionsForAnimal(bank, animal).length;
      expect(total).toBeGreaterThan(4);
      for (const start of ['2026-12-22', '2027-03-20']) {
        const asked = days(start, total).map((date) => dailyQuestion(bank, animal, date)!.id);
        expect(new Set(asked).size).toBe(total);
      }
    }
  });

  it('pose les questions de l’espèce, puis celles qui valent pour tout son groupe, jamais d’autres', () => {
    for (const question of questionsForAnimal(bank, dog))
      expect(question.species.includes('Canis familiaris') || question.scope === 'mammal').toBe(
        true,
      );
    // Une espèce sans question à elle reçoit celles de son groupe.
    const treeFrog = { scientificName: 'Agalychnis callidryas', class: 'Amphibia' };
    const forFrog = questionsForAnimal(bank, treeFrog);
    expect(forFrog.length).toBeGreaterThan(0);
    expect(forFrog.every(({ scope }) => scope === 'frog' || scope === 'amphibian')).toBe(true);
    expect(
      questionsForAnimal(bank, { scientificName: 'Boa constrictor' }).every(
        ({ scope }) => scope === 'snake' || scope === 'reptile',
      ),
    ).toBe(true);
  });

  it('se tait plutôt que de poser une question hors sujet', () => {
    const horse = { id: 'h', scientificName: 'Equus caballus', category: 'mammifère' };
    expect(questionsForAnimal(bank, horse).every(({ scope }) => scope === 'mammal')).toBe(true);
    expect(
      dailyQuestion(
        bank,
        { id: 'x', scientificName: 'Brachypelma smithi', category: 'arachnide' },
        '2027-01-01',
      ),
    ).toBeNull();
    expect(dailyQuestion(bank, { id: 'x' }, '2027-01-01')).toBeNull();
    expect(dailyQuestion(bank, dog, 'demain')).toBeNull();
    expect(dailyQuestion([], dog, '2027-01-01')).toBeNull();
  });

  it('donne la parole à chaque animal à tour de rôle, sans reposer la même question à deux chiens', () => {
    const animals = [
      dog,
      { id: 'milo', scientificName: 'Canis familiaris' },
      { id: 'zoe', scientificName: 'Felis catus' },
      { id: 'm', scientificName: 'Theraphosa blondi' },
    ];
    const total = questionsForAnimal(bank, dog).length;
    const played = days('2027-02-01', Math.floor(total / 2) * 3).map(
      (date) => dailyQuestionForAnimals(bank, animals, date)!,
    );
    expect(new Set(played.slice(0, 3).map(({ animal }) => animal.id))).toEqual(
      new Set(['rex', 'milo', 'zoe']),
    );
    const dogs = played
      .filter(({ animal }) => animal.id !== 'zoe')
      .map(({ question }) => question.id);
    expect(new Set(dogs).size).toBe(dogs.length);
    expect(dailyQuestionForAnimals(bank, [animals[3]], '2027-02-01')).toBeNull();
    expect(dailyQuestionForAnimals(bank, [], '2027-02-01')).toBeNull();
  });
});

describe('espèces et liens', () => {
  it('reconnaît races, sous-espèces et synonymes sans confondre des noms voisins', () => {
    expect(isSameSpecies('Canis lupus familiaris', 'Canis familiaris')).toBe(true);
    expect(isSameSpecies(' testudo hermanni boettgeri', 'Testudo hermanni')).toBe(true);
    expect(isSameSpecies('Litoria caerulea', 'Ranoidea caerulea')).toBe(true);
    expect(isSameSpecies('Canis lupus', 'Canis familiaris')).toBe(false);
    expect(isSameSpecies('Phodopus sungorus', 'Mesocricetus auratus')).toBe(false);
    expect(isSameSpecies(undefined, 'Felis catus')).toBe(false);
  });

  it('situe un animal dans ses groupes, du plus précis au plus large', () => {
    expect(scopesOf({ scientificName: 'Chinchilla lanigera' })).toEqual(['rodent', 'mammal']);
    expect(scopesOf({ scientificName: 'Testudo hermanni' })).toEqual(['tortoise', 'reptile']);
    expect(scopesOf({ scientificName: 'Bos taurus', category: 'mammifère' })).toEqual(['mammal']);
    expect(scopesOf({ scientificName: 'Amphiprion ocellaris', class: 'Actinopterygii' })).toEqual([
      'fish',
    ]);
    expect(scopesOf({})).toEqual([]);
  });

  it('ouvre la page utile : atelier, dangers quand la page existe, fiche sinon', () => {
    const gecko = { species: ['Eublepharis macularius'] };
    expect(studioSpeciesId('Eublepharis macularius')).toBe('leopard');
    expect(companionPath({ ...gecko, page: 'habitat' })).toBe('/habitat?espece=leopard');
    expect(companionPath({ species: ['Canis familiaris'], page: 'habitat' })).toBe(
      '/species/5287871',
    );
    expect(companionPath({ species: ['Canis familiaris'], page: 'dangers' })).toBe(
      '/species/5287871',
    );
    expect(
      companionPath(
        { species: ['Canis familiaris'], page: 'dangers' },
        { dangersPath: '/dangers' },
      ),
    ).toBe('/dangers');
    expect(
      companionPath(
        { species: ['Canis familiaris'], page: 'species' },
        { animal: { speciesId: 2000000001 } },
      ),
    ).toBe('/species/2000000001');
    expect(companionPath({ species: ['Inconnu inconnu'], page: 'species' })).toBeNull();
  });
});
