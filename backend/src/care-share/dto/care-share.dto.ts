import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { OptionalNotNull } from '../../common/dto/field-rules';
import { FreeText, SingleLine } from '../../common/dto/text-rules';
import { CARE_SHARE_TOKEN, MAX_SHARE_ANIMALS } from '../care-share.policy';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const IsDay = () =>
  Matches(DAY, { message: '$property must be a day (YYYY-MM-DD)' });

/** Ce que la personne qui garde pourra lire ; `null` efface un champ facultatif. */
class CareShareTextsDto {
  @IsOptional()
  @FreeText()
  @IsString()
  @MaxLength(3000)
  instructions?: string | null;

  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(80)
  contactName?: string | null;

  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(40)
  contactPhone?: string | null;

  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(80)
  vetName?: string | null;

  @IsOptional()
  @SingleLine()
  @IsString()
  @MaxLength(40)
  vetPhone?: string | null;
}

export class CreateCareShareDto extends CareShareTextsDto {
  @SingleLine()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label: string;

  @IsDay()
  @IsISO8601({ strict: true })
  startsOn: string;

  @IsDay()
  @IsISO8601({ strict: true })
  endsOn: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SHARE_ANIMALS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  animalIds: string[];

  @OptionalNotNull()
  @IsBoolean()
  canCheck?: boolean;
}

/** Modification partielle : le lien déjà envoyé continue de marcher. */
export class UpdateCareShareDto extends CareShareTextsDto {
  @OptionalNotNull()
  @SingleLine()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label?: string;

  @OptionalNotNull()
  @IsDay()
  @IsISO8601({ strict: true })
  startsOn?: string;

  @OptionalNotNull()
  @IsDay()
  @IsISO8601({ strict: true })
  endsOn?: string;

  @OptionalNotNull()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SHARE_ANIMALS)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  animalIds?: string[];

  @OptionalNotNull()
  @IsBoolean()
  canCheck?: boolean;
}

/** Le jeton voyage dans le corps, jamais dans l'adresse. */
export class CareShareTokenDto {
  @IsString()
  @Matches(CARE_SHARE_TOKEN, { message: 'token is invalid' })
  token: string;
}

export class CareShareViewDto extends CareShareTokenDto {
  @IsOptional()
  @IsIn(['fr', 'en', 'es', 'de', 'it', 'pt'])
  locale?: string;
}

export class CareSharePhotoDto extends CareShareTokenDto {
  @IsUUID()
  animalId: string;
}

export class CareShareCheckDto extends CareShareTokenDto {
  /** Identifiant du soin, tel que la page l'a reçu. */
  @IsString()
  @MaxLength(200)
  @Matches(
    /^(routine|medication):[\w-]{1,100}:\d{4}-\d{2}-\d{2}T[\d:.]{5,12}Z$/,
    { message: 'itemId is invalid' },
  )
  itemId: string;

  @IsBoolean()
  done: boolean;
}

export class CareShareNoteDto extends CareShareTokenDto {
  @FreeText()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  note: string;

  @IsOptional()
  @IsUUID()
  animalId?: string | null;
}
