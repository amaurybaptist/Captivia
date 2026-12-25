import { mentionedKeys } from './mentions';

describe('mentions', () => {
  it.each([
    ['Merci @Lea !', ['lea']],
    ['@gecko.lea et @kaa_et_moi.', ['gecko.lea', 'kaa_et_moi']],
    ['(@lea) @LEA', ['lea']],
    ['Une seule @lea_', ['lea']],
    ['écrivez à lea@exemple.com', []],
    ['exemple.com/@lea', []],
    ['@@lea', []],
    ['é@lea', []],
    ['@ab', []],
    [`@${'a'.repeat(31)}`, []],
    ['rien', []],
  ])('%s', (text, expected) => {
    expect(mentionedKeys(text)).toEqual(expected);
  });
});
