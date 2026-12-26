import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';

/**
 * Comptes dont les données viennent de changer sur cette instance : leurs rappels du jour sont
 * recalculés à la minute suivante. Le planificateur n'a donc pas à interroger la base en boucle
 * pour découvrir un traitement ajouté à 10 h pour 14 h.
 */
interface CareChangesListener {
  marked(): void;
  reconciled(): void;
}

@Injectable()
export class CareChanges {
  private readonly users = new Set<string>();
  private readonly listeners = new Set<CareChangesListener>();

  subscribe(listener: CareChangesListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Le planificateur vient de calculer ses prochaines échéances. */
  reconciled(): void {
    this.listeners.forEach((listener) => listener.reconciled());
  }

  mark(userId: string): void {
    this.users.add(userId);
    this.listeners.forEach((listener) => listener.marked());
  }

  get pending(): boolean {
    return this.users.size > 0;
  }

  /** Comptes à recalculer ; la liste est vidée. */
  take(): string[] {
    const ids = [...this.users];
    this.users.clear();
    return ids;
  }
}

/** Note le compte de chaque requête d'écriture réussie, quelle que soit la route. */
@Injectable()
export class CareChangesInterceptor implements NestInterceptor {
  constructor(private readonly changes: CareChanges) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context
      .switchToHttp()
      .getRequest<{ method: string; user?: { id?: string } }>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next.handle();
    return next.handle().pipe(
      tap(() => {
        if (req.user?.id) this.changes.mark(req.user.id);
      }),
    );
  }
}
