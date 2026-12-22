import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { validTimeZone } from '../../notifications/notification-schedule';
import { APP_LOCALES } from '../auth.constants';

/** Langue de l'interface, facultative : une des six, jamais une chaîne libre. */
export function OptionalLocale(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ example: 'fr', enum: APP_LOCALES }),
    IsOptional(),
    IsString(),
    IsIn(APP_LOCALES),
  );
}

/**
 * Fuseau IANA de l'appareil, envoyé à la création d'un compte : les rappels partent à l'heure de la
 * personne. Une valeur que le serveur ne connaît pas (système ancien) est ignorée, pas refusée :
 * elle ne doit jamais empêcher une inscription.
 */
export function DeviceTimeZone(): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ example: 'Europe/Paris' }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' && validTimeZone(value) ? value : undefined,
    ),
    IsOptional(),
    IsString(),
  );
}
