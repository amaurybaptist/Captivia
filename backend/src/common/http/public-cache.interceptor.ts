import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import type { Response } from 'express';
import { Observable, tap } from 'rxjs';

/** Catalogue public : une heure sans rappel, puis une journée servie pendant la relecture. */
export const PUBLIC_CATALOG_CACHE =
  'public, max-age=3600, stale-while-revalidate=86400';

/**
 * Réponse incomplète (fournisseur en panne) : la garder une heure dans le navigateur
 * prolongerait la panne pour la personne.
 */
export function isPartialAnswer(body: unknown): boolean {
  if (body === null || body === undefined) return true;
  if (typeof body !== 'object') return false;
  const answer = body as {
    degraded?: unknown;
    stale?: unknown;
    pubmedAvailable?: unknown;
    speciesPlus?: { status?: unknown };
  };
  return (
    answer.degraded === true ||
    answer.stale === true ||
    answer.pubmedAvailable === false ||
    answer.speciesPlus?.status === 'unavailable'
  );
}

@Injectable()
export class PublicCacheInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    // Posé après le traitement : une erreur (404, 503) ne porte jamais l'en-tête.
    return next.handle().pipe(
      tap((body) => {
        if (!isPartialAnswer(body)) {
          response.setHeader('Cache-Control', PUBLIC_CATALOG_CACHE);
        }
      }),
    );
  }
}

/**
 * Lecture publique du catalogue, identique pour tout le monde. Jamais sur une route qui dépend
 * du compte.
 */
export const PublicCache = () =>
  applyDecorators(UseInterceptors(PublicCacheInterceptor));
