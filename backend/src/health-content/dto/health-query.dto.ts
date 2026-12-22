import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class HealthQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  disease?: string;

  /** Code langue à 2 lettres (fr, en…). */
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z]{2}$/, {
    message: 'locale must be a 2-letter language code',
  })
  locale?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  @Type(() => Number)
  limit?: number;
}
