import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  registerDecorator,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { OmitType, PartialType } from '@nestjs/swagger';
import { IsValidDate } from '../../animals/dto/is-valid-date.decorator';

export const READINGS_DEFAULT_LIMIT = 50;
export const READINGS_MAX_LIMIT = 200;

/** Mesures d'un relevé : au moins une est exigée (CHECK SQL "EnvironmentReading_values_check"). */
export const READING_VALUE_FIELDS = [
  'temperatureC',
  'hotspotC',
  'humidity',
  'ph',
  'ammonia',
  'nitrite',
  'nitrate',
  'gh',
  'kh',
  'salinity',
  'waterChangePercent',
] as const;

/** Une montre d'appareil peut avancer un peu ; au-delà, la date du relevé est une erreur de saisie. */
const CLOCK_TOLERANCE_MS = 60 * 60 * 1000;
const EARLIEST = Date.UTC(2000, 0, 1);

/** Instant avec fuseau (« 2026-12-22T18:05:00+01:00 »), ni avant 2000 ni dans le futur. */
function IsReadingInstant() {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isReadingInstant',
      target: object.constructor,
      propertyName,
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') return false;
          // Sans fuseau, le serveur lirait l'heure en UTC : le relevé serait décalé.
          if (!/T\d{2}:\d{2}.*(Z|[+-]\d{2}:?\d{2})$/i.test(value)) return false;
          const time = new Date(value).getTime();
          return time >= EARLIEST && time <= Date.now() + CLOCK_TOLERANCE_MS;
        },
        defaultMessage: () =>
          `${propertyName} must be a past date-time with a time zone`,
      },
    });
  };
}

/**
 * Nombre facultatif, `null` pour l'effacer. Jamais de conversion implicite : un champ vide (`""`)
 * deviendrait 0, donc « zéro ammoniac ».
 */
function OptionalNumber(min: number, max: number) {
  return (target: object, key: string) => {
    IsOptional()(target, key);
    IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 })(
      target,
      key,
    );
    Min(min)(target, key);
    Max(max)(target, key);
  };
}

/** Bornes identiques aux CHECK SQL de la table "EnvironmentReading". */
export class CreateEnvironmentReadingDto {
  /** Choisi par l'appareil : le même envoi répété ne crée qu'un relevé. */
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  id?: string;

  /** Absent : maintenant. */
  @ValidateIf((_, value) => value !== undefined)
  @IsDateString()
  @IsValidDate()
  @IsReadingInstant()
  takenAt?: string;

  @OptionalNumber(-20, 80)
  temperatureC?: number | null;

  @OptionalNumber(-20, 100)
  hotspotC?: number | null;

  @OptionalNumber(0, 100)
  humidity?: number | null;

  @OptionalNumber(0, 14)
  ph?: number | null;

  @OptionalNumber(0, 100)
  ammonia?: number | null;

  @OptionalNumber(0, 100)
  nitrite?: number | null;

  @OptionalNumber(0, 1000)
  nitrate?: number | null;

  @OptionalNumber(0, 100)
  gh?: number | null;

  @OptionalNumber(0, 100)
  kh?: number | null;

  @OptionalNumber(0.9, 1.1)
  salinity?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  waterChangePercent?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.replaceAll('\0', ' ').trim() || null
      : value,
  )
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

/** Champ absent : inchangé ; `null` : effacé (sauf la date, toujours présente). */
export class UpdateEnvironmentReadingDto extends PartialType(
  OmitType(CreateEnvironmentReadingDto, ['id'] as const),
  { skipNullProperties: false },
) {}

export class ListEnvironmentReadingsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(READINGS_MAX_LIMIT)
  limit: number = READINGS_DEFAULT_LIMIT;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  /** Relevés pris à partir de cet instant (période d'une courbe). */
  @IsOptional()
  @IsDateString()
  @IsValidDate()
  from?: string;
}
