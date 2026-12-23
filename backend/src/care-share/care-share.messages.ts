import { defuseLinks } from '../animals/sighting.mail';
import { oneLine, RenderedMail, renderMail } from '../mail/mail-layout';
import { MailLocale, resolveMailLocale } from '../mail/mail-locale';
import type { PushReminderPayload } from '../notifications/push-sender';

interface NoteTexts {
  title: (label: string) => string;
  about: string;
  intro: string;
  more: string;
  open: string;
  footer: string;
}

const TEXTS: Record<MailLocale, NoteTexts> = {
  fr: {
    title: (label) => `Un mot de la garde « ${label} »`,
    about: 'Animal',
    intro: 'La personne qui garde vos animaux vous a écrit :',
    more: 'Si elle vous écrit de nouveau dans la demi-heure, ses mots vous attendent dans Captivia, sans autre e-mail.',
    open: 'Ouvrir la garde',
    footer:
      'Vous recevez ce message parce que vous avez créé un lien de garde. Vous pouvez l’arrêter depuis cette page.',
  },
  en: {
    title: (label) => `A note from “${label}”`,
    about: 'Animal',
    intro: 'The person looking after your animals has written to you:',
    more: 'If they write again within half an hour, their notes wait for you in Captivia, with no further email.',
    open: 'Open the care link',
    footer:
      'You are receiving this because you created a care link. You can stop it from that page.',
  },
  de: {
    title: (label) => `Eine Nachricht aus der Betreuung „${label}“`,
    about: 'Tier',
    intro: 'Die Person, die Ihre Tiere betreut, hat Ihnen geschrieben:',
    more: 'Schreibt sie innerhalb einer halben Stunde erneut, finden Sie die Nachrichten in Captivia, ohne weitere E-Mail.',
    open: 'Betreuung öffnen',
    footer:
      'Sie erhalten diese Nachricht, weil Sie einen Betreuungslink erstellt haben. Auf dieser Seite können Sie ihn beenden.',
  },
  es: {
    title: (label) => `Un mensaje del cuidado «${label}»`,
    about: 'Animal',
    intro: 'La persona que cuida de tus animales te ha escrito:',
    more: 'Si vuelve a escribirte en la próxima media hora, sus mensajes te esperan en Captivia, sin otro correo.',
    open: 'Abrir el cuidado',
    footer:
      'Recibes este mensaje porque has creado un enlace de cuidado. Puedes detenerlo desde esa página.',
  },
  it: {
    title: (label) => `Un messaggio dalla custodia «${label}»`,
    about: 'Animale',
    intro: 'La persona che accudisce i tuoi animali ti ha scritto:',
    more: 'Se ti scrive di nuovo entro mezz’ora, i messaggi ti aspettano in Captivia, senza altre e-mail.',
    open: 'Apri la custodia',
    footer:
      'Ricevi questo messaggio perché hai creato un link di custodia. Puoi interromperlo da quella pagina.',
  },
  pt: {
    title: (label) => `Uma mensagem da guarda «${label}»`,
    about: 'Animal',
    intro: 'A pessoa que cuida dos seus animais escreveu-lhe:',
    more: 'Se voltar a escrever na próxima meia hora, as mensagens ficam à sua espera na Captivia, sem outro e-mail.',
    open: 'Abrir a guarda',
    footer:
      'Recebe esta mensagem porque criou uma ligação de guarda. Pode terminá-la a partir dessa página.',
  },
};

interface SitterNote {
  label: string;
  note: string;
  animalName: string | null;
  locale: string | null;
}

/** Un seul message par garde sur l'appareil : le dernier mot remplace le précédent. */
export function renderSitterNotePush(
  d: SitterNote & { shareId: string },
): PushReminderPayload {
  const note = oneLine(d.note, 180);
  return {
    title: TEXTS[resolveMailLocale(d.locale)].title(d.label),
    body: d.animalName ? `${d.animalName} : ${note}` : note,
    ttlSeconds: 12 * 60 * 60,
    urgency: 'high',
    data: {
      eventId: `care-share:${d.shareId}`,
      locale: d.locale ?? 'fr',
      // Le service worker et l'application composent eux-mêmes l'adresse de la page.
      careShareId: d.shareId,
    },
  };
}

export function renderSitterNoteMail(
  d: SitterNote & { url: string },
): RenderedMail {
  const lang = resolveMailLocale(d.locale);
  const t = TEXTS[lang];
  const title = oneLine(t.title(d.label));
  return renderMail({
    lang,
    subject: title,
    title,
    // Texte d'une personne sans compte : échappé par la mise en page, liens rendus inertes.
    paragraphs: [
      t.intro,
      ...defuseLinks(d.note).text.split('\n').filter(Boolean),
    ],
    fields: d.animalName ? [[t.about, d.animalName]] : [],
    closing: [t.more],
    action: { label: t.open, url: d.url },
    footer: t.footer,
  });
}
