import { coverKey, coverSource, DEFAULT_COVER, FULL_PHOTO, getPhotoCoverRaw, photoTravel, readPhotoCover, savePhotoCover } from '../photo-cover';
import { forgetPersonalEntries } from '../device-data';

beforeEach(() => localStorage.clear());

it('mémorise le cadrage par animal et image, sans conserver la référence de la photo', () => {
  const key = coverKey('animal/1');
  const source = coverSource('data:image/png;base64,photoA');
  const cover = { ...DEFAULT_COVER, x: 31, y: 7, zoom: 1.5 };
  expect(savePhotoCover(key, source, cover)).toBe(true);
  expect(readPhotoCover(getPhotoCoverRaw(key), source)).toEqual(cover);
  expect(getPhotoCoverRaw(key)).not.toContain('base64');
  expect(readPhotoCover(getPhotoCoverRaw(key), coverSource('photoB'))).toEqual(DEFAULT_COVER);
  expect(readPhotoCover(getPhotoCoverRaw(coverKey('animal-2')), source)).toEqual(DEFAULT_COVER);
  expect(savePhotoCover(key, source, FULL_PHOTO)).toBe(true);
  expect(readPhotoCover(getPhotoCoverRaw(key), source)).toEqual(FULL_PHOTO);
  forgetPersonalEntries();
  expect(getPhotoCoverRaw(key)).toBeNull();
});

it('borne les valeurs abîmées, refuse une source ancienne ou des données invalides', () => {
  expect(readPhotoCover('{"fit":"cover","x":-4,"y":122,"zoom":5,"source":"s"}', 's')).toEqual({ fit: 'cover', x: 0, y: 100, zoom: 2 });
  for (const raw of ['bad', '{"fit":"cover","x":"x","y":0,"zoom":1,"source":"s"}', '{"fit":"unknown","x":1,"y":0,"zoom":1,"source":"s"}']) {
    expect(readPhotoCover(raw, 's')).toEqual(DEFAULT_COVER);
  }
  expect(photoTravel(300, 300, 150, 300, 1)).toEqual({ x: 0, y: 300 });
  expect(photoTravel(300, 300, 150, 300, 2)).toEqual({ x: 300, y: 900 });
  expect(photoTravel(300, 300, 0, 0, 1)).toEqual({ x: 0, y: 0 });
});
