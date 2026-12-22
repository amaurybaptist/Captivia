import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';

/**
 * Création et modification d'une fonction Premium. Jamais sur la lecture ni la suppression : à la
 * fin de l'abonnement, ce qui a été écrit reste lisible, exportable et supprimable (docs/PRODUCT.md).
 * Après JwtAuthGuard : l'utilisateur vient de la base, pas du jeton.
 */
@Injectable()
export class PremiumGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: { isPremium?: boolean } }>();
    if (request.user?.isPremium !== true) {
      throw new ForbiddenException({
        code: 'PREMIUM_REQUIRED',
        message: 'Cette fonction est réservée aux membres Premium.',
      });
    }
    return true;
  }
}
