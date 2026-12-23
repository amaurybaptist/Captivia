import {
  BadRequestException,
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const NULL_CHAR = '\u0000';
/** Aucun corps légitime n'est aussi imbriqué ; au-delà, la validation épuiserait la pile (500). */
const MAX_DEPTH = 32;

function hasNullChar(value: unknown, depth = 0): boolean {
  if (typeof value === 'string') return value.includes(NULL_CHAR);
  if (!value || typeof value !== 'object') return false;
  if (Buffer.isBuffer(value)) return false;
  if (depth > MAX_DEPTH) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'BODY_TOO_DEEP',
      message: 'The request body is nested too deeply.',
    });
  }
  if (Array.isArray(value)) return value.some((v) => hasNullChar(v, depth + 1));
  return Object.entries(value).some(
    ([key, v]) => key.includes(NULL_CHAR) || hasNullChar(v, depth + 1),
  );
}

/**
 * PostgreSQL ne stocke pas U+0000 : toute chaîne qui en contient finissait en erreur 500. Refusée
 * (400) plutôt que nettoyée, pour ne jamais modifier en silence une saisie (mot de passe…).
 */
@Injectable()
export class RejectNullBytesMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    if (/%00/.test(req.originalUrl ?? '') || hasNullChar(req.body)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_CHARACTER',
        message: 'Null characters are not allowed.',
      });
    }
    next();
  }
}
