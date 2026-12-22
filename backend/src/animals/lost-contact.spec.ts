import { parsePublicContact } from './lost-contact';

describe('parsePublicContact', () => {
  it.each([
    ['06 12 34 56 78', 'phone', '06 12 34 56 78'],
    ['+33 (0)6 12 34 56 78', 'phone', '+33 (0)6 12 34 56 78'],
    ['  0612\u00a034 56  78 ', 'phone', '0612 34 56 78'],
    ['(+33) 6 12 34 56 78', 'phone', '(+33) 6 12 34 56 78'],
    ['06\u201112\u201134\u201156\u201178', 'phone', '06-12-34-56-78'],
    ['moka@example.test', 'email', 'moka@example.test'],
  ])('%p : contact %s', (raw, kind, value) => {
    expect(parsePublicContact(raw)).toEqual({ kind, value });
  });

  it.each([
    null,
    '',
    '   ',
    '12345',
    'appelez-moi',
    'moka@',
    '06 12 34 56 78;ext=9',
    'javascript:alert(1)',
    '<b>0612345678</b>',
    '0612345678901234567',
  ])('%p : refusé', (raw) => {
    expect(parsePublicContact(raw)).toBeNull();
  });
});
