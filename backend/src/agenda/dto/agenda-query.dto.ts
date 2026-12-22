import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { ROUTINE_LOCALES } from '../../routines/dto/routine.dto';

const DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Bornes inclusives `YYYY-MM-DD` ; la validité calendaire et l'amplitude sont contrôlées par le service. */
export class AgendaQueryDto {
  @IsOptional()
  @IsString()
  @Matches(DAY_REGEX, { message: 'from must be a date formatted YYYY-MM-DD' })
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(DAY_REGEX, { message: 'to must be a date formatted YYYY-MM-DD' })
  to?: string;

  @IsOptional()
  @IsString()
  @IsUUID(undefined, { message: 'animalId must be a UUID' })
  animalId?: string;

  /** `full` : rappels personnels et soins oubliés compris. */
  @IsOptional()
  @IsIn(['full'], { message: 'view must be full' })
  view?: 'full';

  /** Langue des noms recommandés (défaut : celle du compte). */
  @IsOptional()
  @IsIn(ROUTINE_LOCALES)
  locale?: string;

  /** `1` : liste des rappels à programmer sur l'appareil. */
  @IsOptional()
  @IsIn(['1'], { message: 'reminders must be 1' })
  reminders?: '1';
}

export class AgendaFeedQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  token?: string;

  /** `0` : sans alerte sur les rendez-vous et les vaccins. */
  @IsOptional()
  @IsIn(['0', '1'], { message: 'alarms must be 0 or 1' })
  alarms?: '0' | '1';
}
