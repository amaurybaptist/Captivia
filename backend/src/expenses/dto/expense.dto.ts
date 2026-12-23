import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  registerDecorator,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { OmitType, PartialType } from '@nestjs/swagger';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';
import { CURRENCY_CODES } from '../currencies';

/** CHECK SQL "Expense_category_check". */
export const EXPENSE_CATEGORIES = [
  'food',
  'vet',
  'medication',
  'equipment',
  'grooming',
  'insurance',
  'boarding',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Filtre « dépenses communes » : sans animal. */
export const NO_ANIMAL = 'none';

export const EXPENSES_DEFAULT_LIMIT = 50;
export const EXPENSES_MAX_LIMIT = 200;
export const EXPENSE_MIN_YEAR = 2000;
const DAY_MS = 86_400_000;

/**
 * Jour civil entre 2000 et demain (UTC) : « aujourd'hui » à Auckland est déjà demain pour le serveur.
 */
function IsExpenseDay() {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isExpenseDay',
      target: object.constructor,
      propertyName,
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') return false;
          const tomorrow = new Date(Date.now() + DAY_MS)
            .toISOString()
            .slice(0, 10);
          return value >= `${EXPENSE_MIN_YEAR}-01-01` && value <= tomorrow;
        },
        defaultMessage: () => `${propertyName} must be a past day`,
      },
    });
  };
}

/** Instant passé, avec fuseau. */
function IsPastInstant() {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isPastInstant',
      target: object.constructor,
      propertyName,
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === 'string' &&
          /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) &&
          new Date(value).getTime() >= Date.UTC(EXPENSE_MIN_YEAR, 0, 1) &&
          new Date(value).getTime() <= Date.now(),
        defaultMessage: () => `${propertyName} must be a past instant`,
      },
    });
  };
}

export class CreateExpenseDto {
  /** Choisi par l'appareil : le même envoi répété ne crée qu'une dépense. */
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  id?: string;

  /** Date de saisie d'une dépense supprimée puis rétablie : elle reprend sa place dans la liste. */
  @ValidateIf((_, value) => value !== undefined)
  @IsPastInstant()
  createdAt?: string;

  /** Montant dans la plus petite unité de la devise (centimes d'euro, yens…). */
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountCents: number;

  @IsIn(CURRENCY_CODES)
  currency: string;

  @IsIn(EXPENSE_CATEGORIES)
  category: ExpenseCategory;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsValidDate()
  @IsExpenseDay()
  spentAt: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[\w-]*$/)
  animalId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replaceAll('\0', ' ').replace(/\s+/g, ' ').trim() || null
      : value,
  )
  @IsString()
  @MaxLength(120)
  label?: string | null;
}

/** Champ absent : inchangé ; `null` : animal ou libellé retiré. */
export class UpdateExpenseDto extends PartialType(
  OmitType(CreateExpenseDto, ['id', 'createdAt'] as const),
  { skipNullProperties: false },
) {}

class ExpenseFiltersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(EXPENSE_MIN_YEAR)
  @Max(2100)
  year?: number;

  /** Identifiant d'un de vos animaux, ou `none`. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[\w-]*$/)
  animalId?: string;

  @IsOptional()
  @IsIn(EXPENSE_CATEGORIES)
  category?: ExpenseCategory;
}

export class ListExpensesQueryDto extends ExpenseFiltersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(EXPENSES_MAX_LIMIT)
  limit: number = EXPENSES_DEFAULT_LIMIT;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;
}

export class ExpensesSummaryQueryDto extends ExpenseFiltersDto {
  /** Dernier des douze mois rendus (1 à 12) : le mois en cours de l'utilisateur. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;
}
