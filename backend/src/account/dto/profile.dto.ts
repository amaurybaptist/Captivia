import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { OptionalLocale } from '../../auth/dto/device-fields.decorator';
import { validTimeZone } from '../../notifications/notification-schedule';

@ValidatorConstraint({ name: 'ianaTimeZone' })
class IanaTimeZone implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && validTimeZone(value);
  }
  defaultMessage(): string {
    return 'timezone must be an IANA time zone';
  }
}

/** Corps de PATCH /users/me : seuls la langue et le fuseau se changent ainsi. */
export class UpdateProfileDto {
  @OptionalLocale()
  locale?: string;

  @ApiPropertyOptional({ example: 'Europe/Paris' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Validate(IanaTimeZone)
  timezone?: string;
}

/** Corps de POST /users/me/terms. */
export class AcceptTermsDto {
  @ApiProperty({ description: 'Version des conditions affichée et acceptée.' })
  @IsString()
  @MaxLength(32)
  version: string;
}
