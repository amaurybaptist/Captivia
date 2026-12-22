import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH } from '../auth.constants';
import { NormalizeEmail } from './normalize-email.decorator';

/** Corps de POST /auth/change-email. */
export class ChangeEmailDto {
  @ApiProperty({ example: 'jane.new@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(EMAIL_MAX_LENGTH)
  newEmail: string;

  @ApiProperty({ description: 'Mot de passe actuel.' })
  @IsString()
  @MinLength(1)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password: string;
}

/** Corps de POST /auth/confirm-email-change. */
export class ConfirmEmailChangeDto {
  @ApiProperty({ description: 'Jeton reçu à la nouvelle adresse.' })
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  token: string;
}
