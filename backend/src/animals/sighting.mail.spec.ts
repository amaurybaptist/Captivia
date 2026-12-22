import { defuseLinks, renderSighting } from './sighting.mail';

const data = {
  animalName: 'Moka',
  message: 'Vue rue des Lilas\nvers 18 h',
  contact: '06 12 34 56 78',
  sheetUrl: 'https://app.example.test/fr/mes-animaux/a1',
};

describe('renderSighting', () => {
  it('cite le message, le contact laissé et la fiche de l’animal', () => {
    const mail = renderSighting('fr', data);
    expect(mail.subject).toBe("Quelqu'un a vu Moka");
    expect(mail.text).toContain('> Vue rue des Lilas\n> vers 18 h');
    expect(mail.text).toContain('Pour lui répondre : 06 12 34 56 78');
    expect(mail.text).toContain(data.sheetUrl);
    expect(mail.html).toContain('Vue rue des Lilas<br>vers 18 h');
  });

  it('met en garde contre les demandes d’argent, et le dit quand aucun contact n’est laissé', () => {
    const mail = renderSighting('fr', { ...data, contact: null });
    expect(mail.text).toContain("n'envoyez pas d'argent");
    expect(mail.text).toContain("n'a pas laissé de moyen de la joindre");
  });

  it('échappe tout ce qui vient de l’extérieur, sans en-tête injectable', () => {
    const mail = renderSighting('fr', {
      ...data,
      animalName: 'Moka\r\nBcc: x@example.test',
      message: '<img src=x onerror=alert(1)>',
      contact: '<a href="https://evil.test">ici</a>',
    });
    expect(mail.html).not.toMatch(/<img|href="https:\/\/evil/);
    expect(mail.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });

  it('coupe les liens : aucune messagerie ne les rend cliquables, et l’e-mail le dit', () => {
    const mail = renderSighting('fr', {
      ...data,
      message: 'Il est ici https://evil.test/a.b?c=1 ou www.evil.test',
      contact: 'evil.test/login',
    });
    for (const body of [mail.text, mail.html]) {
      expect(body).not.toMatch(/evil\.test|:\/\/evil/);
      expect(body).toContain('contient un lien');
    }
    expect(renderSighting('fr', data).text).not.toContain('contient un lien');
  });

  it.each([
    'a_b.evil.test/x',
    '_evil.test/login',
    'moi@evil.test/x',
    'www.evil.test/login@x.test',
    'evil.test/a?b=c@mail.test',
    'evil.test@x',
    'exemple.рф/x',
    'xn--e1afmkfd.xn--p1ai',
    'evil.test-/x',
    '1.2.3.4/x',
    'http:/evil.test',
    'https:\\\\evil.test\\x',
    'evil。test/x',
    '(https://evil.test)',
  ])('coupe et annonce aussi %s', (link) => {
    const { text, found } = defuseLinks(`vu ici ${link} hier`);
    expect(found).toBe(true);
    expect(text).not.toMatch(/[.。](?=[\p{L}\d])|:[/\\]/u);
  });

  it('garde intacts une adresse e-mail, un numéro, une heure et une phrase', () => {
    for (const text of [
      'jean.dupont@mail.example.test',
      '06.12.34.56.78',
      'vers 18.30, près du n° 4. Il boitait',
    ]) {
      expect(defuseLinks(text)).toEqual({ text, found: false });
    }
    expect(defuseLinks('vu hier.merci')).toEqual({
      text: 'vu hier. merci',
      found: false,
    });
  });

  it('écrit dans la langue du compte, en anglais pour une langue inconnue', () => {
    const subjects = ['en', 'es', 'de', 'it', 'pt-PT', 'nl', null].map(
      (locale) => renderSighting(locale, data).subject,
    );
    expect(subjects).toEqual([
      'Someone has seen Moka',
      'Alguien ha visto a Moka',
      'Jemand hat Moka gesehen',
      'Qualcuno ha visto Moka',
      'Alguém viu Moka',
      'Someone has seen Moka',
      'Someone has seen Moka',
    ]);
  });
});
