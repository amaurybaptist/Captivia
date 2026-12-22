import { IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { DeviceTimeZone, OptionalLocale } from './device-fields.decorator';
import { RegisterDto } from './register.dto';

/** Corps de POST /auth/guest : tout est facultatif (aucune donnée personnelle). */
export class CreateGuestDto {
  @OptionalLocale()
  locale?: string;

  @DeviceTimeZone()
  timezone?: string;
}

/**
 * Corps de POST /auth/upgrade : mêmes champs et mêmes règles que l'inscription (e-mail normalisé,
 * mot de passe, CGU et âge obligatoires).
 */
export class UpgradeGuestDto extends RegisterDto {}

/** Corps de POST /auth/claim-guest : preuve de possession de la session invitée. */
export class ClaimGuestDto {
  @ApiProperty({
    description: 'Refresh token courant de la session invitée à rattacher.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  guestRefreshToken: string;
}
