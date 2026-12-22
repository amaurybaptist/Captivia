/**
 * Informations légales de l'éditeur de Captivia : source unique des pages légales, de la page
 * Transparence et du pied de page.
 *
 * L'identité se saisit dans les variables `NEXT_PUBLIC_LEGAL_*` (Netlify, lues au build), sans
 * toucher au code. Une valeur absente vaut `LEGAL_PENDING` : les pages affichent alors « Information
 * à venir » dans la langue du visiteur, et `npm run legal:check` la signale. Le build n'échoue pas :
 * un correctif doit pouvoir partir avant que tout soit renseigné.
 *
 * Les documents restent à relire par un professionnel du droit : `NEXT_PUBLIC_LEGAL_REVIEWED=true`
 * se pose après cette relecture, et retire l'avertissement en tête des pages légales.
 */

/** Valeur d'une information que le propriétaire n'a pas encore donnée. */
export const LEGAL_PENDING = '[à venir]';

function owner(value: string | undefined): string {
  return value?.trim() || LEGAL_PENDING;
}

function ownerEmail(value: string | undefined): string {
  const email = value?.trim() ?? '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : LEGAL_PENDING;
}

// Chaque variable est nommée en toutes lettres : Next.js ne remplace que `process.env.NOM` au build.
export const LEGAL = {
  /** Nom commercial du service (affiché partout). */
  serviceName: 'Captivia',
  /** Dénomination sociale (ou nom et prénom pour un entrepreneur individuel). */
  companyName: owner(process.env.NEXT_PUBLIC_LEGAL_COMPANY_NAME),
  /** Forme juridique et capital social (le cas échéant). */
  legalForm: owner(process.env.NEXT_PUBLIC_LEGAL_FORM),
  /** Numéro SIREN / RCS (ou RNE). */
  siren: owner(process.env.NEXT_PUBLIC_LEGAL_SIREN),
  /** Numéro de TVA intracommunautaire ; ligne absente des mentions légales si l'éditeur n'en a pas. */
  vatNumber: owner(process.env.NEXT_PUBLIC_LEGAL_VAT_NUMBER),
  /** Adresse du siège social. */
  address: owner(process.env.NEXT_PUBLIC_LEGAL_ADDRESS),
  /** Téléphone de l'éditeur (exigé par l'article 6 III de la LCEN). */
  phone: owner(process.env.NEXT_PUBLIC_LEGAL_PHONE),
  /** Directeur ou directrice de la publication. */
  publicationDirector: owner(process.env.NEXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR),
  /** Adresse e-mail de contact (questions générales et demandes RGPD). */
  contactEmail: ownerEmail(process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL),
  /** Prestataire d'envoi des e-mails : à nommer seulement s'il est réellement configuré (`MAIL_*`). */
  emailProvider: owner(process.env.NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER),
  /** Lieu de traitement des e-mails par ce prestataire. */
  emailProviderLocation: owner(process.env.NEXT_PUBLIC_LEGAL_EMAIL_PROVIDER_LOCATION),

  /** Date de dernière mise à jour des documents légaux (format ISO). */
  lastUpdated: '2026-12-22',
  /** Âge minimum pour créer un compte (consentement numérique en France). */
  minimumAge: 15,
} as const;

/** Vrai quand le propriétaire atteste la relecture des documents par un professionnel du droit. */
export const LEGAL_REVIEWED = process.env.NEXT_PUBLIC_LEGAL_REVIEWED === 'true';

/** Hébergeurs et sous-traitants techniques (informations publiques des prestataires). */
export const HOSTS = {
  frontend: {
    name: 'Netlify, Inc.',
    address: '512 2nd Street, Suite 200, San Francisco, CA 94107, USA',
    website: 'https://www.netlify.com',
  },
  api: {
    name: 'Render Services, Inc.',
    address: '525 Brannan Street, Suite 300, San Francisco, CA 94107, USA',
    website: 'https://render.com',
    region: 'Francfort (Allemagne, Union européenne)',
  },
  database: {
    name: 'Neon, Inc. (groupe Databricks)',
    website: 'https://neon.com',
    region: 'Francfort (Allemagne, Union européenne)',
  },
} as const;

/** Vrai si le propriétaire n'a pas encore donné cette information. */
export function isLegalPending(value: unknown): boolean {
  return value === LEGAL_PENDING;
}

/** Vrai tant qu'une information obligatoire manque (la TVA est facultative). */
export function hasPendingLegalInfo(): boolean {
  return Object.entries(LEGAL).some(([key, value]) => key !== 'vatNumber' && isLegalPending(value));
}

/** Adresse e-mail de contact exploitable dans un lien `mailto:` (null tant qu'elle n'est pas renseignée). */
export function contactMailto(): string | null {
  return isLegalPending(LEGAL.contactEmail) ? null : `mailto:${LEGAL.contactEmail}`;
}

const DEFAULT_LOCALE = 'fr';

/**
 * Construit un chemin interne pour la locale donnée (préfixe « as-needed » :
 * la locale par défaut `fr` n'a pas de préfixe).
 */
export function localizedPath(locale: string, path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE) return normalized;
  return normalized === '/' ? `/${locale}` : `/${locale}${normalized}`;
}

/** Routes des pages légales et associées (sans préfixe de locale). */
export const LEGAL_ROUTES = {
  legalNotice: '/mentions-legales',
  privacy: '/confidentialite',
  terms: '/cgu',
  sources: '/sources-et-licences',
  quizPhotos: '/sources-et-licences/photos-du-quiz',
  transparency: '/transparency',
  accountDeletion: '/suppression-compte',
  accessibility: '/accessibilite',
  accountSettings: '/parametres/compte',
} as const;
