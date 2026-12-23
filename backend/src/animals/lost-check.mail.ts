import { escapeHtml, RenderedMail } from '../mail/mail.templates';
import { oneLine, resolveLostMailLocale } from './sighting.mail';

export interface LostCheckMailData {
  animalName: string;
  /** Jour où l'avis cesse d'être public sans réponse. */
  offlineAt: Date;
  /** Carte « Avis de recherche » de la fiche : confirmer, ou « il est retrouvé ». */
  sheetUrl: string;
}

interface CheckText {
  subject: (name: string) => string;
  hello: string;
  ask: (name: string) => string;
  offline: (date: string) => string;
  found: (name: string) => string;
  open: (name: string) => string;
}

// Tournures sans accord : le sexe de l'animal n'est pas toujours connu.
const TEXT = {
  fr: {
    subject: (name) => `Toujours sans nouvelles de ${name} ?`,
    hello: 'Bonjour,',
    ask: (name) =>
      `L'avis de recherche de ${name} est toujours en ligne. Si vous cherchez encore, confirmez-le depuis sa fiche : il reste visible.`,
    offline: (date) =>
      `Sans réponse de votre part, l'avis ne sera plus public à partir du ${date}. Rien ne sera perdu : vous pourrez le remettre en ligne tel quel.`,
    found: (name) =>
      `${name} est de retour ? Retirez l'avis au même endroit, vos coordonnées disparaîtront aussitôt.`,
    open: (name) => `Ouvrir la fiche de ${name}`,
  },
  en: {
    subject: (name) => `Still no news of ${name}?`,
    hello: 'Hello,',
    ask: (name) =>
      `The lost notice for ${name} is still online. If you are still looking, confirm it from their page and it stays visible.`,
    offline: (date) =>
      `If we do not hear from you, the notice will stop being public on ${date}. Nothing will be lost: you can put it back online as it is.`,
    found: (name) =>
      `Is ${name} back home? Take the notice down in the same place and your contact details disappear at once.`,
    open: (name) => `Open ${name}'s page`,
  },
  es: {
    subject: (name) => `¿Sigues sin noticias de ${name}?`,
    hello: 'Hola:',
    ask: (name) =>
      `El aviso de búsqueda de ${name} sigue en línea. Si aún continúas buscando, confírmalo desde su ficha y seguirá visible.`,
    offline: (date) =>
      `Si no respondes, el aviso dejará de ser público a partir del ${date}. No se perderá nada: podrás volver a publicarlo tal como está.`,
    found: (name) =>
      `¿${name} ya está en casa? Retira el aviso en el mismo lugar y tus datos de contacto desaparecerán al momento.`,
    open: (name) => `Abrir la ficha de ${name}`,
  },
  de: {
    subject: (name) => `Noch keine Spur von ${name}?`,
    hello: 'Guten Tag,',
    ask: (name) =>
      `die Suchmeldung für ${name} ist noch online. Wenn Sie weiter suchen, bestätigen Sie sie im Profil, dann bleibt sie sichtbar.`,
    offline: (date) =>
      `Ohne Ihre Antwort ist die Suchmeldung ab dem ${date} nicht mehr öffentlich. Es geht nichts verloren: Sie können sie unverändert wieder online stellen.`,
    found: (name) =>
      `${name} ist wieder zu Hause? Nehmen Sie die Suchmeldung an derselben Stelle zurück, Ihre Kontaktdaten verschwinden dann sofort.`,
    open: (name) => `Profil von ${name} öffnen`,
  },
  it: {
    subject: (name) => `Ancora nessuna notizia di ${name}?`,
    hello: 'Ciao,',
    ask: (name) =>
      `l'avviso di smarrimento di ${name} è ancora online. Se stai ancora cercando, confermalo dalla sua scheda e resterà visibile.`,
    offline: (date) =>
      `Senza una tua risposta, l'avviso non sarà più pubblico a partire dal ${date}. Non andrà perso nulla: potrai rimetterlo online così com'è.`,
    found: (name) =>
      `${name} è di nuovo a casa? Togli l'avviso dallo stesso punto e i tuoi recapiti spariranno subito.`,
    open: (name) => `Apri la scheda di ${name}`,
  },
  pt: {
    subject: (name) => `Ainda sem notícias de ${name}?`,
    hello: 'Olá,',
    ask: (name) =>
      `O aviso de desaparecimento de ${name} continua online. Se ainda está à procura, confirme-o na sua ficha e ele continua visível.`,
    offline: (date) =>
      `Sem a sua resposta, o aviso deixa de ser público a partir de ${date}. Nada se perde: pode voltar a colocá-lo online tal como está.`,
    found: (name) =>
      `${name} já voltou para casa? Retire o aviso no mesmo sítio e os seus contactos desaparecem de imediato.`,
    open: (name) => `Abrir a ficha de ${name}`,
  },
} satisfies Record<string, CheckText>;

/** « Toujours perdu ? » : envoyé une fois par période, avant que l'avis ne sorte de la page publique. */
export function renderLostCheck(
  locale: string | null | undefined,
  data: LostCheckMailData,
): RenderedMail {
  const lang = resolveLostMailLocale(locale);
  const t: CheckText = TEXT[lang];
  const name = oneLine(data.animalName, 100);
  const date = new Intl.DateTimeFormat(lang === 'pt' ? 'pt-PT' : lang, {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(data.offlineAt);
  const lines = [t.hello, t.ask(name), t.offline(date), t.found(name)];
  const url = escapeHtml(data.sheetUrl);

  return {
    subject: oneLine(t.subject(name), 150),
    text: [...lines, `${t.open(name)}\n${data.sheetUrl}`, 'Captivia'].join(
      '\n\n',
    ),
    html:
      `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head>` +
      `<body style="font-family:Arial,Helvetica,sans-serif;color:#1d2b24;line-height:1.5">` +
      lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('') +
      `<p><a href="${url}">${escapeHtml(t.open(name))}</a></p>` +
      `<p style="color:#5b655e;font-size:12px">Captivia</p></body></html>`,
  };
}
