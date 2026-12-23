import { isEmail } from 'class-validator';
import { escapeHtml, RenderedMail } from '../mail/mail.templates';

export interface SightingMailData {
  animalName: string;
  /** Message laissé par la personne, déjà nettoyé des caractères de contrôle. */
  message: string;
  contact: string | null;
  /** Fiche de l'animal dans l'app (retrait de l'avis). */
  sheetUrl: string;
}

interface SightingText {
  subject: (name: string) => string;
  hello: string;
  intro: (name: string) => string;
  reply: string;
  noReply: string;
  /** Le message contenait une adresse web, coupée par des espaces. */
  link: string;
  caution: (name: string) => string;
  found: (name: string) => string;
}

const TEXT = {
  fr: {
    subject: (name) => `Quelqu'un a vu ${name}`,
    hello: 'Bonjour,',
    intro: (name) =>
      `Une personne a laissé ce message depuis la page de ${name} :`,
    reply: 'Pour lui répondre :',
    noReply: "Cette personne n'a pas laissé de moyen de la joindre.",
    link: "Ce message contient un lien. Nous l'avons coupé par des espaces : ne l'ouvrez que si vous savez où il mène, et ne donnez jamais de mot de passe ni de code.",
    caution: (name) =>
      `Captivia ne connaît pas cette personne et n'a pas gardé son message. Retrouvez-vous dans un lieu passant, et n'envoyez pas d'argent avant d'avoir ${name} avec vous.`,
    found: (name) =>
      `${name} est de retour ? Retirez l'avis de recherche depuis sa fiche :`,
  },
  en: {
    subject: (name) => `Someone has seen ${name}`,
    hello: 'Hello,',
    intro: (name) => `Someone left this message on ${name}'s page:`,
    reply: 'To reply:',
    noReply: 'They did not leave a way to reach them.',
    link: 'This message contains a link. We split it with spaces: open it only if you know where it leads, and never give out a password or a code.',
    caution: (name) =>
      `Captivia does not know this person and has not kept their message. Meet in a public place, and do not send money before ${name} is back with you.`,
    found: (name) =>
      `Is ${name} back home? Take the lost notice down from their page:`,
  },
  es: {
    subject: (name) => `Alguien ha visto a ${name}`,
    hello: 'Hola:',
    intro: (name) =>
      `Una persona ha dejado este mensaje en la página de ${name}:`,
    reply: 'Para responderle:',
    noReply: 'Esta persona no ha dejado ninguna forma de contacto.',
    link: 'Este mensaje contiene un enlace. Lo hemos separado con espacios: ábrelo solo si sabes adónde lleva y nunca des una contraseña ni un código.',
    caution: (name) =>
      `Captivia no conoce a esta persona y no ha guardado su mensaje. Queda con ella en un lugar concurrido y no envíes dinero hasta tener a ${name} contigo.`,
    found: (name) =>
      `¿${name} ya está en casa? Retira el aviso de búsqueda desde su ficha:`,
  },
  de: {
    subject: (name) => `Jemand hat ${name} gesehen`,
    hello: 'Guten Tag,',
    intro: (name) =>
      `auf der Seite von ${name} wurde diese Nachricht für Sie hinterlassen:`,
    reply: 'So erreichen Sie die Person:',
    noReply: 'Die Person hat keine Kontaktmöglichkeit hinterlassen.',
    link: 'Diese Nachricht enthält einen Link. Wir haben ihn durch Leerzeichen getrennt: Öffnen Sie ihn nur, wenn Sie wissen, wohin er führt, und geben Sie nie ein Passwort oder einen Code weiter.',
    caution: (name) =>
      `Captivia kennt diese Person nicht und hat ihre Nachricht nicht gespeichert. Treffen Sie sich an einem belebten Ort und überweisen Sie kein Geld, bevor ${name} wieder bei Ihnen ist.`,
    found: (name) =>
      `${name} ist wieder zu Hause? Nehmen Sie die Suchmeldung im Profil zurück:`,
  },
  it: {
    subject: (name) => `Qualcuno ha visto ${name}`,
    hello: 'Ciao,',
    intro: (name) =>
      `una persona ha lasciato questo messaggio sulla pagina di ${name}:`,
    reply: 'Per rispondere:',
    noReply: 'Questa persona non ha lasciato un recapito.',
    link: 'Questo messaggio contiene un link. Lo abbiamo separato con degli spazi: aprilo solo se sai dove porta e non dare mai una password o un codice.',
    caution: (name) =>
      `Captivia non conosce questa persona e non ha conservato il suo messaggio. Incontratevi in un luogo frequentato e non inviare denaro prima di avere ${name} con te.`,
    found: (name) =>
      `${name} è di nuovo a casa? Togli l'avviso di smarrimento dalla sua scheda:`,
  },
  pt: {
    subject: (name) => `Alguém viu ${name}`,
    hello: 'Olá,',
    intro: (name) => `Uma pessoa deixou esta mensagem na página de ${name}:`,
    reply: 'Para responder:',
    noReply: 'Esta pessoa não deixou nenhum contacto.',
    link: 'Esta mensagem contém uma ligação. Separámo-la com espaços: abra-a apenas se souber para onde leva e nunca forneça uma palavra-passe nem um código.',
    caution: (name) =>
      `A Captivia não conhece esta pessoa e não guardou a mensagem. Encontrem-se num local movimentado e não envie dinheiro antes de ter ${name} consigo.`,
    found: (name) =>
      `${name} já voltou para casa? Retire o aviso de desaparecimento na sua ficha:`,
  },
} satisfies Record<string, SightingText>;

type SightingLocale = keyof typeof TEXT;

/** Langue du compte parmi les six ; anglais si elle est inconnue. */
export function resolveLostMailLocale(locale?: string | null): SightingLocale {
  const base = (locale ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return base in TEXT ? (base as SightingLocale) : 'en';
}

export const oneLine = (value: string, max: number) =>
  value.replace(/\s+/g, ' ').trim().slice(0, max);

/** Point qu'une messagerie peut lire comme celui d'une adresse, y compris ses variantes asiatiques. */
const DOT = /[.\u3002\uFF0E\uFF61]/;
/** Partie locale courante : ni barre, ni « ? », ni « www. », que la norme admet. */
const PLAIN_EMAIL = /^(?!www\.)[\p{L}\p{N}._%+'-]+@/iu;
const WRAPPING = /^[\s(<["'«]+|[\s)>\]"'».,;:!?]+$/g;

/**
 * Rend les adresses web non cliquables : les messageries transforment en lien tout ce qui y ressemble,
 * et un inconnu écrit ici. Le texte reste lisible (un lien de carte peut servir), des espaces le coupent.
 * Seule une adresse e-mail entière passe telle quelle : on doit pouvoir répondre.
 */
export function defuseLinks(value: string): { text: string; found: boolean } {
  let found = false;
  const text = value.replace(/\S+/g, (word) => {
    const bare = word.replace(WRAPPING, '');
    if (PLAIN_EMAIL.test(bare) && isEmail(bare)) return word;
    // « 06.12.34 » et « 12.5 » restent entiers ; « 1.2.3.4/x » est une adresse.
    const path = DOT.test(word) && /[/\\]/.test(word);
    const cut = word
      .replace(/:(?=[/\\])/g, ': ')
      .replace(
        path
          ? /([.\u3002\uFF0E\uFF61])(?=\S)/g
          : /([.\u3002\uFF0E\uFF61])(?=\p{L})/gu,
        '$1 ',
      );
    // « hier.Merci » n'est qu'une espace oubliée : séparé, mais pas annoncé comme un lien.
    if (cut !== word && (path || /^www\.|:[/\\]|@|xn--/i.test(word))) {
      found = true;
    }
    return cut;
  });
  return { text, found };
}

/**
 * « Quelqu'un a vu votre animal » : message d'un inconnu, relayé au propriétaire. Le texte reçu est
 * une donnée non fiable : toujours échappé, présenté comme une citation, et suivi d'une mise en
 * garde contre les demandes d'argent (escroquerie courante aux animaux perdus).
 */
export function renderSighting(
  locale: string | null | undefined,
  data: SightingMailData,
): RenderedMail {
  const lang = resolveLostMailLocale(locale);
  const t: SightingText = TEXT[lang];
  const name = oneLine(data.animalName, 100);
  const message = defuseLinks(data.message);
  const contactText = defuseLinks(oneLine(data.contact ?? '', 120));
  const contact = contactText.text || null;
  const linkNote = message.found || contactText.found ? t.link : null;
  const reply = contact ? `${t.reply} ${contact}` : t.noReply;

  const quoted = message.text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
  const text = [
    t.hello,
    t.intro(name),
    quoted,
    reply,
    ...(linkNote ? [linkNote] : []),
    t.caution(name),
    `${t.found(name)}\n${data.sheetUrl}`,
    'Captivia',
  ].join('\n\n');

  const url = escapeHtml(data.sheetUrl);
  const html =
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head>` +
    `<body style="font-family:Arial,Helvetica,sans-serif;color:#1d2b24;line-height:1.5">` +
    `<p>${escapeHtml(t.hello)}</p><p>${escapeHtml(t.intro(name))}</p>` +
    `<blockquote style="margin:16px 0;padding:8px 16px;border-left:3px solid #2f5d46">` +
    `${escapeHtml(message.text).replace(/\n/g, '<br>')}</blockquote>` +
    `<p><strong>${escapeHtml(reply)}</strong></p>` +
    (linkNote ? `<p>${escapeHtml(linkNote)}</p>` : '') +
    `<p style="color:#5b655e">${escapeHtml(t.caution(name))}</p>` +
    `<p>${escapeHtml(t.found(name))}<br><a href="${url}">${url}</a></p>` +
    `<p style="color:#5b655e;font-size:12px">Captivia</p></body></html>`;

  return { subject: oneLine(t.subject(name), 150), text, html };
}
