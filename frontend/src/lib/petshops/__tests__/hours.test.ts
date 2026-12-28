import { publishedHours } from '../hours';

const words = { closed: 'fermé', allDay: '24 h/24, 7 j/7', publicHolidays: 'jours fériés', schoolHolidays: 'vacances scolaires' };

it('rend les horaires OSM lisibles sans calculer un statut d’ouverture', () => {
  expect(publishedHours('Mo-Sa 09:00-18:00; Su off', 'fr', words)).toBe('lun.-sam. 09:00-18:00; dim. fermé');
  expect(publishedHours('PH off; SH off; "Mo on request"', 'fr', words)).toBe('jours fériés fermé; vacances scolaires fermé; "Mo on request"');
  expect(publishedHours('24/7', 'fr', words)).toBe(words.allDay);
});
