import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** Longueur maximale des termes de recherche transmis à Open Pet Food Facts. */
export const FOOD_QUERY_MAX_LENGTH = 100;

/** Paramètre de route `:species` de /food/species/:species. */
export class FoodSpeciesParamDto {
  @IsString()
  @MinLength(1)
  @MaxLength(FOOD_QUERY_MAX_LENGTH)
  species: string;
}

export class FoodSpeciesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  type?: string;
}
