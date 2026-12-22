import { readChecks, storedChecks, subscribeChecks, writeChecks } from '../guide-checks';

beforeEach(() => localStorage.clear());

it('garde les coches et distingue « rien de gardé » de « tout décoché »', () => {
  expect(storedChecks('dogs')).toBeNull();
  writeChecks('dogs', ['e0', 'e2']);
  expect(readChecks('dogs')).toEqual(['e0', 'e2']);
  expect(JSON.parse(localStorage.getItem('captivia.guide-checks.dogs')!)).toEqual(['e0', 'e2']);
  writeChecks('dogs', []);
  expect(storedChecks('dogs')).toEqual([]);
});

it('rend la même référence tant que rien ne change, comme l’attend useSyncExternalStore', () => {
  localStorage.setItem('captivia.guide-checks.cats', '["e1"]');
  expect(readChecks('cats')).toBe(readChecks('cats'));
  expect(readChecks('inconnu')).toBe(readChecks('inconnu'));
});

it('prévient les autres listes ouvertes et relit une valeur changée ailleurs', () => {
  const callback = jest.fn();
  const stop = subscribeChecks(callback);
  writeChecks('birds', ['e1']);
  expect(callback).toHaveBeenCalledTimes(1);
  localStorage.setItem('captivia.guide-checks.birds', '["e3"]');
  expect(readChecks('birds')).toEqual(['e3']);
  stop();
});

it('ignore une valeur abîmée et tient la visite quand le stockage est bloqué', () => {
  localStorage.setItem('captivia.guide-checks.marine', '{"a":');
  expect(readChecks('marine')).toEqual([]);
  localStorage.setItem('captivia.guide-checks.marine', '["e1", 4, "<b>", "e1"]');
  expect(readChecks('marine')).toEqual(['e1']);
  const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('QuotaExceededError');
  });
  const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('SecurityError');
  });
  writeChecks('insects', ['e4']);
  expect(readChecks('insects')).toEqual(['e4']);
  set.mockRestore();
  get.mockRestore();
});
