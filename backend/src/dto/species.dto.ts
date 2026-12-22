import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsString,
  Matches,
  MaxLength,
  ValidateBy,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Langues de l'interface. */
export const CONTENT_LOCALES = ['fr', 'en', 'es', 'de', 'it', 'pt'] as const;

export class SearchSpeciesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000)
  offset?: number = 0;

  /** Classe GBIF du groupe choisi (Mammalia, Aves, Reptilia…). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  class?: string;

  /** `catalog` : fiches Captivia (défaut) ; `gbif` : taxonomie mondiale, à la demande. */
  @IsOptional()
  @IsIn(['catalog', 'gbif'])
  source?: 'catalog' | 'gbif';
}

export class SpeciesLocaleDto {
  /** Langue préférée du contenu ; sans traduction, chaque section revient en français. */
  @IsOptional()
  @IsIn(CONTENT_LOCALES)
  locale?: string;
}

export class GetSpeciesDto {
  @IsNotEmpty()
  @IsString()
  // Numérique strict (ID GBIF positif, sans zéros en tête ni '0') :
  // centralise ici la regex qui n'était appliquée que sur une seule route.
  @Matches(/^[1-9]\d*$/, {
    message: 'id must be a positive numeric string',
  })
  // Au-delà d'un entier PostgreSQL, la lecture échouait en erreur 500.
  @ValidateBy({
    name: 'isSpeciesId',
    validator: {
      validate: (value: unknown) => Number(value) <= 2_147_483_647,
      defaultMessage: () => 'id is out of range',
    },
  })
  id: string;
}

export class ConservationStatusDto {
  @IsNotEmpty()
  @IsString()
  qid: string;

  @IsOptional()
  @IsIn(['iucn', 'cites', 'berne', 'cms'])
  statusType?: string;
}
