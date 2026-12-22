import { renderLostCheck } from './lost-check.mail';

const data = {
  animalName: 'Moka\r\nBcc: x@example.test <b>',
  offlineAt: new Date('2027-03-15T10:00:00.000Z'),
  sheetUrl: 'https://app.example.test/fr/mes-animaux/a1#avis',
};

describe('renderLostCheck', () => {
  it.each([
    ['fr', 'Toujours sans nouvelles de Moka', '15 mars 2027'],
    ['en', 'Still no news of Moka', 'March 15, 2027'],
    ['es', '¿Sigues sin noticias de Moka', '15 de marzo de 2027'],
    ['de', 'Noch keine Spur von Moka', '15. März 2027'],
    ['it', 'Ancora nessuna notizia di Moka', '15 marzo 2027'],
    ['pt', 'Ainda sem notícias de Moka', '15 de março de 2027'],
  ])('%s : sujet, date de fin et fiche', (locale, subject, date) => {
    const mail = renderLostCheck(locale, data);
    expect(mail.subject.startsWith(subject)).toBe(true);
    expect(mail.subject).not.toMatch(/[\r\n]/);
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain(date);
      expect(body).toContain(data.sheetUrl);
    }
    expect(mail.html).not.toContain('<b>');
  });

  it('anglais pour une langue inconnue', () => {
    expect(renderLostCheck('nl', data).subject).toContain('Still no news');
  });
});
