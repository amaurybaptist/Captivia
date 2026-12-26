// i18n/routing importe next-intl (ESM) : mêmes valeurs que la configuration réelle.
jest.mock('../../../i18n/routing', () => ({
  routing: { locales: ['fr', 'en', 'es', 'de', 'it', 'pt'], defaultLocale: 'fr' },
}));

import { APP_HOME_PATH, appRoute, defaultAllowedHosts, internalPath, mapWebUrlToAppRoute } from '../deep-links';

const SITE = 'https://captivia.net';
const map = (path: string, locale?: string) => mapWebUrlToAppRoute(`${SITE}${path}`, { locale });

it('le mock des locales suit i18n/routing.ts', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src: string = require('fs').readFileSync(require('path').join(__dirname, '../../../i18n/routing.ts'), 'utf8');
  expect(src).toMatch(/locales:\s*\['fr', 'en', 'es', 'de', 'it', 'pt'\]/);
  expect(src).toMatch(/defaultLocale:\s*'fr'/);
});

describe('appRoute', () => {
  it('préfixe la locale et ajoute la barre finale des fichiers exportés', () => {
    expect(appRoute('fr', '/agenda')).toBe('/fr/agenda/');
    expect(appRoute('en', '/mes-animaux/detail?id=1')).toBe('/en/mes-animaux/detail/?id=1');
    expect(appRoute('de', '/')).toBe('/de/');
    expect(appRoute('it', 'species?id=7')).toBe('/it/species/?id=7');
  });

  it('retombe sur la locale par défaut pour une locale inconnue', () => {
    expect(appRoute('xx', '/agenda')).toBe('/fr/agenda/');
  });

  it("ignore une query vide et les barres en trop", () => {
    expect(appRoute('fr', '/agenda?')).toBe('/fr/agenda/');
    expect(appRoute('fr', '//agenda//')).toBe('/fr/agenda/');
  });
});

describe('defaultAllowedHosts', () => {
  it("contient l'hôte du site et sa variante www", () => {
    const hosts = defaultAllowedHosts();
    expect(hosts).toContain('captivia.net');
    expect(hosts).toContain('www.captivia.net');
  });

  it("garde l'ancienne adresse : elle figure dans des e-mails et des QR codes imprimés", () => {
    expect(defaultAllowedHosts()).toContain('captivia-app.netlify.app');
    expect(mapWebUrlToAppRoute('https://captivia-app.netlify.app/agenda')).toBe('/fr/agenda/');
  });
});

describe('mapWebUrlToAppRoute — fiches et pages dynamiques', () => {
  it('fiche animal sans préfixe (français, locale par défaut du site)', () => {
    expect(map('/mes-animaux/clx123abc')).toBe('/fr/mes-animaux/detail/?id=clx123abc');
  });

  it('fiche animal avec préfixe de locale', () => {
    expect(map('/en/mes-animaux/clx123abc')).toBe('/en/mes-animaux/detail/?id=clx123abc');
    expect(map('/pt/mes-animaux/abc/')).toBe('/pt/mes-animaux/detail/?id=abc');
  });

  it("sans préfixe, reprend la locale courante de l'app", () => {
    expect(map('/mes-animaux/abc', 'es')).toBe('/es/mes-animaux/detail/?id=abc');
    expect(map('/mes-animaux/abc', 'zz')).toBe('/fr/mes-animaux/detail/?id=abc');
  });

  it("le préfixe de l'URL l'emporte sur la locale de l'app", () => {
    expect(map('/de/species/2435099', 'es')).toBe('/de/species/?id=2435099');
  });

  it('carnet imprimable', () => {
    expect(map('/mes-animaux/abc/carnet')).toBe('/fr/mes-animaux/carnet/?id=abc');
    expect(map('/it/mes-animaux/abc/carnet')).toBe('/it/mes-animaux/carnet/?id=abc');
  });

  it('relevés d’habitat et dépenses', () => {
    expect(map('/mes-animaux/abc/releves')).toBe('/fr/mes-animaux/releves/?id=abc');
    expect(map('/de/mes-animaux/releves/?id=abc')).toBe('/de/mes-animaux/releves/?id=abc');
    expect(map('/it/depenses?animal=abc&autre=1')).toBe('/it/depenses/?animal=abc');
  });

  it('affiche et étiquette à imprimer', () => {
    expect(map('/mes-animaux/abc/affiche')).toBe('/fr/mes-animaux/affiche/?id=abc');
    expect(map('/fr/mes-animaux/affiche?id=abc')).toBe('/fr/mes-animaux/affiche/?id=abc');
  });

  it("formes déjà converties de l'app", () => {
    expect(map('/fr/mes-animaux/detail?id=abc')).toBe('/fr/mes-animaux/detail/?id=abc');
    expect(map('/mes-animaux/carnet/?id=abc')).toBe('/fr/mes-animaux/carnet/?id=abc');
    expect(map('/species?id=12')).toBe('/fr/species/?id=12');
    expect(map('/animal-public/?slug=kaa-7f3')).toBe('/fr/animal-public/?slug=kaa-7f3');
  });

  it('fiche espèce', () => {
    expect(map('/species/2435099')).toBe('/fr/species/?id=2435099');
    expect(map('/en/species/2435099')).toBe('/en/species/?id=2435099');
  });

  it('page publique (QR code)', () => {
    expect(map('/animal-public/kaa-7f3')).toBe('/fr/animal-public/?slug=kaa-7f3');
    expect(map('/es/animal-public/kaa-7f3')).toBe('/es/animal-public/?slug=kaa-7f3');
  });

  it('conserve une ancre de section sûre, ignore les autres', () => {
    expect(map('/species/12#sante')).toBe('/fr/species/?id=12#sante');
    expect(map('/species/12#<script>')).toBe('/fr/species/?id=12');
  });

  it('identifiants invalides → accueil', () => {
    expect(map('/mes-animaux/a%20b')).toBe('/fr/mes-animaux/');
    expect(map('/mes-animaux/detail')).toBe('/fr/mes-animaux/');
    expect(map('/mes-animaux/detail?id=../x')).toBe('/fr/mes-animaux/');
    expect(map('/species/<x>')).toBe('/fr/mes-animaux/');
    expect(map('/animal-public')).toBe('/fr/mes-animaux/');
    expect(map(`/species/${'1'.repeat(200)}`)).toBe('/fr/mes-animaux/');
    expect(map('/mes-animaux/abc/autre')).toBe('/fr/mes-animaux/');
  });

  it('segment mal encodé → accueil', () => {
    expect(map('/mes-animaux/%E0%A4%A')).toBe('/fr/mes-animaux/');
  });
});

describe('mapWebUrlToAppRoute — jetons', () => {
  it('QR vétérinaire : garde uniquement le fragment de visite et la route de registre', () => {
    const visit = 'a'.repeat(64);
    expect(map('/vaccination#' + visit)).toBe('/fr/vaccination/#' + visit);
    expect(map('/de/vaccination?token=abcdef#' + visit)).toBe('/de/vaccination/#' + visit);
    expect(map('/parametres/veterinaires')).toBe('/fr/parametres/veterinaires/');
    expect(map('/vaccination#' + 'a'.repeat(65))).toBe('/fr/vaccination/');
  });


  it('réinitialisation du mot de passe', () => {
    expect(map('/reset-password?token=abc.DEF_123-x')).toBe('/fr/reset-password/?token=abc.DEF_123-x');
    expect(map('/en/reset-password?token=t0k')).toBe('/en/reset-password/?token=t0k');
  });

  it("vérification de l'adresse e-mail", () => {
    expect(map('/verifier-email?token=t0k')).toBe('/fr/verifier-email/?token=t0k');
    expect(map('/de/verifier-email/?token=t0k')).toBe('/de/verifier-email/?token=t0k');
  });

  it('écarte les paramètres étrangers et les jetons invalides', () => {
    expect(map('/reset-password?token=abc&next=https://evil.example')).toBe('/fr/reset-password/?token=abc');
    expect(map('/reset-password?token=a%20b')).toBe('/fr/reset-password/');
    expect(map('/verifier-email')).toBe('/fr/verifier-email/');
    // Jeton de changement d'adresse : `<jeton>.<session>`.
    expect(map('/it/confirmer-adresse?token=ab12.cd-34&x=1')).toBe('/it/confirmer-adresse/?token=ab12.cd-34');
  });
});

describe('mapWebUrlToAppRoute — pages statiques', () => {
  it("jeu « Qu'est-ce qui cloche ? », avec la partie ouverte", () => {
    expect(map('/jeu/habitat?partie=jour&x=1')).toBe('/fr/jeu/habitat/?partie=jour');
    expect(map('/de/jeu/habitat')).toBe('/de/jeu/habitat/');
    expect(map('/jeu/dangers')).toBe('/fr/jeu/dangers/');
    expect(map('/de/jeu/qui-suis-je?partie=jour')).toBe('/de/jeu/qui-suis-je/?partie=jour');
  });

  it('catalogue des espèces, avec sa recherche', () => {
    expect(map('/especes')).toBe('/fr/especes/');
    expect(map('/en/especes?q=boa&groupe=reptiles&x=1')).toBe('/en/especes/?q=boa&groupe=reptiles');
  });

  it('annuaire vétérinaire, en conservant la localité cherchée', () => {
    expect(map('/veterinaires?q=Andenne&other=x')).toBe('/fr/veterinaires/?q=Andenne');
    expect(map('/en/veterinaires?q=5300')).toBe('/en/veterinaires/?q=5300');
  });

  it("pages de l'app", () => {
    expect(map('/agenda')).toBe('/fr/agenda/');
    expect(map('/mes-animaux')).toBe('/fr/mes-animaux/');
    expect(map('/mes-animaux/liste')).toBe('/fr/mes-animaux/liste/');
    expect(map('/it/parametres/notifications')).toBe('/it/parametres/notifications/');
    expect(map('/login')).toBe('/fr/login/');
  });

  it('ignore la query des pages qui ne la lisent pas', () => {
    expect(map('/agenda?utm_source=mail')).toBe('/fr/agenda/');
  });

  it('un soin ou une vue de l’agenda s’ouvre au même endroit, sans rien cocher', () => {
    expect(map('/agenda?vue=mois&jour=2026-07-03&animal=a1')).toBe('/fr/agenda/?vue=mois&jour=2026-07-03&animal=a1');
    expect(map('/de/agenda?soin=ev1&action=done')).toBe('/de/agenda/?soin=ev1');
  });

  it('les anciennes adresses mènent à la page qui les remplace', () => {
    expect(map('/agenda/calendrier')).toBe('/fr/agenda/?vue=mois');
    expect(map('/en/parametres/notifications/avance')).toBe('/en/parametres/notifications/');
    expect(map('/parametres/grade/rapports')).toBe('/fr/parametres/grade/');
  });

  it('accepte index.html et les barres finales', () => {
    expect(map('/en/agenda/index.html')).toBe('/en/agenda/');
    expect(map('/agenda/')).toBe('/fr/agenda/');
  });
});

describe('mapWebUrlToAppRoute — chemins inconnus', () => {
  it("renvoient vers l'accueil de l'app", () => {
    expect(map('/')).toBe(`/fr${APP_HOME_PATH}/`);
    expect(map('/en')).toBe('/en/mes-animaux/');
    expect(map('/en/')).toBe('/en/mes-animaux/');
    expect(map('/cgu')).toBe('/fr/mes-animaux/');
    expect(map('/n-importe-quoi/vraiment')).toBe('/fr/mes-animaux/');
    expect(map('/xx/agenda')).toBe('/fr/mes-animaux/');
    expect(map('/inconnu', 'pt')).toBe('/pt/mes-animaux/');
  });
});

describe('mapWebUrlToAppRoute — refus', () => {
  it('refuse les domaines étrangers', () => {
    expect(mapWebUrlToAppRoute('https://evil.example/mes-animaux/abc')).toBeNull();
    expect(mapWebUrlToAppRoute('https://captivia.net.evil.example/agenda')).toBeNull();
    expect(mapWebUrlToAppRoute('https://evil-captivia.net/agenda')).toBeNull();
  });

  it('refuse les schémas non http(s) et les URL invalides', () => {
    expect(mapWebUrlToAppRoute('javascript:alert(1)')).toBeNull();
    expect(mapWebUrlToAppRoute('captivia://mes-animaux/abc')).toBeNull();
    expect(mapWebUrlToAppRoute('file:///etc/passwd')).toBeNull();
    expect(mapWebUrlToAppRoute('pas une url')).toBeNull();
    expect(mapWebUrlToAppRoute('')).toBeNull();
  });

  it("refuse les URL avec identifiants d'accès", () => {
    expect(mapWebUrlToAppRoute(`https://user:pw@captivia.net/agenda`)).toBeNull();
  });

  it("accepte la variante www et l'hôte en majuscules", () => {
    expect(mapWebUrlToAppRoute('https://www.captivia.net/agenda')).toBe('/fr/agenda/');
    expect(mapWebUrlToAppRoute('https://CAPTIVIA-APP.netlify.app/agenda')).toBe('/fr/agenda/');
  });

  it('respecte une liste d’hôtes fournie', () => {
    const opts = { allowedHosts: ['captivia.app'] };
    expect(mapWebUrlToAppRoute('https://captivia.app/species/1', opts)).toBe('/fr/species/?id=1');
    expect(mapWebUrlToAppRoute(`${SITE}/species/1`, opts)).toBeNull();
  });
});

describe('mapWebUrlToAppRoute — communauté', () => {
  const ID = '0b7c6f2e-8d1a-4c3b-9e5f-1a2b3c4d5e6f';

  it('publication, profil public et décision → routes à query de l’app', () => {
    expect(map(`/communaute/publication/${ID}`)).toBe(`/fr/communaute/publication/?id=${ID}`);
    expect(map('/en/communaute/u/gecko.lea')).toBe('/en/communaute/u/?handle=gecko.lea');
    expect(map(`/de/communaute/decisions/${ID}`)).toBe(`/de/communaute/decisions/?id=${ID}`);
  });

  it("lien de l'e-mail de modération, ancienne forme /community/decisions/<id>", () => {
    expect(map(`/community/decisions/${ID}`)).toBe(`/fr/communaute/decisions/?id=${ID}`);
    expect(map(`/es/community/decisions/${ID}`)).toBe(`/es/communaute/decisions/?id=${ID}`);
  });

  it("formes déjà converties de l'app et pages statiques", () => {
    expect(map(`/communaute/publication?id=${ID}`)).toBe(`/fr/communaute/publication/?id=${ID}`);
    expect(map('/communaute')).toBe('/fr/communaute/');
    expect(map('/communaute/decisions')).toBe('/fr/communaute/decisions/');
    expect(map('/communaute/nouvelle')).toBe('/fr/communaute/nouvelle/');
    expect(map('/communaute/nouvelle?type=questions&autre=1')).toBe('/fr/communaute/nouvelle/?type=questions');
    // Lien de l'e-mail d'alerte aux opérateurs.
    expect(map('/en/communaute/moderation?onglet=recours')).toBe('/en/communaute/moderation/?onglet=recours');
    expect(map('/communaute/activite')).toBe('/fr/communaute/activite/');
    expect(map('/communaute?type=questions&espece=reptiles&q=mue&autre=1')).toBe('/fr/communaute/?type=questions&espece=reptiles&q=mue');
  });

  it("lien d'une réponse : l'ancre est gardée", () => {
    expect(map(`/communaute/publication/${ID}#reponse-${ID}`)).toBe(`/fr/communaute/publication/?id=${ID}#reponse-${ID}`);
  });

  it('thème, conversation, abonnements et enregistrements', () => {
    expect(map('/communaute/theme/2445')).toBe('/fr/communaute/theme/?id=2445');
    expect(map('/es/communaute/messages/gecko.lea')).toBe('/es/communaute/messages/?handle=gecko.lea');
    expect(map('/communaute/messages')).toBe('/fr/communaute/messages/');
    expect(map('/communaute/messages?boite=demandes&autre=1')).toBe('/fr/communaute/messages/?boite=demandes');
    expect(map('/communaute/abonnements?vue=abonnes')).toBe('/fr/communaute/abonnements/?vue=abonnes');
    expect(map('/communaute/enregistrements')).toBe('/fr/communaute/enregistrements/');
    expect(map('/communaute?fil=abonnements&dans=membres')).toBe('/fr/communaute/?fil=abonnements&dans=membres');
    expect(map('/communaute/messages/a%20b')).toBe('/fr/mes-animaux/');
    expect(map('/communaute/theme')).toBe('/fr/mes-animaux/');
  });

  it('paramètres invalides ou chemins inconnus → accueil', () => {
    expect(map('/communaute/u/a%20b')).toBe('/fr/mes-animaux/');
    expect(map('/communaute/publication')).toBe('/fr/mes-animaux/');
    expect(map('/communaute/constructor/x')).toBe('/fr/mes-animaux/');
    expect(map('/community/feed')).toBe('/fr/mes-animaux/');
  });
});

describe('internalPath (page à retrouver après la connexion)', () => {
  it('garde les pages de l’app, avec leur identifiant', () => {
    expect(internalPath('/parametres/compte')).toBe('/parametres/compte');
    expect(internalPath('/en/mes-animaux/a1')).toBe('/mes-animaux/a1');
  });

  it('refuse les autres sites, les écrans de session et l’inconnu', () => {
    for (const path of ['https://evil.example', '//evil.example/mes-animaux', '/login', '/confirmer-adresse?token=x', '/nulle-part', null, '']) {
      expect(internalPath(path)).toBeNull();
    }
  });
});

describe('lien de garde', () => {
  const token = 'T'.repeat(43);

  it('le lien partagé garde son fragment, avec ou sans préfixe de langue', () => {
    expect(map(`/garde#${token}`, 'fr')).toBe(`/fr/garde/#${token}`);
    expect(map(`/de/garde#${token}`)).toBe(`/de/garde/#${token}`);
  });

  it('« /mes-animaux/garde » est la page des gardes, pas un animal nommé « garde »', () => {
    expect(map('/mes-animaux/garde', 'fr')).toBe('/fr/mes-animaux/garde/');
  });
});
