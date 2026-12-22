import type { Logger } from '@nestjs/common';

/**
 * Travaux lancés sans faire attendre la réponse HTTP (alerte par e-mail, notification push). Une
 * erreur est journalisée, jamais propagée ; `settled()` attend la fin des travaux en cours (arrêt
 * de l'application, tests).
 */
export class BackgroundTasks {
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly logger: Logger) {}

  run(what: string, work: () => Promise<unknown>): void {
    const task: Promise<void> = Promise.resolve()
      .then(work)
      .then(
        () => undefined,
        (error: unknown) =>
          this.logger.warn(
            `${what} en échec : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
          ),
      )
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  async settled(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }
}
