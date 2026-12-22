import type { MailLocale } from './mail-locale';

export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

export interface MailContent {
  lang: MailLocale;
  subject: string;
  title: string;
  paragraphs: string[];
  /** Couples « intitulé : valeur » (motif d'une décision, date…). */
  fields?: [label: string, value: string][];
  /** Paragraphes entre ces couples et le bouton. */
  closing?: string[];
  /** Un seul bouton par message ; l'adresse complète suit, pour qui ne peut pas cliquer. */
  action?: { label: string; url: string };
  /** Précisions après le bouton : durée de validité, que faire si l'on n'est pas à l'origine… */
  notes?: string[];
  /** Pied du message : pourquoi la personne le reçoit. */
  footer: string;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string | null | undefined): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** Un sujet d'e-mail tient sur une ligne (pas d'injection d'en-tête) et reste court. */
export function oneLine(value: string, max = 150): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, max);
}

/** « Motif : valeur » en français (espace insécable), « Reason: value » ailleurs. */
export function labelled(
  lang: MailLocale,
  label: string,
  value: string,
): string {
  return `${label}${lang === 'fr' ? '\u00a0:' : ':'} ${value}`;
}

const SITE_NAME = 'Captivia';
const SERIF = "Fraunces, Georgia, 'Times New Roman', serif";
const SANS =
  "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/**
 * Couleurs de la charte (frontend/app/globals.css). Le clair est écrit en ligne, seul style lu par
 * toutes les messageries ; le sombre le remplace là où `prefers-color-scheme` est compris.
 * Aucune police ni image distante : l'ouverture d'un e-mail ne déclenche aucune requête.
 */
const DARK_CSS = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) {
  .c-page { background-color: #121714 !important; }
  .c-card { background-color: #1A211D !important; border-color: #2B3430 !important; }
  .c-ink { color: #ECE8DE !important; }
  .c-muted { color: #A9B0A8 !important; }
  .c-line { border-color: #2B3430 !important; }
  .c-button { background-color: #8CC5A2 !important; }
  .c-button a { color: #10201A !important; }
  .c-link { color: #8CC5A2 !important; }
}
@media (max-width: 480px) {
  .c-pad { padding-left: 20px !important; padding-right: 20px !important; }
}`;

/** Mise en page unique des e-mails : version texte et version HTML du même contenu. */
export function renderMail(content: MailContent): RenderedMail {
  const { lang, title, paragraphs, action, footer } = content;
  const fields = content.fields ?? [];
  const closing = content.closing ?? [];
  const notes = content.notes ?? [];

  const text = [
    title,
    '',
    paragraphs.join('\n\n'),
    ...(fields.length
      ? ['', ...fields.map(([k, v]) => labelled(lang, k, v))]
      : []),
    ...(closing.length ? ['', closing.join('\n\n')] : []),
    ...(action ? ['', labelled(lang, action.label, action.url)] : []),
    ...(notes.length ? ['', notes.join('\n')] : []),
    '',
    '--',
    SITE_NAME,
    footer,
  ].join('\n');

  // Ponctuation double jamais seule en début de ligne ; la version texte garde des espaces simples.
  const prose = (value: string) =>
    escapeHtml(
      lang === 'fr'
        ? value.replace(/ (?=[:;?!»])/g, '\u00a0').replace(/« /g, '«\u00a0')
        : value,
    );
  const p = (value: string, cls: string, style: string) =>
    `<p class="${cls}" style="margin:0 0 16px;font-family:${SANS};${style}">${prose(value)}</p>`;
  const body = 'font-size:16px;line-height:1.55;color:#1D2B24';
  const small = 'font-size:14px;line-height:1.5;color:#5B655E';

  const fieldsHtml = fields.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-collapse:collapse">` +
      fields
        .map(
          ([k, v]) =>
            `<tr><td class="c-line" style="padding:10px 0;border-top:1px solid #E2DCCF;font-family:${SANS}">` +
            `<span class="c-muted" style="display:block;${small}">${escapeHtml(k)}</span>` +
            `<span class="c-ink" style="${body}">${escapeHtml(v)}</span></td></tr>`,
        )
        .join('') +
      '</table>'
    : '';

  const actionHtml = action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 16px"><tr>` +
      `<td class="c-button" style="border-radius:10px;background-color:#2F5D46">` +
      `<a href="${escapeHtml(action.url)}" style="display:inline-block;padding:13px 22px;font-family:${SANS};font-size:16px;font-weight:600;line-height:1.2;color:#FFFDF8;text-decoration:none">${escapeHtml(action.label)}</a>` +
      `</td></tr></table>` +
      `<p class="c-muted" style="margin:0 0 16px;font-family:${SANS};${small};word-break:break-all">` +
      `<a class="c-link" href="${escapeHtml(action.url)}" style="color:#2F5D46">${escapeHtml(action.url)}</a></p>`
    : '';

  const html =
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">` +
    `<title>${escapeHtml(content.subject)}</title><style>${DARK_CSS}</style></head>` +
    `<body class="c-page" style="margin:0;padding:0;background-color:#F6F3EC">` +
    `<table role="presentation" class="c-page" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F6F3EC"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">` +
    `<tr><td class="c-pad" style="padding:0 32px 14px"><span class="c-ink" style="font-family:${SERIF};font-size:20px;font-weight:600;color:#1D2B24">${SITE_NAME}</span></td></tr>` +
    `<tr><td class="c-card c-pad" style="padding:28px 32px 14px;background-color:#FFFDF8;border:1px solid #E2DCCF;border-radius:14px">` +
    `<h1 class="c-ink" style="margin:0 0 16px;font-family:${SERIF};font-size:24px;font-weight:600;line-height:1.25;color:#1D2B24">${prose(title)}</h1>` +
    paragraphs.map((value) => p(value, 'c-ink', body)).join('') +
    fieldsHtml +
    closing.map((value) => p(value, 'c-ink', body)).join('') +
    actionHtml +
    notes.map((value) => p(value, 'c-muted', small)).join('') +
    `</td></tr>` +
    `<tr><td class="c-pad" style="padding:16px 32px 0">${p(footer, 'c-muted', 'font-size:13px;line-height:1.5;color:#5B655E')}</td></tr>` +
    `</table></td></tr></table></body></html>`;

  return { subject: oneLine(content.subject), text, html };
}
