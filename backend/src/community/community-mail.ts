import {
  CommunityModerationActionType,
  CommunityModerationTarget,
  CommunityReason,
} from '@prisma/client';
import { RenderedMail, renderMail } from '../mail/mail-layout';
import { MailLocale, resolveMailLocale } from '../mail/mail-locale';

/**
 * E-mails de la communauté dans les six langues de l'application : décision de modération et réponse
 * à un recours (DSA art. 17 et 20), suite donnée à un signalement (art. 16(5)), alerte aux
 * opérateurs. Chaque phrase est écrite en entier par langue : aucun accord calculé.
 */
const DATE_LOCALE: Record<MailLocale, string> = {
  fr: 'fr-FR',
  en: 'en-GB',
  de: 'de-DE',
  es: 'es-ES',
  it: 'it-IT',
  pt: 'pt-PT',
};

function day(d: Date | null, lang: MailLocale): string | null {
  if (!d) return null;
  return d.toLocaleDateString(DATE_LOCALE[lang], {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const REASONS: Record<MailLocale, Record<CommunityReason, string>> = {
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
  return reason ? REASONS[resolveMailLocale(locale)][reason] : null;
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

/** Un signalement vise un contenu, un membre ou un message ; une présentation, jamais seule. */
export type ReportedTarget = Exclude<CommunityModerationTarget, 'BIO'>;

interface DecisionTexts {
  subject: string;
  appealSubject: string;
  autoHide: ContentSentence;
  hide: ContentSentence;
  delete: ContentSentence;
  restore: ContentSentence;
  handleReset: string;
  avatarRemoved: string;
  bioRemoved: string;
  messageRemoved: string;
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
}

const DECISION: Record<MailLocale, DecisionTexts> = {
  fr: {
    subject: 'Captivia : décision de modération',
    appealSubject: 'Captivia : réponse à votre recours',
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
    bioRemoved:
      'Votre présentation a été retirée. Vous pouvez en écrire une autre depuis votre profil.',
    messageRemoved:
      "Un de vos messages privés, signalé par son destinataire, a été supprimé par l'équipe de modération.",
    handleRestored: 'Votre pseudo vous est rendu après examen.',
    dismiss: 'Les signalements reçus ont été classés sans suite.',
    suspend: (until) =>
      `Vous ne pouvez plus publier, répondre ni envoyer de message privé dans la communauté${until ? ` jusqu'au ${until}` : ''}. La lecture et les « j'aime » restent ouverts.`,
    unsuspend:
      'Votre suspension est levée : vous pouvez de nouveau publier, répondre et écrire des messages.',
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
      `Vous pouvez contester cette décision gratuitement depuis l'application${deadline ? ` jusqu'au ${deadline}` : ''}.`,
    read: 'Lire la décision',
    upheld: 'Après un nouvel examen, la décision est maintenue.',
    reversed: 'Après un nouvel examen, la décision est annulée.',
    other:
      'Vous pouvez aussi recourir à un organe de règlement extrajudiciaire des litiges certifié (règlement européen sur les services numériques, art. 21) ou saisir la juridiction compétente.',
    contact: (email) => `Point de contact : ${email}`,
    sign: "L'équipe Captivia",
  },
  en: {
    subject: 'Captivia: moderation decision',
    appealSubject: 'Captivia: response to your appeal',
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
    bioRemoved:
      'Your bio was removed. You can write another one from your profile.',
    messageRemoved:
      'One of your private messages, reported by its recipient, was deleted by the moderation team.',
    handleRestored: 'Your username has been given back to you after review.',
    dismiss: 'The reports we received were closed without action.',
    suspend: (until) =>
      `You can no longer post, reply or send private messages in the community${until ? ` until ${until}` : ''}. Reading and liking remain open.`,
    unsuspend:
      'Your suspension has been lifted: you can post, reply and send messages again.',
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
      `You can appeal this decision free of charge from the app${deadline ? ` until ${deadline}` : ''}.`,
    read: 'Read the decision',
    upheld: 'After a new review, the decision is upheld.',
    reversed: 'After a new review, the decision is reversed.',
    other:
      'You may also use a certified out-of-court dispute settlement body (EU Digital Services Act, art. 21) or bring the matter before the competent court.',
    contact: (email) => `Point of contact: ${email}`,
    sign: 'The Captivia team',
  },
  de: {
    subject: 'Captivia: Moderationsentscheidung',
    appealSubject: 'Captivia: Antwort auf Ihren Widerspruch',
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
    bioRemoved:
      'Ihre Kurzbeschreibung wurde entfernt. Sie können in Ihrem Profil eine neue schreiben.',
    messageRemoved:
      'Eine Ihrer privaten Nachrichten, die von der Empfängerseite gemeldet wurde, hat das Moderationsteam gelöscht.',
    handleRestored:
      'Sie haben Ihren Benutzernamen nach der Prüfung zurückerhalten.',
    dismiss: 'Die eingegangenen Meldungen wurden ohne Maßnahme geschlossen.',
    suspend: (until) =>
      `Sie können in der Community${until ? ` bis zum ${until}` : ''} weder posten noch antworten noch private Nachrichten senden. Lesen und „Gefällt mir“ bleiben möglich.`,
    unsuspend:
      'Ihre Aussetzung ist aufgehoben: Sie können wieder posten, antworten und Nachrichten senden.',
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
      `Sie können dieser Entscheidung in der App${deadline ? ` bis zum ${deadline}` : ''} kostenlos widersprechen.`,
    read: 'Entscheidung lesen',
    upheld: 'Nach erneuter Prüfung bleibt die Entscheidung bestehen.',
    reversed: 'Nach erneuter Prüfung wird die Entscheidung aufgehoben.',
    other:
      'Sie können sich auch an eine zertifizierte außergerichtliche Streitbeilegungsstelle (Gesetz über digitale Dienste der EU, Art. 21) oder an das zuständige Gericht wenden.',
    contact: (email) => `Kontaktstelle: ${email}`,
    sign: 'Ihr Captivia-Team',
  },
  es: {
    subject: 'Captivia: decisión de moderación',
    appealSubject: 'Captivia: respuesta a tu recurso',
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
    bioRemoved:
      'Se ha retirado tu presentación. Puedes escribir otra desde tu perfil.',
    messageRemoved:
      'El equipo de moderación ha eliminado uno de tus mensajes privados, denunciado por quien lo recibió.',
    handleRestored: 'Tras la revisión, recuperas tu nombre de usuario.',
    dismiss: 'Las denuncias recibidas se han archivado sin medidas.',
    suspend: (until) =>
      `Ya no puedes publicar, responder ni enviar mensajes privados en la comunidad${until ? ` hasta el ${until}` : ''}. Puedes seguir leyendo y dando «me gusta».`,
    unsuspend:
      'Tu suspensión se ha levantado: puedes volver a publicar, responder y enviar mensajes.',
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
      `Puedes recurrir esta decisión gratis desde la aplicación${deadline ? ` hasta el ${deadline}` : ''}.`,
    read: 'Leer la decisión',
    upheld: 'Tras una nueva revisión, la decisión se mantiene.',
    reversed: 'Tras una nueva revisión, la decisión se anula.',
    other:
      'También puedes acudir a un órgano certificado de resolución extrajudicial de litigios (Reglamento europeo de Servicios Digitales, art. 21) o al tribunal competente.',
    contact: (email) => `Punto de contacto: ${email}`,
    sign: 'El equipo de Captivia',
  },
  it: {
    subject: 'Captivia: decisione di moderazione',
    appealSubject: 'Captivia: risposta al tuo ricorso',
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
    bioRemoved:
      "La tua presentazione è stata rimossa. Puoi scriverne un'altra dal tuo profilo.",
    messageRemoved:
      'Il team di moderazione ha eliminato uno dei tuoi messaggi privati, segnalato da chi lo ha ricevuto.',
    handleRestored: 'Dopo la verifica, hai di nuovo il tuo nome utente.',
    dismiss: 'Le segnalazioni ricevute sono state chiuse senza seguito.',
    suspend: (until) =>
      `Non puoi più pubblicare, rispondere né inviare messaggi privati nella community${until ? ` fino al ${until}` : ''}. Puoi continuare a leggere e a mettere «mi piace».`,
    unsuspend:
      'La tua sospensione è stata revocata: puoi di nuovo pubblicare, rispondere e inviare messaggi.',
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
      `Puoi contestare questa decisione gratuitamente dall'app${deadline ? ` fino al ${deadline}` : ''}.`,
    read: 'Leggi la decisione',
    upheld: 'Dopo un nuovo esame, la decisione è confermata.',
    reversed: 'Dopo un nuovo esame, la decisione è annullata.',
    other:
      'Puoi anche rivolgerti a un organismo certificato di risoluzione extragiudiziale delle controversie (regolamento europeo sui servizi digitali, art. 21) o al tribunale competente.',
    contact: (email) => `Punto di contatto: ${email}`,
    sign: 'Il team Captivia',
  },
  pt: {
    subject: 'Captivia: decisão de moderação',
    appealSubject: 'Captivia: resposta ao seu recurso',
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
    bioRemoved:
      'A sua apresentação foi retirada. Pode escrever outra no seu perfil.',
    messageRemoved:
      'A equipa de moderação apagou uma das suas mensagens privadas, denunciada por quem a recebeu.',
    handleRestored: 'Após análise, o seu nome de utilizador foi-lhe devolvido.',
    dismiss: 'As denúncias recebidas foram arquivadas sem seguimento.',
    suspend: (until) =>
      `Já não pode publicar, responder nem enviar mensagens privadas na comunidade${until ? ` até ${until}` : ''}. Pode continuar a ler e a gostar.`,
    unsuspend:
      'A sua suspensão foi levantada: pode voltar a publicar, a responder e a enviar mensagens.',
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
      `Pode contestar esta decisão gratuitamente na aplicação${deadline ? ` até ${deadline}` : ''}.`,
    read: 'Ler a decisão',
    upheld: 'Após nova análise, a decisão mantém-se.',
    reversed: 'Após nova análise, a decisão é anulada.',
    other:
      'Também pode recorrer a um organismo certificado de resolução extrajudicial de litígios (Regulamento dos Serviços Digitais da UE, art. 21) ou ao tribunal competente.',
    contact: (email) => `Ponto de contacto: ${email}`,
    sign: 'A equipa Captivia',
  },
};

/** Mise en page commune des e-mails ; le titre reprend le sujet, sans le nom de l'app. */
function render(
  lang: MailLocale,
  parts: {
    subject: string;
    lines: string[];
    fields?: [string, string][];
    closing?: string[];
    link?: { url: string; label: string };
    notes?: string[];
    sign: string;
  },
): RenderedMail {
  const title = parts.subject.replace(/^Captivia\s?: /, '');
  return renderMail({
    lang,
    subject: parts.subject,
    title: title.charAt(0).toUpperCase() + title.slice(1),
    paragraphs: parts.lines,
    fields: parts.fields,
    closing: parts.closing,
    action: parts.link,
    notes: parts.notes,
    footer: parts.sign,
  });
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
  lang: MailLocale,
): string {
  if (d.action === 'SUSPEND') return t.suspend(day(d.suspendedUntil, lang));
  if (d.action === 'UNSUSPEND') return t.unsuspend;
  if (d.action === 'DISMISS') return t.dismiss;
  if (d.targetType === 'BIO') return t.bioRemoved;
  if (d.targetType === 'MESSAGE') return t.messageRemoved;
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
  const lang = resolveMailLocale(locale);
  const t = DECISION[lang];
  const outcome = d.appealOutcome;
  const auto = d.action === 'AUTO_HIDE';
  const appealable = !outcome && APPEALABLE_ACTIONS.includes(d.action);
  const deletedContent = d.action === 'DELETE' && d.targetType !== 'USER';

  const lines: string[] = [];
  if (outcome === 'UPHELD') lines.push(t.upheld);
  if (outcome === 'REVERSED') {
    lines.push(t.reversed);
    if (deletedContent) {
      lines.push(
        d.targetType === 'MESSAGE'
          ? t.irreversible
          : `${t.irreversible} ${t.republish}`,
      );
    }
  } else {
    lines.push(decisionSentence(t, d, lang));
  }

  const fields: [string, string][] = [];
  if (d.excerpt) fields.push([t.excerpt, d.excerpt]);
  const reason = reasonLabel(d.reason, lang);
  if (reason) fields.push([t.reason, reason]);
  fields.push([t.statement, auto && !outcome ? t.autoStatement : d.statement]);

  const closing: string[] = [];
  if (d.automated) closing.push(t.automated);
  if (appealable && deletedContent) closing.push(t.irreversible);
  if (appealable) closing.push(t.appeal(day(d.appealDeadline, lang)));

  const notes: string[] = [];
  if (appealable || outcome === 'UPHELD') notes.push(t.other);
  if (d.contactEmail) notes.push(t.contact(d.contactEmail));

  return render(lang, {
    subject: outcome ? t.appealSubject : t.subject,
    lines,
    fields,
    closing,
    link: appealable ? { url: d.decisionUrl, label: t.read } : undefined,
    notes,
    sign: t.sign,
  });
}

/**
 * Notification à l'auteur d'un signalement de la décision prise (DSA art. 16(5)) : type du
 * contenu visé (ni extrait ni pseudo de l'auteur), motif du signalement, décision, voies de
 * recours et point de contact.
 */
export interface ReportDecisionMailData {
  targetType: ReportedTarget;
  reportReason: CommunityReason;
  reportedAt: Date;
  /** HIDE / DELETE : contenu retiré ; RESTORE / DISMISS : aucun manquement retenu. */
  action: CommunityModerationActionType;
  contactEmail: string | null;
}

interface ReportTexts {
  subject: string;
  reported: Record<ReportedTarget, (date: string, reason: string) => string>;
  hidden: string;
  removed: string;
  kept: string;
  memberActioned: string;
  memberKept: string;
  follow: string;
  other: string;
}

const REPORT: Record<MailLocale, ReportTexts> = {
  fr: {
    subject: 'Captivia : suite donnée à votre signalement',
    reported: {
      POST: (d, r) =>
        `Vous avez signalé une publication le ${d} (motif : ${r}).`,
      COMMENT: (d, r) =>
        `Vous avez signalé une réponse le ${d} (motif : ${r}).`,
      USER: (d, r) => `Vous avez signalé un membre le ${d} (motif : ${r}).`,
      MESSAGE: (d, r) =>
        `Vous avez signalé un message privé le ${d} (motif : ${r}).`,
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
      MESSAGE: (d, r) =>
        `You reported a private message on ${d} (reason: ${r}).`,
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
      MESSAGE: (d, r) =>
        `Sie haben am ${d} eine private Nachricht gemeldet (Grund: ${r}).`,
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
      MESSAGE: (d, r) =>
        `Denunciaste un mensaje privado el ${d} (motivo: ${r}).`,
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
      MESSAGE: (d, r) =>
        `Hai segnalato un messaggio privato il ${d} (motivo: ${r}).`,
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
      MESSAGE: (d, r) =>
        `Denunciou uma mensagem privada em ${d} (motivo: ${r}).`,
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
  const lang = resolveMailLocale(locale);
  const t = REPORT[lang];
  const common = DECISION[lang];
  const kept = KEEPING_ACTIONS.includes(d.action);
  const outcome =
    d.targetType === 'USER'
      ? kept
        ? t.memberKept
        : t.memberActioned
      : kept
        ? d.targetType === 'MESSAGE'
          ? t.memberKept
          : t.kept
        : d.action === 'DELETE'
          ? t.removed
          : t.hidden;
  return render(lang, {
    subject: t.subject,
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
  counts: {
    reports: number;
    members: number;
    messages: number;
    appeals: number;
  };
  url: string;
}

interface AlertTexts {
  subject: string;
  lead: Record<OperatorAlertKind, string>;
  reports: string;
  members: string;
  messages: string;
  appeals: string;
  open: string;
}

const ALERT: Record<MailLocale, AlertTexts> = {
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
    messages: 'Messages signalés',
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
    messages: 'Reported messages',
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
    messages: 'Gemeldete Nachrichten',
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
    messages: 'Mensajes denunciados',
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
    messages: 'Messaggi segnalati',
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
    messages: 'Mensagens denunciadas',
    appeals: 'Recursos',
    open: 'Abrir a fila de moderação',
  },
};

export function renderOperatorAlert(
  locale: string | null | undefined,
  d: OperatorAlertData,
): RenderedMail {
  const lang = resolveMailLocale(locale);
  const t = ALERT[lang];
  const common = DECISION[lang];
  const rows: [string, number][] = [
    [t.reports, d.counts.reports],
    [t.members, d.counts.members],
    [t.messages, d.counts.messages],
    [t.appeals, d.counts.appeals],
  ];
  return render(lang, {
    subject: t.subject,
    lines: [t.lead[d.kind]],
    fields: rows
      .filter(([, n]) => n > 0)
      .map(([label, n]): [string, string] => [label, String(n)]),
    link: { url: d.url, label: t.open },
    sign: common.sign,
  });
}
