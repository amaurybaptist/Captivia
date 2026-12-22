/**
 * E-mails transactionnels (W3-01) : textes dans les six langues de l'interface, mise en page
 * commune dans `mail-layout.ts`. Ton : docs/MESSAGING.md (phrases courtes, des faits).
 */
import { MailContent, RenderedMail, oneLine, renderMail } from './mail-layout';
import {
  MailLocale,
  frontendBaseUrl,
  localizedUrl,
  resolveMailLocale,
} from './mail-locale';

export type { MailLocale } from './mail-locale';
export { resolveMailLocale } from './mail-locale';
export type { RenderedMail } from './mail-layout';
export { escapeHtml } from './mail-layout';

export interface CareReminderData {
  /** Libellé de l'événement, déjà dans la langue du compte (ex. « Nourrissage », « Vermifuge (1 ml) »). */
  label: string;
  animalName?: string | null;
  scheduledAt: Date;
  /** Fuseau IANA de l'utilisateur, pour afficher l'heure locale. */
  timezone: string;
  /** Lien « Ouvrir l'agenda », facultatif. L'accueil du site est remplacé par l'agenda. */
  appUrl?: string | null;
}

type Copy<T> = Record<MailLocale, T>;

/** Étiquettes BCP 47 des dates : le portugais de l'interface est celui du Portugal. */
const DATE_LOCALE: Copy<string> = {
  fr: 'fr-FR',
  en: 'en-GB',
  es: 'es-ES',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-PT',
};

function formatIn(
  date: Date,
  timezone: string,
  lang: MailLocale,
  options: Intl.DateTimeFormatOptions,
): string {
  try {
    return new Intl.DateTimeFormat(DATE_LOCALE[lang], {
      ...options,
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(DATE_LOCALE[lang], {
      ...options,
      timeZone: 'UTC',
    }).format(date);
  }
}

/** Heure locale « HH:mm » dans le fuseau donné (repli UTC si le fuseau est invalide). */
export function formatLocalTime(
  date: Date,
  timezone: string,
  lang: MailLocale,
): string {
  return formatIn(date, timezone, lang, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** Jour et heure locaux, en toutes lettres (« 22 décembre 2026 à 14:30 »). */
export function formatLocalDateTime(
  date: Date,
  timezone: string,
  lang: MailLocale,
): string {
  return formatIn(date, timezone, lang, {
    dateStyle: 'long',
    timeStyle: 'short',
  });
}

/** Jour en toutes lettres, en UTC (échéances légales). */
export function formatDay(date: Date, lang: MailLocale): string {
  return formatIn(date, 'UTC', lang, { dateStyle: 'long' });
}

/** « marie@example.com » → « m•••@example.com » : reconnaissable, sans être divulguée. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  return at > 0 ? `${email[0]}•••${email.slice(at)}` : '•••';
}

const ACCOUNT_FOOTER: Copy<string> = {
  fr: 'Vous recevez cet e-mail parce qu’il concerne la sécurité de votre compte Captivia.',
  en: 'You are receiving this email because it concerns the security of your Captivia account.',
  es: 'Recibes este correo porque afecta a la seguridad de tu cuenta de Captivia.',
  de: 'Sie erhalten diese E-Mail, weil sie die Sicherheit Ihres Captivia-Kontos betrifft.',
  it: 'Ricevi questa e-mail perché riguarda la sicurezza del tuo account Captivia.',
  pt: 'Recebe este e-mail porque diz respeito à segurança da sua conta Captivia.',
};

interface LinkMailCopy {
  subject: string;
  title: string;
  intro: string;
  button: string;
  expiry: string;
  ignore: string;
}

/** Message dont le but est d'ouvrir un lien à usage limité. */
function linkMail(
  locale: string | null | undefined,
  copy: Copy<LinkMailCopy>,
  url: string,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  const t = copy[lang];
  return renderMail({
    lang,
    subject: t.subject,
    title: t.title,
    paragraphs: [t.intro],
    action: { label: t.button, url },
    notes: [t.expiry, t.ignore],
    footer: ACCOUNT_FOOTER[lang],
  });
}

const RESET: Copy<LinkMailCopy> = {
  fr: {
    subject: 'Réinitialisation de votre mot de passe Captivia',
    title: 'Choisissez un nouveau mot de passe',
    intro:
      'Une demande de nouveau mot de passe a été faite pour votre compte Captivia.',
    button: 'Choisir un mot de passe',
    expiry: 'Ce lien expire dans 1 heure.',
    ignore:
      'Si la demande ne vient pas de vous, ignorez cet e-mail : votre mot de passe ne change pas.',
  },
  en: {
    subject: 'Reset your Captivia password',
    title: 'Choose a new password',
    intro: 'A new password was requested for your Captivia account.',
    button: 'Choose a password',
    expiry: 'This link expires in 1 hour.',
    ignore:
      'If this wasn’t you, ignore this email: your password stays the same.',
  },
  es: {
    subject: 'Restablece tu contraseña de Captivia',
    title: 'Elige una nueva contraseña',
    intro: 'Se ha pedido una nueva contraseña para tu cuenta de Captivia.',
    button: 'Elegir una contraseña',
    expiry: 'Este enlace caduca en 1 hora.',
    ignore:
      'Si no lo has pedido tú, ignora este correo: tu contraseña no cambia.',
  },
  de: {
    subject: 'Ihr Captivia-Passwort zurücksetzen',
    title: 'Wählen Sie ein neues Passwort',
    intro: 'Für Ihr Captivia-Konto wurde ein neues Passwort angefordert.',
    button: 'Passwort wählen',
    expiry: 'Dieser Link ist 1 Stunde gültig.',
    ignore:
      'Falls die Anfrage nicht von Ihnen stammt, ignorieren Sie diese E-Mail: Ihr Passwort bleibt unverändert.',
  },
  it: {
    subject: 'Reimposta la tua password Captivia',
    title: 'Scegli una nuova password',
    intro: 'È stata richiesta una nuova password per il tuo account Captivia.',
    button: 'Scegli una password',
    expiry: 'Questo link scade tra 1 ora.',
    ignore:
      'Se la richiesta non è tua, ignora questa e-mail: la password non cambia.',
  },
  pt: {
    subject: 'Reposição da sua palavra-passe Captivia',
    title: 'Escolha uma nova palavra-passe',
    intro: 'Foi pedida uma nova palavra-passe para a sua conta Captivia.',
    button: 'Escolher uma palavra-passe',
    expiry: 'Este link expira dentro de 1 hora.',
    ignore:
      'Se o pedido não partiu de si, ignore este e-mail: a sua palavra-passe não muda.',
  },
};

export function renderPasswordReset(
  locale: string | null | undefined,
  resetLink: string,
): RenderedMail {
  return linkMail(locale, RESET, resetLink);
}

const VERIFY: Copy<LinkMailCopy> = {
  fr: {
    subject: 'Confirmez votre adresse e-mail Captivia',
    title: 'Confirmez votre adresse e-mail',
    intro:
      'Votre compte Captivia est créé. Confirmez que cette adresse est la vôtre : elle sert à vos rappels et à retrouver votre compte.',
    button: 'Confirmer mon adresse',
    expiry: 'Ce lien expire dans 24 heures.',
    ignore:
      'Si vous n’avez pas créé de compte Captivia, ignorez cet e-mail : cette adresse ne sera pas confirmée.',
  },
  en: {
    subject: 'Confirm your Captivia email address',
    title: 'Confirm your email address',
    intro:
      'Your Captivia account is ready. Confirm that this address is yours: it is used for your reminders and to recover your account.',
    button: 'Confirm my address',
    expiry: 'This link expires in 24 hours.',
    ignore:
      'If you didn’t create a Captivia account, ignore this email: this address won’t be confirmed.',
  },
  es: {
    subject: 'Confirma tu correo electrónico de Captivia',
    title: 'Confirma tu correo electrónico',
    intro:
      'Tu cuenta de Captivia ya está creada. Confirma que esta dirección es tuya: sirve para tus recordatorios y para recuperar tu cuenta.',
    button: 'Confirmar mi dirección',
    expiry: 'Este enlace caduca en 24 horas.',
    ignore:
      'Si no has creado una cuenta de Captivia, ignora este correo: la dirección no se confirmará.',
  },
  de: {
    subject: 'Bestätigen Sie Ihre E-Mail-Adresse für Captivia',
    title: 'Bestätigen Sie Ihre E-Mail-Adresse',
    intro:
      'Ihr Captivia-Konto ist angelegt. Bestätigen Sie, dass diese Adresse Ihnen gehört: Sie wird für Ihre Erinnerungen und zur Wiederherstellung Ihres Kontos verwendet.',
    button: 'Adresse bestätigen',
    expiry: 'Dieser Link ist 24 Stunden gültig.',
    ignore:
      'Falls Sie kein Captivia-Konto angelegt haben, ignorieren Sie diese E-Mail: Die Adresse wird dann nicht bestätigt.',
  },
  it: {
    subject: 'Conferma il tuo indirizzo e-mail Captivia',
    title: 'Conferma il tuo indirizzo e-mail',
    intro:
      'Il tuo account Captivia è stato creato. Conferma che questo indirizzo è tuo: serve per i promemoria e per recuperare l’account.',
    button: 'Conferma il mio indirizzo',
    expiry: 'Questo link scade tra 24 ore.',
    ignore:
      'Se non hai creato un account Captivia, ignora questa e-mail: l’indirizzo non sarà confermato.',
  },
  pt: {
    subject: 'Confirme o seu endereço de e-mail Captivia',
    title: 'Confirme o seu endereço de e-mail',
    intro:
      'A sua conta Captivia está criada. Confirme que este endereço é seu: serve para os seus lembretes e para recuperar a conta.',
    button: 'Confirmar o meu endereço',
    expiry: 'Este link expira dentro de 24 horas.',
    ignore:
      'Se não criou uma conta Captivia, ignore este e-mail: o endereço não será confirmado.',
  },
};

/** E-mail de vérification d'adresse (W2-04). */
export function renderEmailVerification(
  locale: string | null | undefined,
  verifyLink: string,
): RenderedMail {
  return linkMail(locale, VERIFY, verifyLink);
}

const CHANGE_CONFIRM: Copy<LinkMailCopy> = {
  fr: {
    subject: 'Confirmez votre nouvelle adresse e-mail Captivia',
    title: 'Confirmez votre nouvelle adresse',
    intro:
      'Vous avez demandé à utiliser cette adresse pour votre compte Captivia. Elle remplacera l’ancienne dès que vous l’aurez confirmée.',
    button: 'Utiliser cette adresse',
    expiry: 'Ce lien expire dans 24 heures.',
    ignore:
      'Si la demande ne vient pas de vous, ignorez cet e-mail : rien ne change.',
  },
  en: {
    subject: 'Confirm your new Captivia email address',
    title: 'Confirm your new address',
    intro:
      'You asked to use this address for your Captivia account. It will replace the previous one once you confirm it.',
    button: 'Use this address',
    expiry: 'This link expires in 24 hours.',
    ignore: 'If this wasn’t you, ignore this email: nothing changes.',
  },
  es: {
    subject: 'Confirma tu nuevo correo electrónico de Captivia',
    title: 'Confirma tu nueva dirección',
    intro:
      'Has pedido usar esta dirección para tu cuenta de Captivia. Sustituirá a la anterior en cuanto la confirmes.',
    button: 'Usar esta dirección',
    expiry: 'Este enlace caduca en 24 horas.',
    ignore: 'Si no lo has pedido tú, ignora este correo: no cambia nada.',
  },
  de: {
    subject: 'Bestätigen Sie Ihre neue E-Mail-Adresse für Captivia',
    title: 'Bestätigen Sie Ihre neue Adresse',
    intro:
      'Sie möchten diese Adresse für Ihr Captivia-Konto verwenden. Sie ersetzt die bisherige, sobald Sie sie bestätigen.',
    button: 'Diese Adresse verwenden',
    expiry: 'Dieser Link ist 24 Stunden gültig.',
    ignore:
      'Falls die Anfrage nicht von Ihnen stammt, ignorieren Sie diese E-Mail: Es ändert sich nichts.',
  },
  it: {
    subject: 'Conferma il tuo nuovo indirizzo e-mail Captivia',
    title: 'Conferma il nuovo indirizzo',
    intro:
      'Hai chiesto di usare questo indirizzo per il tuo account Captivia. Sostituirà il precedente appena lo confermi.',
    button: 'Usa questo indirizzo',
    expiry: 'Questo link scade tra 24 ore.',
    ignore:
      'Se la richiesta non è tua, ignora questa e-mail: non cambia nulla.',
  },
  pt: {
    subject: 'Confirme o seu novo endereço de e-mail Captivia',
    title: 'Confirme o seu novo endereço',
    intro:
      'Pediu para usar este endereço na sua conta Captivia. Substituirá o anterior assim que o confirmar.',
    button: 'Usar este endereço',
    expiry: 'Este link expira dentro de 24 horas.',
    ignore: 'Se o pedido não partiu de si, ignore este e-mail: nada muda.',
  },
};

/** Lien envoyé à la NOUVELLE adresse (changement d'adresse e-mail). */
export function renderEmailChangeConfirmation(
  locale: string | null | undefined,
  confirmLink: string,
): RenderedMail {
  return linkMail(locale, CHANGE_CONFIRM, confirmLink);
}

interface NoticeCopy {
  subject: string;
  title: string;
  lines: (value: string) => string[];
  button?: string;
  notes?: string[];
}

/** Avis de sécurité : un fait, puis quoi faire si l'on n'est pas à l'origine. */
function notice(
  locale: string | null | undefined,
  copy: Copy<NoticeCopy>,
  value: string,
  path?: string,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  const t = copy[lang];
  const content: MailContent = {
    lang,
    subject: t.subject,
    title: t.title,
    paragraphs: t.lines(value),
    notes: t.notes,
    footer: ACCOUNT_FOOTER[lang],
  };
  if (path && t.button) {
    content.action = {
      label: t.button,
      url: path.startsWith('https://') ? path : localizedUrl(path, lang),
    };
  }
  return renderMail(content);
}

const CHANGE_REQUESTED: Copy<NoticeCopy> = {
  fr: {
    subject: 'Changement d’adresse demandé pour votre compte Captivia',
    title: 'Un changement d’adresse est demandé',
    lines: (to) => [
      `Votre compte Captivia doit passer à l’adresse ${to}. L’adresse actuelle reste en place tant que la nouvelle n’est pas confirmée.`,
      'Si c’est bien vous, vous n’avez rien à faire ici. Sinon, changez votre mot de passe : la demande sera annulée.',
    ],
    button: 'Changer mon mot de passe',
  },
  en: {
    subject: 'Address change requested for your Captivia account',
    title: 'An address change was requested',
    lines: (to) => [
      `Your Captivia account is set to move to ${to}. Your current address stays in place until the new one is confirmed.`,
      'If this was you, there is nothing to do here. If not, change your password: the request will be cancelled.',
    ],
    button: 'Change my password',
  },
  es: {
    subject: 'Cambio de dirección solicitado en tu cuenta de Captivia',
    title: 'Se ha pedido un cambio de dirección',
    lines: (to) => [
      `Tu cuenta de Captivia va a pasar a la dirección ${to}. La actual se mantiene hasta que se confirme la nueva.`,
      'Si has sido tú, no tienes que hacer nada aquí. Si no, cambia tu contraseña: la solicitud se anulará.',
    ],
    button: 'Cambiar mi contraseña',
  },
  de: {
    subject: 'Adressänderung für Ihr Captivia-Konto angefordert',
    title: 'Eine Adressänderung wurde angefordert',
    lines: (to) => [
      `Ihr Captivia-Konto soll auf die Adresse ${to} umgestellt werden. Die bisherige Adresse gilt, bis die neue bestätigt ist.`,
      'Wenn Sie das waren, ist hier nichts zu tun. Wenn nicht, ändern Sie Ihr Passwort: Die Anfrage wird dann verworfen.',
    ],
    button: 'Passwort ändern',
  },
  it: {
    subject: 'Cambio di indirizzo richiesto per il tuo account Captivia',
    title: 'È stato richiesto un cambio di indirizzo',
    lines: (to) => [
      `Il tuo account Captivia passerà all’indirizzo ${to}. Quello attuale resta valido finché il nuovo non è confermato.`,
      'Se sei stato tu, qui non c’è nulla da fare. Altrimenti cambia la password: la richiesta sarà annullata.',
    ],
    button: 'Cambia la password',
  },
  pt: {
    subject: 'Alteração de endereço pedida para a sua conta Captivia',
    title: 'Foi pedida uma alteração de endereço',
    lines: (to) => [
      `A sua conta Captivia vai passar para o endereço ${to}. O atual mantém-se até o novo ser confirmado.`,
      'Se foi você, não precisa de fazer nada aqui. Caso contrário, altere a sua palavra-passe: o pedido será anulado.',
    ],
    button: 'Alterar a palavra-passe',
  },
};

/** Avis envoyé à l'adresse ACTUELLE quand un changement est demandé. */
export function renderEmailChangeRequested(
  locale: string | null | undefined,
  newEmail: string,
): RenderedMail {
  return notice(
    locale,
    CHANGE_REQUESTED,
    maskEmail(newEmail),
    '/forgot-password',
  );
}

const CHANGE_DONE: Copy<NoticeCopy> = {
  fr: {
    subject: 'L’adresse de votre compte Captivia a changé',
    title: 'Votre compte a une nouvelle adresse',
    lines: (to) => [
      `Votre compte Captivia utilise maintenant l’adresse ${to}. Connectez-vous avec elle ; vos rappels par e-mail y arriveront aussi.`,
      'L’adresse qui reçoit ce message ne permet plus de se connecter à ce compte.',
    ],
  },
  en: {
    subject: 'Your Captivia account address has changed',
    title: 'Your account has a new address',
    lines: (to) => [
      `Your Captivia account now uses ${to}. Log in with it; your email reminders will go there too.`,
      'The address receiving this message can no longer be used to log in to that account.',
    ],
  },
  es: {
    subject: 'La dirección de tu cuenta de Captivia ha cambiado',
    title: 'Tu cuenta tiene una nueva dirección',
    lines: (to) => [
      `Tu cuenta de Captivia usa ahora la dirección ${to}. Inicia sesión con ella; tus recordatorios por correo también llegarán ahí.`,
      'La dirección que recibe este mensaje ya no sirve para iniciar sesión en esa cuenta.',
    ],
  },
  de: {
    subject: 'Die Adresse Ihres Captivia-Kontos wurde geändert',
    title: 'Ihr Konto hat eine neue Adresse',
    lines: (to) => [
      `Ihr Captivia-Konto verwendet jetzt die Adresse ${to}. Melden Sie sich damit an; auch Ihre E-Mail-Erinnerungen gehen dorthin.`,
      'Mit der Adresse, die diese Nachricht erhält, ist keine Anmeldung bei diesem Konto mehr möglich.',
    ],
  },
  it: {
    subject: 'L’indirizzo del tuo account Captivia è cambiato',
    title: 'Il tuo account ha un nuovo indirizzo',
    lines: (to) => [
      `Il tuo account Captivia ora usa l’indirizzo ${to}. Accedi con quello; anche i promemoria via e-mail arriveranno lì.`,
      'L’indirizzo che riceve questo messaggio non permette più di accedere a quell’account.',
    ],
  },
  pt: {
    subject: 'O endereço da sua conta Captivia mudou',
    title: 'A sua conta tem um novo endereço',
    lines: (to) => [
      `A sua conta Captivia usa agora o endereço ${to}. Inicie sessão com ele; os lembretes por e-mail também chegarão aí.`,
      'O endereço que recebe esta mensagem já não permite iniciar sessão nessa conta.',
    ],
  },
};

/** Avis envoyé à l'ANCIENNE adresse une fois la nouvelle confirmée. */
export function renderEmailChanged(
  locale: string | null | undefined,
  newEmail: string,
): RenderedMail {
  return notice(locale, CHANGE_DONE, maskEmail(newEmail));
}

const ADDRESS_TAKEN: Copy<NoticeCopy> = {
  fr: {
    subject: 'Cette adresse a déjà un compte Captivia',
    title: 'Cette adresse a déjà un compte',
    lines: () => [
      'Une demande a été faite pour utiliser cette adresse sur un autre compte Captivia. Comme elle a déjà le sien, rien n’a changé.',
      'Si la demande vient de vous, connectez-vous à ce compte avec cette adresse.',
    ],
    button: 'Se connecter',
  },
  en: {
    subject: 'This address already has a Captivia account',
    title: 'This address already has an account',
    lines: () => [
      'Someone asked to use this address on another Captivia account. As it already has its own, nothing has changed.',
      'If it was you, log in to that account with this address.',
    ],
    button: 'Log in',
  },
  es: {
    subject: 'Esta dirección ya tiene una cuenta de Captivia',
    title: 'Esta dirección ya tiene una cuenta',
    lines: () => [
      'Se ha pedido usar esta dirección en otra cuenta de Captivia. Como ya tiene la suya, no ha cambiado nada.',
      'Si has sido tú, inicia sesión en esa cuenta con esta dirección.',
    ],
    button: 'Iniciar sesión',
  },
  de: {
    subject: 'Diese Adresse hat bereits ein Captivia-Konto',
    title: 'Diese Adresse hat bereits ein Konto',
    lines: () => [
      'Diese Adresse sollte für ein anderes Captivia-Konto verwendet werden. Da sie bereits ein eigenes hat, wurde nichts geändert.',
      'Wenn Sie das waren, melden Sie sich mit dieser Adresse bei Ihrem Konto an.',
    ],
    button: 'Anmelden',
  },
  it: {
    subject: 'Questo indirizzo ha già un account Captivia',
    title: 'Questo indirizzo ha già un account',
    lines: () => [
      'È stato chiesto di usare questo indirizzo su un altro account Captivia. Poiché ne ha già uno, non è cambiato nulla.',
      'Se sei stato tu, accedi a quell’account con questo indirizzo.',
    ],
    button: 'Accedi',
  },
  pt: {
    subject: 'Este endereço já tem uma conta Captivia',
    title: 'Este endereço já tem uma conta',
    lines: () => [
      'Foi pedido para usar este endereço noutra conta Captivia. Como já tem a sua, nada mudou.',
      'Se foi você, inicie sessão nessa conta com este endereço.',
    ],
    button: 'Iniciar sessão',
  },
};

/** Changement demandé vers une adresse qui a déjà un compte : seul son titulaire l'apprend. */
export function renderEmailAlreadyUsed(
  locale: string | null | undefined,
): RenderedMail {
  return notice(locale, ADDRESS_TAKEN, '', '/login');
}

const PASSWORD_CHANGED: Copy<NoticeCopy> = {
  fr: {
    subject: 'Votre mot de passe Captivia a été modifié',
    title: 'Votre mot de passe a été modifié',
    lines: (when) => [
      `Le mot de passe de votre compte a été modifié le ${when}. Les autres appareils ont été déconnectés.`,
      'Si c’est vous, vous n’avez rien à faire. Sinon, choisissez tout de suite un nouveau mot de passe.',
    ],
    button: 'Ce n’était pas moi',
  },
  en: {
    subject: 'Your Captivia password was changed',
    title: 'Your password was changed',
    lines: (when) => [
      `Your account password was changed on ${when}. Other devices have been logged out.`,
      'If this was you, there is nothing to do. If not, choose a new password right away.',
    ],
    button: 'This wasn’t me',
  },
  es: {
    subject: 'Se ha cambiado tu contraseña de Captivia',
    title: 'Se ha cambiado tu contraseña',
    lines: (when) => [
      `La contraseña de tu cuenta se cambió el ${when}. Se ha cerrado la sesión en los demás dispositivos.`,
      'Si has sido tú, no tienes que hacer nada. Si no, elige una nueva contraseña ahora mismo.',
    ],
    button: 'No he sido yo',
  },
  de: {
    subject: 'Ihr Captivia-Passwort wurde geändert',
    title: 'Ihr Passwort wurde geändert',
    lines: (when) => [
      `Das Passwort Ihres Kontos wurde am ${when} geändert. Alle anderen Geräte wurden abgemeldet.`,
      'Wenn Sie das waren, ist nichts zu tun. Wenn nicht, wählen Sie sofort ein neues Passwort.',
    ],
    button: 'Das war ich nicht',
  },
  it: {
    subject: 'La tua password Captivia è stata modificata',
    title: 'La tua password è stata modificata',
    lines: (when) => [
      `La password del tuo account è stata modificata il ${when}. Gli altri dispositivi sono stati disconnessi.`,
      'Se sei stato tu, non c’è nulla da fare. Altrimenti scegli subito una nuova password.',
    ],
    button: 'Non sono stato io',
  },
  pt: {
    subject: 'A sua palavra-passe Captivia foi alterada',
    title: 'A sua palavra-passe foi alterada',
    lines: (when) => [
      `A palavra-passe da sua conta foi alterada em ${when}. A sessão foi terminada nos outros dispositivos.`,
      'Se foi você, não precisa de fazer nada. Caso contrário, escolha já uma nova palavra-passe.',
    ],
    button: 'Não fui eu',
  },
};

/** Avis après un changement ou une réinitialisation du mot de passe (aucun jeton dans le lien). */
export function renderPasswordChanged(
  locale: string | null | undefined,
  at: Date,
  timezone: string,
): RenderedMail {
  return notice(
    locale,
    PASSWORD_CHANGED,
    formatLocalDateTime(at, timezone, resolveMailLocale(locale)),
    '/forgot-password',
  );
}

const ACCOUNT_DELETED: Copy<{
  subject: string;
  title: string;
  done: (when: string) => string;
  store: string;
  footer: string;
}> = {
  fr: {
    subject: 'Votre compte Captivia est supprimé',
    title: 'Votre compte est supprimé',
    done: (when) =>
      `Votre compte Captivia, vos animaux et leurs carnets ont été supprimés le ${when}. Cette suppression est définitive.`,
    store:
      'Votre abonnement a été souscrit dans une boutique d’applications : il continue d’être facturé tant que vous ne l’avez pas résilié dans l’App Store ou sur Google Play.',
    footer: 'C’est le dernier e-mail que nous vous envoyons.',
  },
  en: {
    subject: 'Your Captivia account has been deleted',
    title: 'Your account has been deleted',
    done: (when) =>
      `Your Captivia account, your animals and their health records were deleted on ${when}. This cannot be undone.`,
    store:
      'Your subscription was taken out in an app store: it keeps being billed until you cancel it in the App Store or on Google Play.',
    footer: 'This is the last email we will send you.',
  },
  es: {
    subject: 'Tu cuenta de Captivia se ha eliminado',
    title: 'Tu cuenta se ha eliminado',
    done: (when) =>
      `Tu cuenta de Captivia, tus animales y sus cartillas se eliminaron el ${when}. Es definitivo.`,
    store:
      'Contrataste tu suscripción en una tienda de aplicaciones: se seguirá cobrando hasta que la canceles en el App Store o en Google Play.',
    footer: 'Este es el último correo que te enviamos.',
  },
  de: {
    subject: 'Ihr Captivia-Konto wurde gelöscht',
    title: 'Ihr Konto wurde gelöscht',
    done: (when) =>
      `Ihr Captivia-Konto, Ihre Tiere und deren Gesundheitshefte wurden am ${when} gelöscht. Das lässt sich nicht rückgängig machen.`,
    store:
      'Ihr Abonnement wurde in einem App-Store abgeschlossen: Es wird weiter berechnet, bis Sie es im App Store oder bei Google Play kündigen.',
    footer: 'Dies ist die letzte E-Mail, die Sie von uns erhalten.',
  },
  it: {
    subject: 'Il tuo account Captivia è stato eliminato',
    title: 'Il tuo account è stato eliminato',
    done: (when) =>
      `Il tuo account Captivia, i tuoi animali e i loro libretti sono stati eliminati il ${when}. L’eliminazione è definitiva.`,
    store:
      'Hai sottoscritto l’abbonamento in uno store di app: continuerà a essere addebitato finché non lo disdici nell’App Store o su Google Play.',
    footer: 'Questa è l’ultima e-mail che ti inviamo.',
  },
  pt: {
    subject: 'A sua conta Captivia foi eliminada',
    title: 'A sua conta foi eliminada',
    done: (when) =>
      `A sua conta Captivia, os seus animais e os respetivos boletins foram eliminados em ${when}. A eliminação é definitiva.`,
    store:
      'A sua subscrição foi feita numa loja de aplicações: continua a ser cobrada até a cancelar na App Store ou no Google Play.',
    footer: 'Este é o último e-mail que lhe enviamos.',
  },
};

/** Confirmation de suppression, envoyée à l'adresse lue avant l'effacement. */
export function renderAccountDeleted(
  locale: string | null | undefined,
  at: Date,
  timezone: string,
  storeSubscription: boolean,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  const t = ACCOUNT_DELETED[lang];
  return renderMail({
    lang,
    subject: t.subject,
    title: t.title,
    paragraphs: [
      t.done(formatLocalDateTime(at, timezone, lang)),
      ...(storeSubscription ? [t.store] : []),
    ],
    footer: t.footer,
  });
}

const SUBSCRIPTION_ENDED: Copy<NoticeCopy> = {
  fr: {
    subject: 'Votre abonnement Captivia Premium a pris fin',
    title: 'Votre abonnement a pris fin',
    lines: (when) => [
      `Premium s’est arrêté le ${when}. Tous vos animaux, leurs carnets et leurs rappels restent là, et vous pouvez continuer à y noter les soins.`,
      'Vos projets d’habitat et votre suivi de reproduction se lisent, s’exportent et se suppriment toujours, mais ne se modifient plus. La page permanente de vos animaux et son QR code ne répondent plus. Pour ajouter un animal, il faut de nouveau Premium.',
      'Si vous vous réabonnez, tout reprend où vous l’avez laissé.',
    ],
    button: 'Voir mon abonnement',
  },
  en: {
    subject: 'Your Captivia Premium subscription has ended',
    title: 'Your subscription has ended',
    lines: (when) => [
      `Premium ended on ${when}. All your animals, their health records and their reminders are still there, and you can keep logging care.`,
      'You can still read, export and delete your habitat projects and breeding records, but no longer edit them. Your animals’ permanent pages and their QR codes no longer respond. Adding an animal requires Premium again.',
      'If you subscribe again, everything picks up where you left it.',
    ],
    button: 'See my subscription',
  },
  es: {
    subject: 'Tu suscripción a Captivia Premium ha terminado',
    title: 'Tu suscripción ha terminado',
    lines: (when) => [
      `Premium terminó el ${when}. Todos tus animales, sus cartillas y sus recordatorios siguen ahí, y puedes seguir anotando los cuidados.`,
      'Tus proyectos de hábitat y tu seguimiento de la reproducción se pueden leer, exportar y eliminar, pero ya no modificar. La página permanente de tus animales y su código QR ya no responden. Para añadir un animal hace falta Premium de nuevo.',
      'Si vuelves a suscribirte, todo sigue donde lo dejaste.',
    ],
    button: 'Ver mi suscripción',
  },
  de: {
    subject: 'Ihr Captivia-Premium-Abonnement ist beendet',
    title: 'Ihr Abonnement ist beendet',
    lines: (when) => [
      `Premium endete am ${when}. Alle Ihre Tiere, ihre Gesundheitshefte und Erinnerungen sind weiterhin da, und Sie können die Pflege weiter eintragen.`,
      'Ihre Habitat-Projekte und Ihre Zuchtdokumentation können Sie weiterhin lesen, exportieren und löschen, aber nicht mehr ändern. Die dauerhafte Seite Ihrer Tiere und ihr QR-Code antworten nicht mehr. Um ein Tier hinzuzufügen, brauchen Sie wieder Premium.',
      'Wenn Sie erneut abonnieren, geht alles dort weiter, wo Sie aufgehört haben.',
    ],
    button: 'Mein Abonnement ansehen',
  },
  it: {
    subject: 'Il tuo abbonamento Captivia Premium è terminato',
    title: 'Il tuo abbonamento è terminato',
    lines: (when) => [
      `Premium è terminato il ${when}. Tutti i tuoi animali, i loro libretti e i loro promemoria sono ancora lì, e puoi continuare ad annotare le cure.`,
      'I tuoi progetti di habitat e il registro della riproduzione si possono leggere, esportare ed eliminare, ma non più modificare. La pagina permanente dei tuoi animali e il suo codice QR non rispondono più. Per aggiungere un animale serve di nuovo Premium.',
      'Se ti abboni di nuovo, tutto riprende da dove l’avevi lasciato.',
    ],
    button: 'Vedi il mio abbonamento',
  },
  pt: {
    subject: 'A sua subscrição Captivia Premium terminou',
    title: 'A sua subscrição terminou',
    lines: (when) => [
      `O Premium terminou em ${when}. Todos os seus animais, os respetivos boletins e lembretes continuam disponíveis, e pode continuar a registar os cuidados.`,
      'Os seus projetos de habitat e o registo de reprodução podem ser lidos, exportados e eliminados, mas já não alterados. A página permanente dos seus animais e o respetivo código QR deixaram de responder. Para adicionar um animal é novamente necessário o Premium.',
      'Se voltar a subscrever, tudo continua onde ficou.',
    ],
    button: 'Ver a minha subscrição',
  },
};

/** Fin de l'abonnement : ce qui reste, ce qui s'arrête, ce qui revient. */
export function renderSubscriptionEnded(
  locale: string | null | undefined,
  at: Date,
  timezone: string,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  return notice(
    locale,
    SUBSCRIPTION_ENDED,
    formatIn(at, timezone, lang, { dateStyle: 'long' }),
    '/parametres/abonnement',
  );
}

const PAYMENT_PROBLEM: Copy<NoticeCopy> = {
  fr: {
    subject: 'Captivia Premium\u00a0: votre paiement n’est pas passé',
    title: 'Votre paiement n’est pas passé',
    lines: () => [
      'La boutique d’applications n’a pas pu renouveler votre abonnement Premium. Elle va réessayer\u00a0: vérifiez votre moyen de paiement.',
      'Si le paiement échoue encore, Premium s’arrêtera. Vos animaux et leurs carnets, eux, resteront.',
    ],
    button: 'Vérifier mon moyen de paiement',
  },
  en: {
    subject: 'Captivia Premium: your payment did not go through',
    title: 'Your payment did not go through',
    lines: () => [
      'The app store could not renew your Premium subscription. It will try again: check your payment method.',
      'If the payment keeps failing, Premium will end. Your animals and their health records will stay.',
    ],
    button: 'Check my payment method',
  },
  es: {
    subject: 'Captivia Premium: tu pago no se ha realizado',
    title: 'Tu pago no se ha realizado',
    lines: () => [
      'La tienda de aplicaciones no ha podido renovar tu suscripción Premium. Lo volverá a intentar: comprueba tu método de pago.',
      'Si el pago sigue fallando, Premium terminará. Tus animales y sus cartillas se conservarán.',
    ],
    button: 'Comprobar mi método de pago',
  },
  de: {
    subject: 'Captivia Premium: Ihre Zahlung ist fehlgeschlagen',
    title: 'Ihre Zahlung ist fehlgeschlagen',
    lines: () => [
      'Der App-Store konnte Ihr Premium-Abonnement nicht verlängern. Er versucht es erneut: Prüfen Sie Ihre Zahlungsmethode.',
      'Schlägt die Zahlung weiter fehl, endet Premium. Ihre Tiere und deren Gesundheitshefte bleiben erhalten.',
    ],
    button: 'Zahlungsmethode prüfen',
  },
  it: {
    subject: 'Captivia Premium: il pagamento non è andato a buon fine',
    title: 'Il pagamento non è andato a buon fine',
    lines: () => [
      'Lo store non è riuscito a rinnovare il tuo abbonamento Premium. Riproverà: controlla il tuo metodo di pagamento.',
      'Se il pagamento continua a non riuscire, Premium terminerà. I tuoi animali e i loro libretti resteranno.',
    ],
    button: 'Controlla il metodo di pagamento',
  },
  pt: {
    subject: 'Captivia Premium: o seu pagamento não foi efetuado',
    title: 'O seu pagamento não foi efetuado',
    lines: () => [
      'A loja de aplicações não conseguiu renovar a sua subscrição Premium. Vai tentar novamente: verifique o seu método de pagamento.',
      'Se o pagamento continuar a falhar, o Premium terminará. Os seus animais e os respetivos boletins serão conservados.',
    ],
    button: 'Verificar o meu método de pagamento',
  },
};

/** Renouvellement refusé. `manageUrl` : page du store où changer de moyen de paiement. */
export function renderPaymentProblem(
  locale: string | null | undefined,
  manageUrl: string | null,
): RenderedMail {
  return notice(
    locale,
    PAYMENT_PROBLEM,
    '',
    manageUrl ?? '/parametres/abonnement',
  );
}

const REMINDER: Copy<{
  subject: (what: string, time: string) => string;
  what: (label: string, animal?: string) => string;
  line: (time: string) => string;
  open: string;
  footer: string;
}> = {
  fr: {
    subject: (what, time) => `Rappel\u00a0: ${what}, ${time}`,
    what: (label, animal) => (animal ? `${label} pour ${animal}` : label),
    line: (time) => `C’est prévu à ${time}.`,
    open: 'Ouvrir l’agenda',
    footer:
      'Vous recevez cet e-mail parce que les rappels par e-mail sont activés. Vous pouvez les couper dans Paramètres, Notifications.',
  },
  en: {
    subject: (what, time) => `Reminder: ${what}, ${time}`,
    what: (label, animal) => (animal ? `${label} for ${animal}` : label),
    line: (time) => `Planned for ${time}.`,
    open: 'Open the care agenda',
    footer:
      'You are receiving this email because email reminders are on. You can turn them off in Settings, Notifications.',
  },
  es: {
    subject: (what, time) => `Recordatorio: ${what}, ${time}`,
    what: (label, animal) => (animal ? `${label} para ${animal}` : label),
    line: (time) => `Está previsto a las ${time}.`,
    open: 'Abrir la agenda',
    footer:
      'Recibes este correo porque los recordatorios por correo están activados. Puedes desactivarlos en Ajustes, Notificaciones.',
  },
  de: {
    subject: (what, time) => `Erinnerung: ${what}, ${time}`,
    what: (label, animal) => (animal ? `${label} für ${animal}` : label),
    line: (time) => `Geplant für ${time} Uhr.`,
    open: 'Pflegekalender öffnen',
    footer:
      'Sie erhalten diese E-Mail, weil E-Mail-Erinnerungen eingeschaltet sind. Ausschalten können Sie sie unter Einstellungen, Benachrichtigungen.',
  },
  it: {
    subject: (what, time) => `Promemoria: ${what}, ${time}`,
    what: (label, animal) => (animal ? `${label} per ${animal}` : label),
    line: (time) => `È previsto alle ${time}.`,
    open: 'Apri l’agenda',
    footer:
      'Ricevi questa e-mail perché i promemoria via e-mail sono attivi. Puoi disattivarli in Impostazioni, Notifiche.',
  },
  pt: {
    subject: (what, time) => `Lembrete: ${what}, ${time}`,
    what: (label, animal) => (animal ? `${label} para ${animal}` : label),
    line: (time) => `Está previsto para as ${time}.`,
    open: 'Abrir a agenda',
    footer:
      'Recebe este e-mail porque os lembretes por e-mail estão ativos. Pode desativá-los em Definições, Notificações.',
  },
};

/** Le planificateur passe l'accueil du site : on ouvre plutôt l'agenda, dans la langue du compte. */
function reminderUrl(
  appUrl: string | null | undefined,
  lang: MailLocale,
): string | null {
  const url = appUrl?.trim().replace(/\/+$/, '');
  if (!url) return null;
  return url === frontendBaseUrl() ? localizedUrl('/agenda', lang) : url;
}

export function renderCareReminder(
  locale: string | null | undefined,
  data: CareReminderData,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  const t = REMINDER[lang];
  const label = oneLine(data.label || '', 120);
  const animal = data.animalName ? oneLine(data.animalName, 80) : undefined;
  const time = formatLocalTime(data.scheduledAt, data.timezone, lang);
  const what = t.what(label, animal);
  const url = reminderUrl(data.appUrl, lang);
  return renderMail({
    lang,
    subject: t.subject(what, time),
    title: what,
    paragraphs: [t.line(time)],
    ...(url ? { action: { label: t.open, url } } : {}),
    footer: t.footer,
  });
}

const TEST_MAIL: Copy<{ subject: string; title: string; line: string }> = {
  fr: {
    subject: 'Essai de vos rappels Captivia',
    title: 'Vos rappels arrivent ici',
    line: 'Cet essai est bien parvenu à votre adresse. Vos prochains rappels de soins suivront le même chemin.',
  },
  en: {
    subject: 'Test of your Captivia reminders',
    title: 'Your reminders arrive here',
    line: 'This test reached your address. Your next care reminders will arrive the same way.',
  },
  es: {
    subject: 'Prueba de tus recordatorios de Captivia',
    title: 'Tus recordatorios llegan aquí',
    line: 'Esta prueba ha llegado a tu dirección. Tus próximos recordatorios llegarán igual.',
  },
  de: {
    subject: 'Test Ihrer Captivia-Erinnerungen',
    title: 'Ihre Erinnerungen kommen hier an',
    line: 'Dieser Test hat Ihre Adresse erreicht. Ihre nächsten Pflege-Erinnerungen kommen auf demselben Weg.',
  },
  it: {
    subject: 'Prova dei tuoi promemoria Captivia',
    title: 'I tuoi promemoria arrivano qui',
    line: 'Questa prova è arrivata al tuo indirizzo. I prossimi promemoria seguiranno la stessa strada.',
  },
  pt: {
    subject: 'Teste dos seus lembretes Captivia',
    title: 'Os seus lembretes chegam aqui',
    line: 'Este teste chegou ao seu endereço. Os próximos lembretes de cuidados chegarão da mesma forma.',
  },
};

/** Essai demandé depuis les réglages de notification. */
export function renderTestReminder(
  locale: string | null | undefined,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  const t = TEST_MAIL[lang];
  return renderMail({
    lang,
    subject: t.subject,
    title: t.title,
    paragraphs: [t.line],
    footer: REMINDER[lang].footer,
  });
}
