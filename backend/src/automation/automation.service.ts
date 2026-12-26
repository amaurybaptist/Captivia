import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { CareChanges } from '../notifications/care-changes';
import { NotificationsSchedulerService } from '../notifications/notifications-scheduler.service';
import { readAutomationConfig } from './automation.config';

const REGISTER_TIMEOUT_MS = 5_000;
const REGISTER_RETRIES_MS = [5_000, 15_000, 60_000] as const;
const DEBOUNCE_MS = 1_000;
/** Le cron local garde la main durant l'activité ; le réveil externe est son filet de secours. */
const CHANGE_WAKE_DELAY_MS = 60_000;
/** Le Worker borne son alarme à 24 h ; marge pour changement d'heure et horloges. */
const MAX_WAKE_HORIZON_MS = 23 * 60 * 60_000;

/**
 * Pont entre le planificateur existant et l'alarme durable externe.
 * Seul un instant UTC anonyme est transmis ; ni compte, ni contenu de soin, ni accès à la base.
 */
@Injectable()
export class AutomationService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(AutomationService.name);
  private readonly config = readAutomationConfig();
  private unsubscribe?: () => void;
  private timer?: ReturnType<typeof setTimeout>;
  private pendingAt: number | null = null;
  private postedAt: number | null = null;
  private retryCount = 0;
  private publishing = false;
  private stopped = false;
  private running = false;
  private maintenanceAt: number | null = null;

  constructor(
    private readonly reminders: NotificationsSchedulerService,
    private readonly maintenance: MaintenanceService,
    private readonly changes: CareChanges,
  ) {}

  get tickSecret(): string | null {
    return this.config?.tickSecret ?? null;
  }

  onApplicationBootstrap(): void {
    if (!this.config) {
      if (process.env.AUTOMATION_ENABLED === 'true') {
        this.logger.warn(
          'Planification externe non activée : vérifier les réglages AUTOMATION_SECRET, SCHEDULER_SECRET et SCHEDULER_URL.',
        );
      }
      return;
    }
    if (process.env.NODE_ENV === 'test') return;
    this.unsubscribe = this.changes.subscribe({
      marked: () => {
        if (this.reminders.enabled) {
          this.requestWake(Date.now() + CHANGE_WAKE_DELAY_MS);
        }
      },
      reconciled: () => {
        // Le résultat du POST contient déjà le prochain réveil.
        if (!this.running) this.requestWake(this.nextWakeAt());
      },
    });
    // Au démarrage, ne bloque ni l'HTTP ni la veille de Neon : l'alarme se charge
    // de rattraper une éventuelle échéance non planifiée, dans la minute.
    if (this.reminders.enabled || this.maintenance.enabled) {
      this.requestWake(Date.now() + CHANGE_WAKE_DELAY_MS);
    }
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.unsubscribe?.();
  }

  /** Le worker peut retenter après 503 : les réservations des rappels sont en base. */
  async tick(): Promise<{ nextWakeAt: number | null }> {
    if (this.running || this.reminders.busy) {
      throw new ServiceUnavailableException('Automation busy');
    }
    this.running = true;
    try {
      if (this.reminders.enabled) {
        await this.reminders.tick();
        if (this.reminders.busy) {
          throw new ServiceUnavailableException('Automation busy');
        }
      }
      if (
        this.maintenance.enabled &&
        (this.maintenanceAt === null || this.maintenanceAt <= Date.now())
      ) {
        this.maintenanceAt = (
          await this.maintenance.runDailyOnce()
        ).nextWakeAt.getTime();
      }
      return { nextWakeAt: this.nextWakeAt() };
    } catch {
      // Ne pas renvoyer succès avec une ancienne échéance : le worker réessaie.
      throw new ServiceUnavailableException('Automation retry');
    } finally {
      this.running = false;
    }
  }

  private nextWakeAt(now = Date.now()): number | null {
    const next = [
      this.reminders.enabled ? this.reminders.nextWakeAt?.getTime() : null,
      this.maintenance.enabled
        ? (this.maintenanceAt ?? now + CHANGE_WAKE_DELAY_MS)
        : null,
    ].filter(
      (value): value is number =>
        typeof value === 'number' && Number.isFinite(value),
    );
    return next.length
      ? Math.max(now + 1_000, Math.min(now + MAX_WAKE_HORIZON_MS, ...next))
      : null;
  }

  private requestWake(at: number | null): void {
    if (!this.config || this.stopped || at === null || !Number.isFinite(at))
      return;
    const now = Date.now();
    const candidate = Math.max(now + 1_000, at);
    // Une alarme antérieure encore à venir suffit : le worker ne décale jamais
    // une échéance vers le futur à cause d'une inscription concurrente.
    if (
      this.postedAt !== null &&
      this.postedAt > now &&
      this.postedAt <= candidate
    ) {
      return;
    }
    this.pendingAt = Math.min(this.pendingAt ?? Infinity, candidate);
    this.arm(DEBOUNCE_MS);
  }

  private arm(delay: number): void {
    if (this.timer || this.publishing || this.stopped) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.publish();
    }, delay);
    this.timer.unref();
  }

  private async publish(): Promise<void> {
    if (!this.config || this.stopped || this.pendingAt === null) return;
    const at = Math.max(Date.now() + 1_000, this.pendingAt);
    this.pendingAt = null;
    this.publishing = true;
    let delay: number = DEBOUNCE_MS;
    try {
      const response = await fetch(this.config.registrationUrl, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(REGISTER_TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${this.config.registrationSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ nextWakeAt: at }),
      });
      if (!response.ok) throw new Error('registration failed');
      // Libère la connexion sans interpréter de réponse distante.
      await response.body?.cancel();
      this.postedAt = at;
      this.retryCount = 0;
    } catch {
      if (this.retryCount < REGISTER_RETRIES_MS.length) {
        this.pendingAt = Math.min(at, this.pendingAt ?? Infinity);
        delay = REGISTER_RETRIES_MS[this.retryCount++];
      } else {
        this.logger.warn(
          'Inscription du prochain réveil non confirmée ; contrôle périodique externe requis.',
        );
        this.retryCount = 0;
      }
    } finally {
      this.publishing = false;
      if (this.pendingAt !== null) this.arm(delay);
    }
  }
}
