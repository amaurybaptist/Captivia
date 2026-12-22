import { createTranslator } from 'use-intl/core';
import { frenchSpacing, spaceFrenchMessages } from '../../../i18n/french-spacing';
import fr from '../../../messages/fr.json';

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('espaces insécables du français', () => {
  it('ponctuation double, guillemets, pourcentage et euro restent avec leur mot', () => {
    expect(frenchSpacing('Un nom : « Pogona » ; 15 % ou 0 € ?')).toBe(
      'Un nom\u00a0: «\u00a0Pogona\u00a0»\u00a0; 15\u00a0% ou 0\u00a0€\u00a0?',
    );
  });

  it('ne touche ni aux heures, ni aux adresses, ni aux formats ICU', () => {
    for (const text of ['À 18:05', 'https://captivia.example/?a=1', '{date, date, ::yMMMd}', '{n, plural, one {# soin} other {# soins}}']) {
      expect(frenchSpacing(text)).toBe(text);
    }
  });

  it('tous les messages français gardent leur texte et restent lisibles par next-intl', () => {
    const spaced = spaceFrenchMessages(fr as never);
    expect(plain(JSON.stringify(spaced))).toBe(plain(JSON.stringify(fr)));
    expect(JSON.stringify(spaced)).not.toMatch(/ [;?!»]|« /);
    const onError = jest.fn();
    const t = createTranslator({ locale: 'fr', messages: spaced as never, onError }) as unknown as (key: string, values: object) => string;
    expect(t('guest.claimed', { name: 'Rex' })).toBe('Rex\u00a0: carnet rattaché à votre compte.');
    expect(onError).not.toHaveBeenCalled();
  });

  it('un seul passage par jeu de messages', () => {
    expect(spaceFrenchMessages(fr as never)).toBe(spaceFrenchMessages(fr as never));
  });
});
