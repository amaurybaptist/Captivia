import {
  registerDecorator,
  ValidateIf,
  ValidationOptions,
} from 'class-validator';
import { Transform } from 'class-transformer';

/** Octet nul et demi-caractères isolés : invisibles, et refusés par PostgreSQL (500). */
const storable = (text: string) =>
  text.replaceAll('\0', '').replace(/\p{Surrogate}/gu, '');

/** Retire les espaces autour d'un texte (les autres valeurs passent telles quelles). */
export function Trim() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? storable(value).trim() : value,
  );
}

/** Même nettoyage dans un objet libre (JSON), à toute profondeur, clés comprises. */
export function StorableJson() {
  const clean = (value: unknown): unknown => {
    if (typeof value === 'string') return storable(value);
    if (Array.isArray(value)) return value.map(clean);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [storable(key), clean(item)]),
    );
  };
  return Transform(({ value }: { value: unknown }) => clean(value));
}

/** Comme `Trim`, et un texte vidé vaut « effacé » (`null`) : réservé aux colonnes facultatives. */
export function TrimToNull() {
  return Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    return storable(value).trim() || null;
  });
}

/**
 * Champ facultatif d'une modification dont la colonne n'accepte pas `null`. `@IsOptional()`
 * laisserait passer `null`, et l'écriture échouerait en 500 (`null` reste permis ailleurs : il
 * efface une note, une unité, une échéance).
 */
export function OptionalNotNull() {
  return ValidateIf((_, value: unknown) => value !== undefined);
}

const DAY_MS = 86_400_000;

/**
 * Date d'un fait passé (naissance, pesée, vaccin fait, acte de santé). Un jour de tolérance : le
 * serveur compte en UTC, un compte à l'est du méridien peut déjà être au lendemain.
 */
export function IsNotInFuture(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isNotInFuture',
      target: object.constructor,
      propertyName,
      options,
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') return false;
          const day = value.slice(0, 10);
          return (
            day <= new Date(Date.now() + DAY_MS).toISOString().slice(0, 10)
          );
        },
        defaultMessage: () => `${propertyName} must not be in the future`,
      },
    });
  };
}

export const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Jour calendaire (« 2026-10-01 »), stocké à minuit UTC. On garde le jour ÉCRIT, sans passer par
 * l'instant : « 2026-10-01T22:00:00-04:00 » reste le 1er octobre.
 */
export function calendarDate(value: string): Date {
  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

/** Jour calendaire d'une date stockée (AAAA-MM-JJ). */
export function dayKeyOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}
