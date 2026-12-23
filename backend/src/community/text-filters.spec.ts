import {
  cleanAlt,
  cleanText,
  containsLink,
  hasVisibleText,
  isNewAccount,
} from './text-filters';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('containsLink', () => {
  it.each([
    'Voir https://exemple.org/page',
    'http://spam.test',
    'rendez-vous sur www.promo-reptiles.com',
    'achetez sur reptiles-pas-chers.shop maintenant',
    'Contact : mailto:a@b.c',
    'écrivez-moi sur gecko.fr/annonce',
    'HTTPS://EXEMPLE.COM',
    'ｗｗｗ.exemple.com',
    'Prix cassés sur promo.pet',
    'mon-cabinet.vet',
    'REPTILES.SHOP',
    'Promo.Com',
    'à voir : bit ly/abc12',
    'promo[.]com',
    'promo (point) shop',
    'promo\u200b.com',
    'Voyez Boutique.Site/promo',
  ])('détecte un lien dans %p', (t) => {
    expect(containsLink(t)).toBe(true);
  });

  it.each([
    'Mon gecko pèse 1.5 kg et mange 3 grillons.',
    'Température 28.5 °C, hygrométrie 60 %.',
    'Ex. : un terrarium 90x45x45, etc.',
    'Merci ! À bientôt.',
    'Version 2.0 du terrarium',
    // Phrases collées au point précédent.
    'Il va bien.Il mange.Me voilà',
    'Il mange bien.De rien',
    'Elle dort.Ca va mieux',
  ])('ne voit pas de lien dans %p', (t) => {
    expect(containsLink(t)).toBe(false);
  });
});

describe('isNewAccount', () => {
  const now = new Date('2026-10-03T12:00:00Z');
  it('vrai avant 7 jours, faux ensuite', () => {
    expect(isNewAccount(new Date(now.getTime() - 6 * DAY_MS), now)).toBe(true);
    expect(isNewAccount(new Date(now.getTime() - 7 * DAY_MS), now)).toBe(false);
  });
});

describe('hasVisibleText', () => {
  it.each([
    '',
    '   ',
    '\u200b\u200b',
    '\u2800',
    '\u3164',
    '\u00ad\n\t',
    '\u{e0041}',
  ])('refuse un texte qui n’affiche rien (%j)', (t) => {
    expect(hasVisibleText(t)).toBe(false);
  });

  it('accepte tout texte affiché, y compris une émoticône composée', () => {
    expect(hasVisibleText('ok')).toBe(true);
    expect(hasVisibleText('\u{1F468}\u200d\u{1F469}')).toBe(true);
    expect(hasVisibleText('…')).toBe(true);
  });
});

describe('cleanText', () => {
  it('retire les caractères de contrôle, unifie les fins de ligne et rogne', () => {
    expect(cleanText('  a\r\nb\u0000c\u0007\td  ')).toBe('a\nbc\td');
    expect(cleanText(undefined)).toBe('');
  });

  it('laisse le HTML tel quel (texte brut, échappé à l’affichage)', () => {
    expect(cleanText('<b>gras</b>')).toBe('<b>gras</b>');
  });
});

describe('cleanAlt', () => {
  it('nettoie, ramène à une ligne et renvoie null si vide', () => {
    expect(cleanAlt('  Un gecko\r\nléopard\t sur   une pierre\u0000 ')).toBe(
      'Un gecko léopard sur une pierre',
    );
    expect(cleanAlt('   \n ')).toBeNull();
    expect(cleanAlt(undefined)).toBeNull();
    expect(cleanAlt('\u200b\u2800')).toBeNull();
  });

  it('tronque à 300 caractères', () => {
    expect(cleanAlt('a'.repeat(450))).toHaveLength(300);
  });
});
