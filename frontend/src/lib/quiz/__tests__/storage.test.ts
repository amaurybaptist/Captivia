import { reduceRound, startRound } from '../session';
import { dropLegacyRecords, markSeen, readBest, readRound, readSeen, readSettings, saveBest, saveRound, saveSettings } from '../storage';
import type { QuizSettings } from '../types';

const settings: QuizSettings = { game: 'questions', theme: 'birds', difficulty: 'easy', pace: 'free' };
const DAY = 24 * 60 * 60 * 1000;

const keys = () => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));

beforeEach(() => localStorage.clear());
afterEach(() => jest.restoreAllMocks());

describe('partie enregistrée', () => {
  it('se retrouve telle quelle, pour ce compte seulement', () => {
    const round = reduceRound(startRound(['a', 'b'], settings), { type: 'answer', selected: 2, remainingMs: null });
    saveRound('compte-1', round);
    expect(readRound('compte-1')).toEqual(round);
    expect(readRound('compte-2')).toBeNull();
  });

  it('chronométrée, revient en pause avec son temps restant', () => {
    const running = reduceRound(startRound(['a'], { ...settings, pace: 30 }), { type: 'resume' });
    saveRound('moi', { ...running, remainingMs: 17_000 });
    expect(readRound('moi')).toMatchObject({ phase: 'paused', remainingMs: 17_000 });
  });

  it('garde son résultat une fois terminée, et disparaît après une semaine', () => {
    const round = startRound(['a'], settings);
    saveRound('moi', round, 0);
    expect(readRound('moi', 6 * DAY)).not.toBeNull();
    expect(readRound('moi', 8 * DAY)).toBeNull();
    saveRound('moi', round);
    saveRound('moi', { ...round, answers: [0], phase: 'finished' });
    expect(readRound('moi')).toMatchObject({ phase: 'finished', answers: [0] });
    saveRound('moi', { ...round, phase: 'finished' }); // ni répondue, ni arrêtée par le chronomètre
    expect(readRound('moi')).toBeNull();
    const timed = startRound(['a', 'b'], { ...settings, pace: 30 });
    saveRound('moi', { ...timed, phase: 'finished', remainingMs: 0, timedOut: true });
    expect(readRound('moi')).toMatchObject({ phase: 'finished', timedOut: true });
  });

  it.each([
    ['tronqué', '{"savedAt":'],
    ['réglage inconnu', JSON.stringify({ savedAt: Date.now(), round: { ...startRound(['a'], settings), settings: { ...settings, theme: 'dragons' } } })],
    ['ordre des réponses invalide', JSON.stringify({ savedAt: Date.now(), round: { ...startRound(['a'], settings), items: [{ id: 'a', order: [0, 0, 1, 2] }] } })],
    ['plus de réponses que de questions', JSON.stringify({ savedAt: Date.now(), round: { ...startRound(['a'], settings), answers: [0, 1] } })],
  ])('est ignorée si l’enregistrement est abîmé (%s)', (_, raw) => {
    saveRound('moi', startRound(['a'], settings));
    const [key] = keys();
    localStorage.setItem(key!, raw);
    expect(readRound('moi')).toBeNull();
  });

  it('ne ressort pas une ancienne étape quand la nouvelle n’a pas pu être écrite', () => {
    saveRound('plein', startRound(['ancienne'], settings));
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    saveRound('plein', startRound(['nouvelle'], settings));
    expect(readRound('plein')?.items[0].id).toBe('nouvelle');
    expect(keys()).toEqual([]); // rechargée, la page ne reprendra pas l'étape périmée
  });

  it('stockage plein : garde sur l’appareil les records et les questions vues déjà écrits', () => {
    saveBest('plein-records', settings, 9);
    markSeen('plein-records', ['a'], ['a', 'b', 'c']);
    const stored = keys().map((name) => localStorage.getItem(name!));
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    expect(saveBest('plein-records', { ...settings, difficulty: 'hard' }, 3).best).toBe(3);
    markSeen('plein-records', ['b'], ['a', 'b', 'c']);
    expect(keys().map((name) => localStorage.getItem(name!))).toEqual(stored);
  });

  it('continue en mémoire quand le stockage est refusé', () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError');
    });
    saveRound('sans-stockage', startRound(['a'], settings));
    expect(readRound('sans-stockage')).not.toBeNull();
    setItem.mockRestore();
    saveRound('sans-stockage', null);
    expect(readRound('sans-stockage')).toBeNull();
  });
});

describe('records', () => {
  it('garde le meilleur score par réglage et par compte', () => {
    expect(saveBest('moi', settings, 4)).toEqual({ best: 4, previous: null });
    expect(saveBest('moi', settings, 7)).toEqual({ best: 7, previous: 4 });
    expect(saveBest('moi', settings, 5)).toEqual({ best: 7, previous: 7 });
    expect(readBest('moi', { ...settings, difficulty: 'hard' })).toBeNull();
    expect(readBest('autre', settings)).toBeNull();
  });

  it('ne sépare pas par thème les parties photo, qui les mélangent tous', () => {
    saveBest('moi', { ...settings, game: 'photos', theme: 'birds' }, 6);
    expect(readBest('moi', { ...settings, game: 'photos', theme: 'fish' })).toBe(6);
  });

  it('retire les records des parties de vingt questions, sans toucher au reste', () => {
    localStorage.setItem('captivia.quiz.v2:birds:medium:discovery:20', '14');
    localStorage.setItem('captivia.photoquiz.v1:medium', '21');
    localStorage.setItem('captivia.guestBannerDismissedAt', '1');
    dropLegacyRecords();
    expect(keys()).toEqual(['captivia.guestBannerDismissedAt']);
  });
});

it('oublie les questions vues quand tout le niveau l’a été', () => {
  markSeen('moi', ['a', 'z'], ['a', 'b']);
  expect(readSeen('moi')).toEqual(new Set(['a', 'z']));
  markSeen('moi', ['b'], ['a', 'b']);
  expect(readSeen('moi')).toEqual(new Set(['z']));
});

it('retrouve les derniers réglages', () => {
  expect(readSettings('moi')).toBeNull();
  saveSettings('moi', { ...settings, pace: 60 });
  expect(readSettings('moi')).toEqual({ ...settings, pace: 60 });
});
