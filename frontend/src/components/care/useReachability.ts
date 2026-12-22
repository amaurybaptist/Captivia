'use client';

import { useCallback, useEffect, useState } from 'react';
import { areLocalRemindersEnabled, getReminderPermission } from '@/lib/local-reminders';
import { isNative } from '@/lib/platform';
import { loadCapabilities, type NotificationCapabilities } from '@/lib/reminder-settings';
import { needsHomeScreen } from '@/lib/web-app';
import { isWebPushSupported, resolvePushStatus, type PushStatus } from '@/lib/web-push';

/**
 * Le geste qui remet les rappels en route sur l'appareil tenu en main :
 *  - `phone`      app : autoriser les notifications du téléphone ;
 *  - `browser`    navigateur : activer les notifications ;
 *  - `blocked`    navigateur : notifications refusées, à rouvrir dans ses réglages ;
 *  - `homeScreen` iPhone : ajouter d'abord le site à l'écran d'accueil ;
 *  - `email`      confirmer l'adresse ;
 *  - `account`    essai sans compte : en créer un ;
 *  - `settings`   rien à faire d'ici : les réglages expliquent.
 */
export type ReachFix = 'phone' | 'browser' | 'blocked' | 'homeScreen' | 'email' | 'account' | 'settings';

export interface ReachabilityState {
  capabilities: NotificationCapabilities | null;
  pushStatus: PushStatus | null;
  status: 'loading' | 'ready' | 'error';
  /** Aucun rappel n'arrive nulle part. */
  unreachable: boolean;
  fix: ReachFix | null;
  refresh: () => Promise<void>;
}

export function reachFix(
  { push, email, reachability }: NotificationCapabilities,
  pushStatus: PushStatus,
  device: { native: boolean; homeScreen: boolean },
): ReachFix {
  if (device.native) return 'phone';
  if (push && device.homeScreen) return 'homeScreen';
  if (push && pushStatus === 'unsubscribed') return 'browser';
  if (email && reachability.email === 'unverified') return 'email';
  if (push && pushStatus === 'denied') return 'blocked';
  if (reachability.email === 'none') return 'account';
  return 'settings';
}

/** Texte de `care.reach.text` : l'e-mail n'est cité que s'il peut servir. */
export const reachText = (fix: ReachFix, capabilities: NotificationCapabilities | null) =>
  fix === 'browser' && !(capabilities?.email && capabilities.reachability.email === 'verified') ? 'browserOnly' : fix;

/** Ce qui peut prévenir la personne, vu du serveur et de l'appareil. `token` null : rien à lire. */
export function useReachability(token: string | null): ReachabilityState {
  const [state, setState] = useState<Omit<ReachabilityState, 'refresh'>>({
    capabilities: null,
    pushStatus: null,
    status: 'loading',
    unreachable: false,
    fix: null,
  });

  const read = useCallback(
    async (fresh: boolean) => {
      if (!token) return null;
      const native = isNative();
      const capabilities = await loadCapabilities(token, { fresh });
      const pushStatus = isWebPushSupported()
        ? await resolvePushStatus(capabilities.push ? capabilities.publicKey : null, token)
        : 'unsupported';
      // Dans l'app, les rappels du téléphone sonnent sans le serveur.
      const covered = native && (await areLocalRemindersEnabled()) && (await getReminderPermission()) === 'granted';
      const unreachable = capabilities.reachability?.reachable === false && !covered;
      return {
        capabilities,
        pushStatus,
        status: 'ready' as const,
        unreachable,
        fix: unreachable ? reachFix(capabilities, pushStatus, { native, homeScreen: needsHomeScreen() }) : null,
      };
    },
    [token],
  );

  useEffect(() => {
    let cancelled = false;
    read(false)
      .then((next) => {
        if (!cancelled && next) setState(next);
      })
      .catch(() => {
        if (!cancelled) setState((previous) => ({ ...previous, status: 'error' }));
      });
    return () => {
      cancelled = true;
    };
  }, [read]);

  const refresh = useCallback(async () => {
    try {
      const next = await read(true);
      if (next) setState(next);
    } catch {
      setState((previous) => ({ ...previous, status: previous.capabilities ? 'ready' : 'error' }));
    }
  }, [read]);

  return { ...state, refresh };
}
