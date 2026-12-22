import {
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  registerDecorator,
  ValidationOptions,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { normalizeContact, parsePublicContact } from '../lost-contact';

/** Caractères de contrôle, moitiés d'émoji et inversion du sens de lecture : jamais utiles. */
const CONTROL_CHARS =
  /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u{202A}-\u{202E}\u{2066}-\u{2069}]/gu;

/** Texte libre : retours à la ligne gardés (deux au plus), vide = `null`. */
function FreeText() {
  return Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    return (
      value
        .replace(/\r\n?/g, '\n')
        .replace(CONTROL_CHARS, (char) => (char === '\n' ? '\n' : ''))
        .replace(/\n{3,}/g, '\n\n')
        .trim() || null
    );
  });
}

/** Texte d'une ligne (lieu, contact) : tout blanc devient une espace, vide = `null`. */
function SingleLine() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? normalizeContact(value.replace(CONTROL_CHARS, ' '))
      : value,
  );
}

const DAY_MS = 86_400_000;
const OLDEST_DAY = '2000-01-01';

/** Jour calendaire réel, ni futur (un jour de tolérance pour les fuseaux) ni aberrant. */
function IsPastDay(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isPastDay',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return false;
          }
          const date = new Date(`${value}T00:00:00.000Z`);
          return (
            !Number.isNaN(date.getTime()) &&
            date.toISOString().slice(0, 10) === value &&
            value >= OLDEST_DAY &&
            date.getTime() <= Date.now() + DAY_MS
          );
        },
        defaultMessage: () =>
          `${propertyName} must be a past calendar day (YYYY-MM-DD)`,
      },
    });
  };
}

function IsPublicContact(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isPublicContact',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && parsePublicContact(value) !== null,
        defaultMessage: () =>
          `${propertyName} must be a phone number or an email address`,
      },
    });
  };
}

/** Corps de PUT /users/me/animals/:id/lost-notice : l'avis entier, tel qu'il sera public. */
export class LostNoticeDto {
  /** Jour de la disparition (AAAA-MM-JJ). */
  @IsPastDay()
  since: string;

  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(200)
  place?: string | null;

  @IsOptional()
  @FreeText()
  @IsString()
  @MaxLength(500)
  message?: string | null;

  /** Téléphone ou e-mail rendu public. Absent : seul le message relayé par Captivia reste. */
  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(120)
  @IsPublicContact()
  contact?: string | null;

  /** Signes particuliers : mis à jour sur la fiche de l'animal. Absent = inchangés. */
  @IsOptional()
  @FreeText()
  @IsString()
  @MaxLength(500)
  distinctiveMarks?: string | null;
}

/** Corps de POST /public/animal/:slug/sightings (« J'ai vu cet animal »), envoyé sans compte. */
export class SightingDto {
  @FreeText()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  message: string;

  /** Facultatif : comment répondre à la personne. */
  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(120)
  contact?: string | null;

  /** Champ invisible : seul un robot le remplit. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}
