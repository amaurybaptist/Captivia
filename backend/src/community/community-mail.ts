import {
  CommunityModerationActionType,
  CommunityModerationTarget,
  CommunityReason,
} from '@prisma/client';
import { RenderedMail, escapeHtml } from '../mail/mail.templates';

/**
 * E-mails de la communauté dans les six langues de l'application : décision de modération et réponse
 * à un recours (DSA art. 17 et 20), suite donnée à un signalement (art. 16(5)), alerte aux
 * opérateurs. Chaque phrase est écrite en entier par langue : aucun accord calculé.
 */
export type CommunityLocale = 'fr' | 'en' | 'de' | 'es' | 'it' | 'pt';

const LOCALES: readonly CommunityLocale[] = [
  'fr',
  'en',
  'de',
  'es',
  'it',
  'pt',
];

/** `fr`, `fr-FR`, `PT_br` → langue prise en charge ; inconnue ou absente → `en`. */
export function communityLocale(locale?: string | null): CommunityLocale {
  const base = (locale ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return LOCALES.find((l) => l === base) ?? 'en';
}

const DATE_LOCALE: Record<CommunityLocale, string> = {
  fr: 'fr-FR',
  en: 'en-GB',
  de: 'de-DE',
  es: 'es-ES',
  it: 'it-IT',
  pt: 'pt-PT',
};

function day(d: Date | null, lang: CommunityLocale): string | null {
  if (!d) return null;
  return d.toLocaleDateString(DATE_LOCALE[lang], {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const REASONS: Record<CommunityLocale, Record<CommunityReason, string>> = {
  fr: {
    SPAM: 'Spam ou publicité',
    HARASSMENT: 'Harcèlement ou intimidation',
    HATE: 'Discours haineux',
    VIOLENCE: 'Violence ou menace',
    ANIMAL_WELFARE: 'Maltraitance animale',
    ILLEGAL_TRADE: "Commerce illégal d'animaux ou d'espèces protégées",
    DANGEROUS_ADVICE: 'Conseil dangereux pour la santé des animaux',
    NUDITY: 'Contenu sexuel ou nudité',
    PERSONAL_DATA: 'Divulgation de données personnelles',
    IMPERSONATION: "Usurpation d'identité",
    OTHER: 'Autre manquement aux règles de la communauté',
  },
  en: {
    SPAM: 'Spam or advertising',
    HARASSMENT: 'Harassment or bullying',
    HATE: 'Hate speech',
    VIOLENCE: 'Violence or threats',
    ANIMAL_WELFARE: 'Animal cruelty',
    ILLEGAL_TRADE: 'Illegal trade in animals or protected species',
    DANGEROUS_ADVICE: 'Advice that endangers animal health',
    NUDITY: 'Sexual content or nudity',
    PERSONAL_DATA: 'Disclosure of personal data',
    IMPERSONATION: 'Impersonation',
    OTHER: 'Other breach of the community rules',
  },
  de: {
    SPAM: 'Spam oder Werbung',
    HARASSMENT: 'Belästigung oder Einschüchterung',
    HATE: 'Hassrede',
    VIOLENCE: 'Gewalt oder Drohung',
    ANIMAL_WELFARE: 'Tierquälerei',
    ILLEGAL_TRADE: 'Illegaler Handel mit Tieren oder geschützten Arten',
    DANGEROUS_ADVICE: 'Rat, der die Gesundheit von Tieren gefährdet',
    NUDITY: 'Sexuelle Inhalte oder Nacktheit',
    PERSONAL_DATA: 'Weitergabe personenbezogener Daten',
    IMPERSONATION: 'Identitätsmissbrauch',
    OTHER: 'Anderer Verstoß gegen die Community-Regeln',
  },
  es: {
    SPAM: 'Spam o publicidad',
    HARASSMENT: 'Acoso o intimidación',
    HATE: 'Discurso de odio',
    VIOLENCE: 'Violencia o amenaza',
    ANIMAL_WELFARE: 'Maltrato animal',
    ILLEGAL_TRADE: 'Comercio ilegal de animales o de especies protegidas',
    DANGEROUS_ADVICE: 'Consejo peligroso para la salud de los animales',
    NUDITY: 'Contenido sexual o desnudos',
    PERSONAL_DATA: 'Divulgación de datos personales',
    IMPERSONATION: 'Suplantación de identidad',
    OTHER: 'Otro incumplimiento de las normas de la comunidad',
  },
  it: {
    SPAM: 'Spam o pubblicità',
    HARASSMENT: 'Molestie o intimidazioni',
    HATE: "Incitamento all'odio",
    VIOLENCE: 'Violenza o minacce',
    ANIMAL_WELFARE: 'Maltrattamento di animali',
    ILLEGAL_TRADE: 'Commercio illegale di animali o di specie protette',
    DANGEROUS_ADVICE: 'Consiglio pericoloso per la salute degli animali',
    NUDITY: 'Contenuti sessuali o nudità',
    PERSONAL_DATA: 'Diffusione di dati personali',
    IMPERSONATION: "Furto d'identità",
    OTHER: 'Altra violazione delle regole della community',
  },
  pt: {
    SPAM: 'Spam ou publicidade',
    HARASSMENT: 'Assédio ou intimidação',
    HATE: 'Discurso de ódio',
    VIOLENCE: 'Violência ou ameaça',
    ANIMAL_WELFARE: 'Maus-tratos a animais',
    ILLEGAL_TRADE: 'Comércio ilegal de animais ou de espécies protegidas',
    DANGEROUS_ADVICE: 'Conselho perigoso para a saúde dos animais',
    NUDITY: 'Conteúdo sexual ou nudez',
    PERSONAL_DATA: 'Divulgação de dados pessoais',
    IMPERSONATION: 'Usurpação de identidade',
    OTHER: 'Outra violação das regras da comunidade',
  },
};

export function reasonLabel(
  reason: CommunityReason | null,
  locale?: string | null,
): string | null {
  return reason ? REASONS[communityLocale(locale)][reason] : null;
}

/** Une décision défavorable ouvre droit au recours interne (DSA art. 20). */
export const APPEALABLE_ACTIONS: readonly CommunityModerationActionType[] = [
  'AUTO_HIDE',
  'HIDE',
  'DELETE',
  'SUSPEND',
];

/**
 * Exposé conservé en base pour un masquage automatique : le journal exige un texte, mais ni l'e-mail
 * ni l'application ne l'affichent (ils en donnent une version traduite). Le seuil n'y figure pas :
 * l'annoncer aiderait à le contourner.
 */
export const AUTO_HIDE_STATEMENT =
  'Automatic measure after several reports, pending review by a person.';

type ContentSentence = Record<'POST' | 'COMMENT', string>;

interface DecisionTexts {
  subject: string;
  appealSubject: string;
  hello: string;
  autoHide: ContentSentence;
  hide: ContentSentence;
  delete: ContentSentence;
  restore: ContentSentence;
  handleReset: string;
  avatarRemoved: string;
  handleRestored: string;
  dismiss: string;
  suspend: (until: string | null) => string;
  unsuspend: string;
  excerpt: string;
  reason: string;
  statement: string;
  autoStatement: string;
  automated: string;
  /** Contenu supprimé : il ne peut pas revenir, même après un recours accueilli. */
  irreversible: string;
  republish: string;
  appeal: (deadline: string | null) => string;
  read: string;
  upheld: string;
  reversed: string;
  other: string;
  contact: (email: string) => string;
  sign: string;
  colon: string;
}

const DECISION: Record<CommunityLocale, DecisionTexts> = {
  fr: {
    subject: 'Captivia : décision de modération',
    appealSubject: 'Captivia : réponse à votre recours',
    hello: 'Bonjour,',
    autoHide: {
      POST: "Votre publication a été masquée automatiquement après plusieurs signalements, en attendant l'examen d'une personne de l'équipe.",
      COMMENT:
        "Votre réponse a été masquée automatiquement après plusieurs signalements, en attendant l'examen d'une personne de l'équipe.",
    },
    hide: {
      POST: "Votre publication a été masquée par l'équipe de modération.",
      COMMENT: "Votre réponse a été masquée par l'équipe de modération.",
    },
    delete: {
      POST: "Votre publication a été supprimée par l'équipe de modération.",
      COMMENT: "Votre réponse a été supprimée par l'équipe de modération.",
    },
    restore: {
      POST: 'Votre publication est de nouveau visible après examen.',
      COMMENT: 'Votre réponse est de nouveau visible après examen.',
    },
    handleReset:
      'Votre pseudo a été remplacé par un pseudo provisoire. Vous pouvez en choisir un autre depuis votre profil.',
    avatarRemoved:
      'Votre avatar a été retiré. Vous pouvez en choisir un autre depuis votre profil.',
    handleRestored: 'Votre pseudo vous est rendu après examen.',
    dismiss: 'Les signalements reçus ont été classés sans suite.',
    suspend: (until) =>
      `Vous ne pouvez plus publier ni répondre dans la communauté${until ? ` jusqu'au ${until}` : ''}. La lecture et les « j'aime » restent ouverts.`,
    unsuspend:
      'Votre suspension est levée : vous pouvez de nouveau publier et répondre.',
    excerpt: 'Contenu concerné',
    reason: 'Motif',
    statement: 'Explication',
    autoStatement:
      "Plusieurs membres ont signalé ce contenu. Il reste masqué jusqu'à ce qu'une personne l'examine.",
    automated:
      "Cette décision a été prise par un moyen automatisé, à partir du nombre de signalements. Une personne de l'équipe l'examine ensuite.",
    irreversible:
      'Un contenu supprimé ne peut pas être remis en ligne, même si votre recours aboutit.',
    republish: 'Vous pouvez le publier de nouveau.',
    appeal: (deadline) =>
      `Vous pouvez contester cette décision gratuitement depuis l'application${deadline ? ` jusqu'au ${deadline}` : ''} :`,
    read: 'Lire la décision',
    upheld: 'Après un nouvel examen, la décision est maintenue.',
    reversed: 'Après un nouvel examen, la décision est annulée.',
    other:
      'Vous pouvez aussi recourir à un organe de règlement extrajudiciaire des litiges certifié (règlement européen sur les services numériques, art. 21) ou saisir la juridiction compétente.',
    contact: (email) => `Point de contact : ${email}`,
    sign: "L'équipe Captivia",
    colon: ' :',
  },
  en: {
    subject: 'Captivia: moderation decision',
    appealSubject: 'Captivia: response to your appeal',
    hello: 'Hello,',
    autoHide: {
      POST: 'Your post was hidden automatically after several reports, pending review by a person on the team.',
      COMMENT:
        'Your reply was hidden automatically after several reports, pending review by a person on the team.',
    },
    hide: {
      POST: 'Your post was hidden by the moderation team.',
      COMMENT: 'Your reply was hidden by the moderation team.',
    },
    delete: {
      POST: 'Your post was deleted by the moderation team.',
      COMMENT: 'Your reply was deleted by the moderation team.',
    },
    restore: {
      POST: 'Your post is visible again after review.',
      COMMENT: 'Your reply is visible again after review.',
    },
    handleReset:
      'Your username was replaced with a temporary one. You can choose another from your profile.',
    avatarRemoved:
      'Your avatar was removed. You can choose another from your profile.',
    handleRestored: 'Your username has been given back to you after review.',
    dismiss: 'The reports we received were closed without action.',
    suspend: (until) =>
      `You can no longer post or reply in the community${until ? ` until ${until}` : ''}. Reading and liking remain open.`,
    unsuspend: 'Your suspension has been lifted: you can post and reply again.',
    excerpt: 'Content concerned',
    reason: 'Reason',
    statement: 'Explanation',
    autoStatement:
      'Several members reported this content. It stays hidden until a person reviews it.',
    automated:
      'This decision was taken by automated means, based on the number of reports. A person on the team then reviews it.',
    irreversible:
      'Deleted content cannot be put back online, even if your appeal succeeds.',
    republish: 'You can post it again.',
    appeal: (deadline) =>
      `You can appeal this decision free of charge from the app${deadline ? ` until ${deadline}` : ''}:`,
    read: 'Read the decision',
    upheld: 'After a new review, the decision is upheld.',
    reversed: 'After a new review, the decision is reversed.',
    other:
      'You may also use a certified out-of-court dispute settlement body (EU Digital Services Act, art. 21) or bring the matter before the competent court.',
    contact: (email) => `Point of contact: ${email}`,
    sign: 'The Captivia team',
    colon: ':',
  },
  de: {
    subject: 'Captivia: Moderationsentscheidung',
    appealSubject: 'Captivia: Antwort auf Ihren Widerspruch',
    hello: 'Guten Tag,',
    autoHide: {
      POST: 'Ihr Beitrag wurde nach mehreren Meldungen automatisch ausgeblendet, bis eine Person aus dem Team ihn prüft.',
      COMMENT:
        'Ihre Antwort wurde nach mehreren Meldungen automatisch ausgeblendet, bis eine Person aus dem Team sie prüft.',
    },
    hide: {
      POST: 'Ihr Beitrag wurde vom Moderationsteam ausgeblendet.',
      COMMENT: 'Ihre Antwort wurde vom Moderationsteam ausgeblendet.',
    },
    delete: {
      POST: 'Ihr Beitrag wurde vom Moderationsteam gelöscht.',
      COMMENT: 'Ihre Antwort wurde vom Moderationsteam gelöscht.',
    },
    restore: {
      POST: 'Ihr Beitrag ist nach der Prüfung wieder sichtbar.',
      COMMENT: 'Ihre Antwort ist nach der Prüfung wieder sichtbar.',
    },
    handleReset:
      'Ihr Benutzername wurde durch einen vorläufigen ersetzt. In Ihrem Profil können Sie einen anderen wählen.',
    avatarRemoved:
      'Ihr Avatar wurde entfernt. In Ihrem Profil können Sie einen anderen wählen.',
    handleRestored:
      'Sie haben Ihren Benutzernamen nach der Prüfung zurückerhalten.',
    dismiss: 'Die eingegangenen Meldungen wurden ohne Maßnahme geschlossen.',
    suspend: (until) =>
      `Sie können in der Community${until ? ` bis zum ${until}` : ''} weder posten noch antworten. Lesen und „Gefällt mir“ bleiben möglich.`,
    unsuspend:
      'Ihre Aussetzung ist aufgehoben: Sie können wieder posten und antworten.',
    excerpt: 'Betroffener Inhalt',
    reason: 'Grund',
    statement: 'Begründung',
    autoStatement:
      'Mehrere Mitglieder haben diesen Inhalt gemeldet. Er bleibt ausgeblendet, bis eine Person ihn prüft.',
    automated:
      'Diese Entscheidung wurde automatisiert anhand der Anzahl der Meldungen getroffen. Anschließend prüft sie eine Person aus dem Team.',
    irreversible:
      'Gelöschte Inhalte können nicht wieder online gestellt werden, auch wenn Ihr Widerspruch Erfolg hat.',
    republish: 'Sie können den Inhalt erneut veröffentlichen.',
    appeal: (deadline) =>
      `Sie können dieser Entscheidung in der App${deadline ? ` bis zum ${deadline}` : ''} kostenlos widersprechen:`,
    read: 'Entscheidung lesen',
    upheld: 'Nach erneuter Prüfung bleibt die Entscheidung bestehen.',
    reversed: 'Nach erneuter Prüfung wird die Entscheidung aufgehoben.',
    other:
      'Sie können sich auch an eine zertifizierte außergerichtliche Streitbeilegungsstelle (Gesetz über digitale Dienste der EU, Art. 21) oder an das zuständige Gericht wenden.',
    contact: (email) => `Kontaktstelle: ${email}`,
    sign: 'Ihr Captivia-Team',
    colon: ':',
  },
  es: {
    subject: 'Captivia: decisión de moderación',
    appealSubject: 'Captivia: respuesta a tu recurso',
    hello: 'Hola:',
    autoHide: {
      POST: 'Tu publicación se ha ocultado automáticamente tras varias denuncias, a la espera de que la revise una persona del equipo.',
      COMMENT:
        'Tu respuesta se ha ocultado automáticamente tras varias denuncias, a la espera de que la revise una persona del equipo.',
    },
    hide: {
      POST: 'El equipo de moderación ha ocultado tu publicación.',
      COMMENT: 'El equipo de moderación ha ocultado tu respuesta.',
    },
    delete: {
      POST: 'El equipo de moderación ha eliminado tu publicación.',
      COMMENT: 'El equipo de moderación ha eliminado tu respuesta.',
    },
    restore: {
      POST: 'Tras la revisión, tu publicación vuelve a ser visible.',
      COMMENT: 'Tras la revisión, tu respuesta vuelve a ser visible.',
    },
    handleReset:
      'Tu nombre de usuario se ha sustituido por uno provisional. Puedes elegir otro desde tu perfil.',
    avatarRemoved:
      'Tu avatar se ha retirado. Puedes elegir otro desde tu perfil.',
    handleRestored: 'Tras la revisión, recuperas tu nombre de usuario.',
    dismiss: 'Las denuncias recibidas se han archivado sin medidas.',
    suspend: (until) =>
      `Ya no puedes publicar ni responder en la comunidad${until ? ` hasta el ${until}` : ''}. Puedes seguir leyendo y dando «me gusta».`,
    unsuspend:
      'Tu suspensión se ha levantado: puedes volver a publicar y responder.',
    excerpt: 'Contenido afectado',
    reason: 'Motivo',
    statement: 'Explicación',
    autoStatement:
      'Varios miembros han denunciado este contenido. Seguirá oculto hasta que lo revise una persona.',
    automated:
      'Esta decisión se ha tomado de forma automatizada, según el número de denuncias. Después la revisa una persona del equipo.',
    irreversible:
      'Un contenido eliminado no se puede recuperar, aunque tu recurso prospere.',
    republish: 'Puedes publicarlo de nuevo.',
    appeal: (deadline) =>
      `Puedes recurrir esta decisión gratis desde la aplicación${deadline ? ` hasta el ${deadline}` : ''}:`,
    read: 'Leer la decisión',
    upheld: 'Tras una nueva revisión, la decisión se mantiene.',
    reversed: 'Tras una nueva revisión, la decisión se anula.',
    other:
      'También puedes acudir a un órgano certificado de resolución extrajudicial de litigios (Reglamento europeo de Servicios Digitales, art. 21) o al tribunal competente.',
    contact: (email) => `Punto de contacto: ${email}`,
    sign: 'El equipo de Captivia',
    colon: ':',
  },
  it: {
    subject: 'Captivia: decisione di moderazione',
    appealSubject: 'Captivia: risposta al tuo ricorso',
    hello: 'Ciao,',
    autoHide: {
      POST: 'Il tuo post è stato nascosto automaticamente dopo diverse segnalazioni, in attesa della verifica di una persona del team.',
      COMMENT:
        'La tua risposta è stata nascosta automaticamente dopo diverse segnalazioni, in attesa della verifica di una persona del team.',
    },
    hide: {
      POST: 'Il tuo post è stato nascosto dal team di moderazione.',
      COMMENT: 'La tua risposta è stata nascosta dal team di moderazione.',
    },
    delete: {
      POST: 'Il tuo post è stato eliminato dal team di moderazione.',
      COMMENT: 'La tua risposta è stata eliminata dal team di moderazione.',
    },
    restore: {
      POST: 'Dopo la verifica, il tuo post è di nuovo visibile.',
      COMMENT: 'Dopo la verifica, la tua risposta è di nuovo visibile.',
    },
    handleReset:
      'Il tuo nome utente è stato sostituito con uno provvisorio. Puoi sceglierne un altro dal tuo profilo.',
    avatarRemoved:
      'Il tuo avatar è stato rimosso. Puoi sceglierne un altro dal tuo profilo.',
    handleRestored: 'Dopo la verifica, hai di nuovo il tuo nome utente.',
    dismiss: 'Le segnalazioni ricevute sono state chiuse senza seguito.',
    suspend: (until) =>
      `Non puoi più pubblicare né rispondere nella community${until ? ` fino al ${until}` : ''}. Puoi continuare a leggere e a mettere «mi piace».`,
    unsuspend:
      'La tua sospensione è stata revocata: puoi di nuovo pubblicare e rispondere.',
    excerpt: 'Contenuto interessato',
    reason: 'Motivo',
    statement: 'Spiegazione',
    autoStatement:
      'Diversi membri hanno segnalato questo contenuto. Resta nascosto finché una persona non lo verifica.',
    automated:
      'Questa decisione è stata presa in modo automatizzato, in base al numero di segnalazioni. In seguito la esamina una persona del team.',
    irreversible:
      'Un contenuto eliminato non può tornare online, anche se il tuo ricorso viene accolto.',
    republish: 'Puoi pubblicarlo di nuovo.',
    appeal: (deadline) =>
      `Puoi contestare questa decisione gratuitamente dall'app${deadline ? ` fino al ${deadline}` : ''}:`,
    read: 'Leggi la decisione',
    upheld: 'Dopo un nuovo esame, la decisione è confermata.',
    reversed: 'Dopo un nuovo esame, la decisione è annullata.',
    other:
      'Puoi anche rivolgerti a un organismo certificato di risoluzione extragiudiziale delle controversie (regolamento europeo sui servizi digitali, art. 21) o al tribunale competente.',
    contact: (email) => `Punto di contatto: ${email}`,
    sign: 'Il team Captivia',
    colon: ':',
  },
  pt: {
    subject: 'Captivia: decisão de moderação',
    appealSubject: 'Captivia: resposta ao seu recurso',
    hello: 'Olá,',
    autoHide: {
      POST: 'A sua publicação foi ocultada automaticamente após várias denúncias, até ser analisada por uma pessoa da equipa.',
      COMMENT:
        'A sua resposta foi ocultada automaticamente após várias denúncias, até ser analisada por uma pessoa da equipa.',
    },
    hide: {
      POST: 'A sua publicação foi ocultada pela equipa de moderação.',
      COMMENT: 'A sua resposta foi ocultada pela equipa de moderação.',
    },
    delete: {
      POST: 'A sua publicação foi apagada pela equipa de moderação.',
      COMMENT: 'A sua resposta foi apagada pela equipa de moderação.',
    },
    restore: {
      POST: 'Após análise, a sua publicação voltou a ficar visível.',
      COMMENT: 'Após análise, a sua resposta voltou a ficar visível.',
    },
    handleReset:
      'O seu nome de utilizador foi substituído por um provisório. Pode escolher outro no seu perfil.',
    avatarRemoved:
      'O seu avatar foi retirado. Pode escolher outro no seu perfil.',
    handleRestored: 'Após análise, o seu nome de utilizador foi-lhe devolvido.',
    dismiss: 'As denúncias recebidas foram arquivadas sem seguimento.',
    suspend: (until) =>
      `Já não pode publicar nem responder na comunidade${until ? ` até ${until}` : ''}. Pode continuar a ler e a gostar.`,
    unsuspend:
      'A sua suspensão foi levantada: pode voltar a publicar e a responder.',
    excerpt: 'Conteúdo em causa',
    reason: 'Motivo',
    statement: 'Explicação',
    autoStatement:
      'Vários membros denunciaram este conteúdo. Fica oculto até ser analisado por uma pessoa.',
    automated:
      'Esta decisão foi tomada de forma automatizada, com base no número de denúncias. Depois, é analisada por uma pessoa da equipa.',
    irreversible:
      'Um conteúdo apagado não pode voltar a ficar em linha, mesmo que o seu recurso seja aceite.',
    republish: 'Pode publicá-lo de novo.',
    appeal: (deadline) =>
      `Pode contestar esta decisão gratuitamente na aplicação${deadline ? ` até ${deadline}` : ''}:`,
    read: 'Ler a decisão',
    upheld: 'Após nova análise, a decisão mantém-se.',
    reversed: 'Após nova análise, a decisão é anulada.',
    other:
      'Também pode recorrer a um organismo certificado de resolução extrajudicial de litígios (Regulamento dos Serviços Digitais da UE, art. 21) ou ao tribunal competente.',
    contact: (email) => `Ponto de contacto: ${email}`,
    sign: 'A equipa Captivia',
    colon: ':',
  },
};

/** Gabarit commun : texte et HTML portent exactement les mêmes phrases. */
function render(
  lang: CommunityLocale,
  parts: {
    subject: string;
    hello: string;
    lines: string[];
    fields?: [string, string][];
    colon?: string;
    tail?: string[];
    link?: { url: string; label: string };
    notes?: string[];
    sign: string;
  },
): RenderedMail {
  const { fields = [], tail = [], notes = [], colon = ':', link } = parts;
  const block = (lines: string[]) => (lines.length ? ['', ...lines] : []);
  const text = [
    parts.hello,
    ...block(parts.lines),
    ...block(fields.map(([k, v]) => `${k}${colon} ${v}`)),
    ...block([...tail, ...(link ? [link.url] : [])]),
    ...block(notes),
    '',
    parts.sign,
  ].join('\n');
  const p = (l: string, style = '') =>
    `<p${style ? ` style="${style}"` : ''}>${escapeHtml(l)}</p>`;
  const html =
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head>` +
    `<body style="font-family:Arial,Helvetica,sans-serif;color:#1f2933;line-height:1.5">` +
    p(parts.hello) +
    parts.lines.map((l) => p(l)).join('') +
    (fields.length
      ? `<ul>${fields
          .map(
            ([k, v]) =>
              `<li><strong>${escapeHtml(k)}</strong>${colon} ${escapeHtml(v)}</li>`,
          )
          .join('')}</ul>`
      : '') +
    tail.map((l) => p(l)).join('') +
    (link
      ? `<p><a href="${escapeHtml(link.url)}">${escapeHtml(link.label)}</a></p>`
      : '') +
    notes.map((l) => p(l, 'color:#6b7280')).join('') +
    `<p>${escapeHtml(parts.sign)}</p>` +
    `<p style="color:#6b7280;font-size:12px">Captivia</p></body></html>`;
  return { subject: parts.subject, text, html };
}

/**
 * Notification d'une décision de modération à l'auteur (DSA art. 17 : exposé des motifs).
 * Contenu : décision, contenu visé (extrait), motif (liste fermée), explication de l'opérateur,
 * mention d'une décision automatisée, voies de recours (recours interne dans l'application,
 * règlement extrajudiciaire, juridiction) et point de contact.
 */
export interface ModerationMailData {
  action: CommunityModerationActionType;
  targetType: CommunityModerationTarget;
  reason: CommunityReason | null;
  statement: string;
  automated: boolean;
  excerpt: string | null;
  suspendedUntil: Date | null;
  /** Page de la décision (lecture et recours). */
  decisionUrl: string;
  appealDeadline: Date | null;
  contactEmail: string | null;
  /** Issue d'un recours (notification de la réponse au recours). */
  appealOutcome?: 'UPHELD' | 'REVERSED';
}

function decisionSentence(
  t: DecisionTexts,
  d: ModerationMailData,
  lang: CommunityLocale,
): string {
  if (d.action === 'SUSPEND') return t.suspend(day(d.suspendedUntil, lang));
  if (d.action === 'UNSUSPEND') return t.unsuspend;
  if (d.action === 'DISMISS') return t.dismiss;
  if (d.targetType === 'USER') {
    if (d.action === 'DELETE') return t.avatarRemoved;
    return d.action === 'RESTORE' ? t.handleRestored : t.handleReset;
  }
  const byAction = {
    AUTO_HIDE: t.autoHide,
    HIDE: t.hide,
    DELETE: t.delete,
    RESTORE: t.restore,
  }[d.action];
  return byAction[d.targetType];
}

export function renderModerationDecision(
  locale: string | null | undefined,
  d: ModerationMailData,
): RenderedMail {
  const lang = communityLocale(locale);
  const t = DECISION[lang];
  const outcome = d.appealOutcome;
  const auto = d.action === 'AUTO_HIDE';
  const appealable = !outcome && APPEALABLE_ACTIONS.includes(d.action);
  const deletedContent = d.action === 'DELETE' && d.targetType !== 'USER';

  const lines: string[] = [];
  if (outcome === 'UPHELD') lines.push(t.upheld);
  if (outcome === 'REVERSED') {
    lines.push(t.reversed);
    if (deletedContent) lines.push(`${t.irreversible} ${t.republish}`);
  } else {
    lines.push(decisionSentence(t, d, lang));
  }

  const fields: [string, string][] = [];
  if (d.excerpt) fields.push([t.excerpt, d.excerpt]);
  const reason = reasonLabel(d.reason, lang);
  if (reason) fields.push([t.reason, reason]);
  fields.push([t.statement, auto && !outcome ? t.autoStatement : d.statement]);

  const tail: string[] = [];
  if (d.automated) tail.push(t.automated);
  if (appealable && deletedContent) tail.push(t.irreversible);
  if (appealable) tail.push(t.appeal(day(d.appealDeadline, lang)));

  const notes: string[] = [];
  if (appealable || outcome === 'UPHELD') notes.push(t.other);
  if (d.contactEmail) notes.push(t.contact(d.contactEmail));

  return render(lang, {
    subject: outcome ? t.appealSubject : t.subject,
    hello: t.hello,
    lines,
    fields,
    colon: t.colon,
    tail,
    link: appealable ? { url: d.decisionUrl, label: t.read } : undefined,
    notes,
    sign: t.sign,
  });
}

/** Locales du frontend (`frontend/i18n/routing.ts`) ; « fr » (défaut) n'a pas de préfixe. */
const FRONTEND_DEFAULT_LOCALE = 'fr';

/**
 * Préfixe de locale d'un lien vers le frontend (next-intl, `localePrefix: 'as-needed'`) : aucun
 * pour le français (locale par défaut), `/<locale>` pour les autres locales prises en charge.
 */
export function frontendLocalePrefix(
  locale: string | null | undefined,
): string {
  const lang = (locale ?? '').trim().toLowerCase().slice(0, 2);
  return (LOCALES as readonly string[]).includes(lang) &&
    lang !== FRONTEND_DEFAULT_LOCALE
    ? `/${lang}`
    : '';
}

/**
 * Notification à l'auteur d'un signalement de la décision prise (DSA art. 16(5)) : type du
 * contenu visé (ni extrait ni pseudo de l'auteur), motif du signalement, décision, voies de
 * recours et point de contact.
 */
export interface ReportDecisionMailData {
  targetType: CommunityModerationTarget;
  reportReason: CommunityReason;
  reportedAt: Date;
  /** HIDE / DELETE : contenu retiré ; RESTORE / DISMISS : aucun manquement retenu. */
  action: CommunityModerationActionType;
  contactEmail: string | null;
}

interface ReportTexts {
  subject: string;
  reported: Record<
    CommunityModerationTarget,
    (date: string, reason: string) => string
  >;
  hidden: string;
  removed: string;
  kept: string;
  memberActioned: string;
  memberKept: string;
  follow: string;
  other: string;
}

const REPORT: Record<CommunityLocale, ReportTexts> = {
  fr: {
    subject: 'Captivia : suite donnée à votre signalement',
    reported: {
      POST: (d, r) =>
        `Vous avez signalé une publication le ${d} (motif : ${r}).`,
      COMMENT: (d, r) =>
        `Vous avez signalé une réponse le ${d} (motif : ${r}).`,
      USER: (d, r) => `Vous avez signalé un membre le ${d} (motif : ${r}).`,
    },
    hidden: "Après examen, l'équipe de modération a masqué ce contenu.",
    removed: "Après examen, l'équipe de modération a supprimé ce contenu.",
    kept: "Après examen, l'équipe de modération n'a pas retenu de manquement aux règles de la communauté : le contenu reste visible.",
    memberActioned:
      "Après examen, l'équipe de modération a pris une mesure concernant ce membre.",
    memberKept:
      "Après examen, l'équipe de modération n'a pas retenu de manquement aux règles de la communauté.",
    follow:
      "Le suivi de vos signalements est disponible dans l'application (Communauté, « Mes signalements »).",
    other:
      'Si vous contestez cette décision, vous pouvez écrire au point de contact, recourir à un organe de règlement extrajudiciaire des litiges certifié (règlement européen sur les services numériques, art. 21) ou saisir la juridiction compétente.',
  },
  en: {
    subject: 'Captivia: outcome of your report',
    reported: {
      POST: (d, r) => `You reported a post on ${d} (reason: ${r}).`,
      COMMENT: (d, r) => `You reported a reply on ${d} (reason: ${r}).`,
      USER: (d, r) => `You reported a member on ${d} (reason: ${r}).`,
    },
    hidden: 'After review, the moderation team hid this content.',
    removed: 'After review, the moderation team deleted this content.',
    kept: 'After review, the moderation team found no breach of the community rules: the content remains visible.',
    memberActioned:
      'After review, the moderation team took action regarding this member.',
    memberKept:
      'After review, the moderation team found no breach of the community rules.',
    follow: 'You can follow your reports in the app (Community, “My reports”).',
    other:
      'If you disagree with this decision, you may write to the point of contact, use a certified out-of-court dispute settlement body (EU Digital Services Act, art. 21) or bring the matter before the competent court.',
  },
  de: {
    subject: 'Captivia: Ergebnis Ihrer Meldung',
    reported: {
      POST: (d, r) => `Sie haben am ${d} einen Beitrag gemeldet (Grund: ${r}).`,
      COMMENT: (d, r) =>
        `Sie haben am ${d} eine Antwort gemeldet (Grund: ${r}).`,
      USER: (d, r) => `Sie haben am ${d} ein Mitglied gemeldet (Grund: ${r}).`,
    },
    hidden: 'Nach Prüfung hat das Moderationsteam diesen Inhalt ausgeblendet.',
    removed: 'Nach Prüfung hat das Moderationsteam diesen Inhalt gelöscht.',
    kept: 'Nach Prüfung hat das Moderationsteam keinen Verstoß gegen die Community-Regeln festgestellt: Der Inhalt bleibt sichtbar.',
    memberActioned:
      'Nach Prüfung hat das Moderationsteam eine Maßnahme gegenüber diesem Mitglied ergriffen.',
    memberKept:
      'Nach Prüfung hat das Moderationsteam keinen Verstoß gegen die Community-Regeln festgestellt.',
    follow:
      'Den Stand Ihrer Meldungen finden Sie in der App (Community, „Meine Meldungen“).',
    other:
      'Wenn Sie mit dieser Entscheidung nicht einverstanden sind, können Sie sich an die Kontaktstelle, an eine zertifizierte außergerichtliche Streitbeilegungsstelle (Gesetz über digitale Dienste der EU, Art. 21) oder an das zuständige Gericht wenden.',
  },
  es: {
    subject: 'Captivia: resultado de tu denuncia',
    reported: {
      POST: (d, r) => `Denunciaste una publicación el ${d} (motivo: ${r}).`,
      COMMENT: (d, r) => `Denunciaste una respuesta el ${d} (motivo: ${r}).`,
      USER: (d, r) => `Denunciaste a un miembro el ${d} (motivo: ${r}).`,
    },
    hidden:
      'Tras la revisión, el equipo de moderación ha ocultado este contenido.',
    removed:
      'Tras la revisión, el equipo de moderación ha eliminado este contenido.',
    kept: 'Tras la revisión, el equipo de moderación no ha apreciado ningún incumplimiento de las normas de la comunidad: el contenido sigue visible.',
    memberActioned:
      'Tras la revisión, el equipo de moderación ha tomado una medida respecto a este miembro.',
    memberKept:
      'Tras la revisión, el equipo de moderación no ha apreciado ningún incumplimiento de las normas de la comunidad.',
    follow:
      'Puedes seguir tus denuncias en la aplicación (Comunidad, «Mis denuncias»).',
    other:
      'Si no estás de acuerdo con esta decisión, puedes escribir al punto de contacto, acudir a un órgano certificado de resolución extrajudicial de litigios (Reglamento europeo de Servicios Digitales, art. 21) o al tribunal competente.',
  },
  it: {
    subject: 'Captivia: esito della tua segnalazione',
    reported: {
      POST: (d, r) => `Hai segnalato un post il ${d} (motivo: ${r}).`,
      COMMENT: (d, r) => `Hai segnalato una risposta il ${d} (motivo: ${r}).`,
      USER: (d, r) => `Hai segnalato un membro il ${d} (motivo: ${r}).`,
    },
    hidden:
      'Dopo la verifica, il team di moderazione ha nascosto questo contenuto.',
    removed:
      'Dopo la verifica, il team di moderazione ha eliminato questo contenuto.',
    kept: 'Dopo la verifica, il team di moderazione non ha riscontrato violazioni delle regole della community: il contenuto resta visibile.',
    memberActioned:
      'Dopo la verifica, il team di moderazione ha preso un provvedimento nei confronti di questo membro.',
    memberKept:
      'Dopo la verifica, il team di moderazione non ha riscontrato violazioni delle regole della community.',
    follow:
      "Puoi seguire le tue segnalazioni nell'app (Community, «Le mie segnalazioni»).",
    other:
      'Se non sei d’accordo con questa decisione, puoi scrivere al punto di contatto, rivolgerti a un organismo certificato di risoluzione extragiudiziale delle controversie (regolamento europeo sui servizi digitali, art. 21) o al tribunale competente.',
  },
  pt: {
    subject: 'Captivia: resultado da sua denúncia',
    reported: {
      POST: (d, r) => `Denunciou uma publicação em ${d} (motivo: ${r}).`,
      COMMENT: (d, r) => `Denunciou uma resposta em ${d} (motivo: ${r}).`,
      USER: (d, r) => `Denunciou um membro em ${d} (motivo: ${r}).`,
    },
    hidden: 'Após análise, a equipa de moderação ocultou este conteúdo.',
    removed: 'Após análise, a equipa de moderação apagou este conteúdo.',
    kept: 'Após análise, a equipa de moderação não encontrou nenhuma violação das regras da comunidade: o conteúdo continua visível.',
    memberActioned:
      'Após análise, a equipa de moderação tomou uma medida em relação a este membro.',
    memberKept:
      'Após análise, a equipa de moderação não encontrou nenhuma violação das regras da comunidade.',
    follow:
      'Pode acompanhar as suas denúncias na aplicação (Comunidade, «As minhas denúncias»).',
    other:
      'Se não concorda com esta decisão, pode escrever para o ponto de contacto, recorrer a um organismo certificado de resolução extrajudicial de litígios (Regulamento dos Serviços Digitais da UE, art. 21) ou ao tribunal competente.',
  },
};

/** Décisions qui n'ont retenu aucun manquement. */
const KEEPING_ACTIONS: readonly CommunityModerationActionType[] = [
  'DISMISS',
  'RESTORE',
  'UNSUSPEND',
];

export function renderReportDecision(
  locale: string | null | undefined,
  d: ReportDecisionMailData,
): RenderedMail {
  const lang = communityLocale(locale);
  const t = REPORT[lang];
  const common = DECISION[lang];
  const kept = KEEPING_ACTIONS.includes(d.action);
  const outcome =
    d.targetType === 'USER'
      ? kept
        ? t.memberKept
        : t.memberActioned
      : kept
        ? t.kept
        : d.action === 'DELETE'
          ? t.removed
          : t.hidden;
  return render(lang, {
    subject: t.subject,
    hello: common.hello,
    lines: [
      t.reported[d.targetType](
        day(d.reportedAt, lang) ?? '',
        reasonLabel(d.reportReason, lang) ?? '',
      ),
      outcome,
      t.follow,
    ],
    notes: [
      t.other,
      ...(d.contactEmail ? [common.contact(d.contactEmail)] : []),
    ],
    sign: common.sign,
  });
}

/**
 * Alerte aux opérateurs : jamais d'extrait, de motif ni de pseudo (la boîte de réception n'est pas
 * l'endroit où lire un signalement), seulement ce qui attend et le lien vers la file.
 */
export type OperatorAlertKind = 'report' | 'autoHide' | 'appeal' | 'reminder';

export interface OperatorAlertData {
  kind: OperatorAlertKind;
  counts: { reports: number; members: number; appeals: number };
  url: string;
}

interface AlertTexts {
  subject: string;
  lead: Record<OperatorAlertKind, string>;
  reports: string;
  members: string;
  appeals: string;
  open: string;
}

const ALERT: Record<CommunityLocale, AlertTexts> = {
  fr: {
    subject: 'Captivia : la modération vous attend',
    lead: {
      report: 'Un signalement vient d’arriver dans la file, qui était vide.',
      autoHide:
        "Un contenu vient d'être masqué automatiquement après plusieurs signalements. Il attend votre décision.",
      appeal: 'Un membre conteste une décision de modération.',
      reminder: 'Des éléments attendent toujours une décision.',
    },
    reports: 'Contenus signalés',
    members: 'Membres signalés',
    appeals: 'Recours',
    open: 'Ouvrir la file de modération',
  },
  en: {
    subject: 'Captivia: moderation needs you',
    lead: {
      report: 'A report has just come in; the queue was empty.',
      autoHide:
        'Content has just been hidden automatically after several reports. It is waiting for your decision.',
      appeal: 'A member is appealing a moderation decision.',
      reminder: 'Some items are still waiting for a decision.',
    },
    reports: 'Reported content',
    members: 'Reported members',
    appeals: 'Appeals',
    open: 'Open the moderation queue',
  },
  de: {
    subject: 'Captivia: Die Moderation wartet auf Sie',
    lead: {
      report: 'Eine Meldung ist eingegangen; die Liste war leer.',
      autoHide:
        'Ein Inhalt wurde nach mehreren Meldungen automatisch ausgeblendet. Er wartet auf Ihre Entscheidung.',
      appeal: 'Ein Mitglied widerspricht einer Moderationsentscheidung.',
      reminder: 'Einige Fälle warten noch auf eine Entscheidung.',
    },
    reports: 'Gemeldete Inhalte',
    members: 'Gemeldete Mitglieder',
    appeals: 'Widersprüche',
    open: 'Moderationsliste öffnen',
  },
  es: {
    subject: 'Captivia: la moderación te espera',
    lead: {
      report: 'Acaba de llegar una denuncia; la cola estaba vacía.',
      autoHide:
        'Un contenido se acaba de ocultar automáticamente tras varias denuncias. Espera tu decisión.',
      appeal: 'Un miembro recurre una decisión de moderación.',
      reminder: 'Hay elementos que siguen esperando una decisión.',
    },
    reports: 'Contenidos denunciados',
    members: 'Miembros denunciados',
    appeals: 'Recursos',
    open: 'Abrir la cola de moderación',
  },
  it: {
    subject: 'Captivia: la moderazione ti aspetta',
    lead: {
      report: 'È appena arrivata una segnalazione; la coda era vuota.',
      autoHide:
        'Un contenuto è stato appena nascosto automaticamente dopo diverse segnalazioni. Attende la tua decisione.',
      appeal: 'Un membro contesta una decisione di moderazione.',
      reminder: 'Alcuni elementi attendono ancora una decisione.',
    },
    reports: 'Contenuti segnalati',
    members: 'Membri segnalati',
    appeals: 'Ricorsi',
    open: 'Apri la coda di moderazione',
  },
  pt: {
    subject: 'Captivia: a moderação espera por si',
    lead: {
      report: 'Acabou de chegar uma denúncia; a fila estava vazia.',
      autoHide:
        'Um conteúdo acabou de ser ocultado automaticamente após várias denúncias. Aguarda a sua decisão.',
      appeal: 'Um membro contesta uma decisão de moderação.',
      reminder: 'Há elementos que ainda aguardam uma decisão.',
    },
    reports: 'Conteúdos denunciados',
    members: 'Membros denunciados',
    appeals: 'Recursos',
    open: 'Abrir a fila de moderação',
  },
};

export function renderOperatorAlert(
  locale: string | null | undefined,
  d: OperatorAlertData,
): RenderedMail {
  const lang = communityLocale(locale);
  const t = ALERT[lang];
  const common = DECISION[lang];
  const rows: [string, number][] = [
    [t.reports, d.counts.reports],
    [t.members, d.counts.members],
    [t.appeals, d.counts.appeals],
  ];
  return render(lang, {
    subject: t.subject,
    hello: common.hello,
    lines: [t.lead[d.kind]],
    fields: rows
      .filter(([, n]) => n > 0)
      .map(([label, n]): [string, string] => [label, String(n)]),
    colon: common.colon,
    tail: [`${t.open}${common.colon}`],
    link: { url: d.url, label: t.open },
    sign: common.sign,
  });
}
