'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import type { PluginListenerHandle } from '@capacitor/core';
import { useAuth } from '@/contexts/AuthContext';
import { CARE_CHANGED_EVENT, CARE_SCHEDULED_EVENT } from '@/lib/care-events';
import { followAppearance } from '@/lib/native-appearance';
import { appRoute, mapWebUrlToAppRoute } from '@/lib/deep-links';
import {
  areLocalRemindersEnabled,
  clearLocalReminders,
  getReminderPermission,
  localReminderRoute,
  markReminderPermissionAsked,
  requestReminderPermission,
  syncLocalReminders,
  wasReminderPermissionAsked,
  type ReminderTexts,
  type SyncResult,
} from '@/lib/local-reminders';
import { forgetNativePushSession, pushNotificationRoute, syncNativePush } from '@/lib/native-push';
import { isNative, tokenStorage } from '@/lib/platform';
import { TOKEN_KEY, readStorage } from '@/lib/session';
import { dropRecoveredPhoto, recoverPhoto, type RestoredResult } from '@/lib/pending-photo';
import { syncPurchasesUser } from '@/lib/purchases';
import { Toast } from '@/components/ui';
import { NotificationPrimer } from './NotificationPrimer';
import { useReminderTexts } from './useReminderTexts';

/**
 * Bouton retour Android : ferme d'abord une fenêtre modale ouverte (Échap, comme au clavier), sinon
 * revient dans l'historique, sinon rend la main à l'écran d'accueil. L'app reste ouverte en arrière-plan,
 * comme le fait Android depuis sa version 12 : la rouvrir ne perd ni la page ni la saisie.
 */
export function handleBackButton(
  canGoBack: boolean,
  { leaveApp, doc = document, history = window.history }: { leaveApp: () => void; doc?: Document; history?: History },
): 'dismiss' | 'back' | 'leave' {
  if (doc.querySelector('[role="dialog"], [role="alertdialog"]')) {
    const target = doc.activeElement ?? doc.body;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    return 'dismiss';
  }
  if (canGoBack) {
    history.back();
    return 'back';
  }
  leaveApp();
  return 'leave';
}

interface BridgeState {
  push: (route: string) => void;
  locale: string;
  token: string | null;
  userId: string | null;
  texts: ReminderTexts;
}

/** Délai de regroupement des changements de soins (ajout d'un animal = plusieurs routines). */
const CARE_DEBOUNCE_MS = 400;

/**
 * Rappels locaux puis push natif (W6-07) : le jeton FCM est enregistré avec la couverture locale
 * qui vient d'être programmée, retiré si les rappels sont coupés ou la permission retirée.
 */
async function syncDevice(state: BridgeState): Promise<SyncResult | null> {
  const { token, userId, texts, locale } = state;
  if (!token || !userId) return null;
  try {
    const result = await syncLocalReminders({ token, userId, texts, prompt: false });
    await syncNativePush(result, { authToken: token, locale }).catch(() => undefined);
    return result;
  } catch {
    return null;
  }
}

/** La permission mérite-t-elle d'être proposée (jamais refusée, jamais proposée, rappels actifs) ? */
async function mayOfferPermission(): Promise<boolean> {
  if ((await getReminderPermission()) !== 'prompt') return false;
  if (await wasReminderPermissionAsked()) return false;
  return areLocalRemindersEnabled();
}

const LAUNCH_URL_KEY = 'captivia.launchUrlHandled';

/**
 * Vrai la première fois par exécution de l'app. Le système rend la même URL de lancement jusqu'à la
 * fermeture : gardé dans sessionStorage, qui survit à un rechargement de la page, pas à l'app.
 */
function takeLaunchUrl(): boolean {
  try {
    if (sessionStorage.getItem(LAUNCH_URL_KEY)) return false;
    sessionStorage.setItem(LAUNCH_URL_KEY, '1');
  } catch {
    // Stockage indisponible : l'URL est traitée.
  }
  return true;
}

/**
 * Pont avec le système, monté une seule fois (`NativeMount`, layout racine), actif seulement dans l'app native :
 * - Universal Links / App Links (`appUrlOpen`) → route de l'app (W6-09) ;
 * - rappels locaux (W6-06) et push natif (W6-07) : synchronisés après la connexion (invité compris),
 *   à chaque retour au premier plan et après tout changement d'un soin ou d'un réglage ; annulés à la
 *   déconnexion ; une notification touchée (locale ou distante) ouvre le soin dans l'agenda ;
 * - permission des notifications : jamais au lancement ; proposée avec une explication préalable
 *   au premier soin créé ou juste après une connexion s'il y a des soins à rappeler (une fois) ;
 * - achats intégrés (W6-08) : compte connecté → RevenueCat `configure` / `logIn` (appUserID = id du
 *   compte) ; invité ou déconnexion → `logOut` ;
 * - photo prise pendant qu'Android fermait l'app (`appRestoredResult`) → l'écran qui l'attendait ;
 * - bouton retour Android ;
 * - barres du système accordées au thème de l'app (`native-appearance.ts`).
 */
export function NativeBridgeEffects() {
  const router = useRouter();
  const locale = useLocale();
  const { user, token, isLoading } = useAuth();
  const texts = useReminderTexts();
  const t = useTranslations('photoPicker');
  const userId = user?.id ?? null;
  const isGuest = user?.isGuest === true;
  const [primerOpen, setPrimerOpen] = useState(false);
  const [primerBusy, setPrimerBusy] = useState(false);
  const [restored, setRestored] = useState<RestoredResult | null>(null);
  const [photoRecovered, setPhotoRecovered] = useState(false);

  const state = useRef<BridgeState | null>(null);
  useEffect(() => {
    state.current = { push: (route) => router.push(route), locale, token, userId, texts };
  });

  const offerPermission = useRef(async () => {
    if (await mayOfferPermission()) setPrimerOpen(true);
  });

  // Barres du système et fond de la fenêtre : suivent le thème choisi dans l'app.
  useEffect(() => followAppearance(), []);

  // Écouteurs natifs : enregistrés une fois, lisent l'état courant via la ref.
  useEffect(() => {
    if (!isNative()) return;
    let disposed = false;
    const handles: PluginListenerHandle[] = [];
    const keep = (handle: PluginListenerHandle) => {
      if (disposed) void handle.remove();
      else handles.push(handle);
    };
    const opened = new Set<string>();
    const openUrl = (url: string) => {
      opened.add(url);
      const current = state.current;
      if (!current) return;
      const route = mapWebUrlToAppRoute(url, { locale: current.locale });
      if (route) current.push(route);
    };

    void (async () => {
      const [{ App }, { LocalNotifications }] = await Promise.all([
        import('@capacitor/app'),
        import('@capacitor/local-notifications'),
      ]);
      if (disposed) return;
      keep(await App.addListener('appUrlOpen', ({ url }) => openUrl(url)));
      keep(
        await App.addListener('appStateChange', ({ isActive }) => {
          if (isActive && state.current) void syncDevice(state.current);
        }),
      );
      keep(
        await App.addListener('backButton', ({ canGoBack }) => {
          handleBackButton(canGoBack, { leaveApp: () => void App.minimizeApp() });
        }),
      );
      keep(
        await LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
          const path = localReminderRoute(notification.extra);
          const current = state.current;
          if (path && current) current.push(appRoute(current.locale, path));
        }),
      );
      if (takeLaunchUrl()) {
        const launch = await App.getLaunchUrl();
        // À froid, `appUrlOpen` a souvent déjà apporté ce même lien.
        if (launch?.url && !disposed && !opened.has(launch.url)) openUrl(launch.url);
      }
      // Émis une fois au démarrage si Android avait fermé l'app pendant une prise de vue. Retenu par
      // Capacitor jusqu'à cette écoute, placée après l'URL de lancement : Android la rejoue alors, et
      // l'écran de la photo doit s'ouvrir en dernier.
      keep(await App.addListener('appRestoredResult', (result) => setRestored(result as RestoredResult)));
    })().catch(() => {
      // Plugin absent (projet natif non synchronisé) : l'app reste utilisable sans ces intégrations.
    });

    // Push natif (W6-07), à part : sans Firebase configuré dans le projet natif, le plugin peut
    // échouer sans priver l'app des autres intégrations.
    void (async () => {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      if (disposed) return;
      keep(
        await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
          const path = pushNotificationRoute(notification.data);
          const current = state.current;
          if (path && current) current.push(appRoute(current.locale, path));
        }),
      );
    })().catch(() => undefined);

    // Soin créé, coché, reporté, modifié ou supprimé, réglage changé : les rappels du téléphone
    // suivent. Seule une création peut proposer la permission (une fois).
    let careTimer: ReturnType<typeof setTimeout> | undefined;
    let created = false;
    const resync = () => {
      clearTimeout(careTimer);
      careTimer = setTimeout(() => {
        const offer = created;
        created = false;
        void (async () => {
          const current = state.current;
          if (!current?.userId) return;
          if ((await getReminderPermission()) === 'granted') await syncDevice(current);
          else if (offer) await offerPermission.current();
        })().catch(() => undefined);
      }, CARE_DEBOUNCE_MS);
    };
    const onCareScheduled = () => {
      created = true;
      resync();
    };
    window.addEventListener(CARE_SCHEDULED_EVENT, onCareScheduled);
    window.addEventListener(CARE_CHANGED_EVENT, resync);

    return () => {
      disposed = true;
      clearTimeout(careTimer);
      window.removeEventListener(CARE_SCHEDULED_EVENT, onCareScheduled);
      window.removeEventListener(CARE_CHANGED_EVENT, resync);
      for (const handle of handles) void handle.remove();
    };
  }, []);

  // Session : synchronise à la connexion, annule à la déconnexion. Après une connexion faite
  // pendant cette exécution (jamais au lancement à froid), la permission est proposée avec une
  // explication s'il y a des soins à rappeler.
  const previousUserId = useRef<string | null>(null);
  const sawSignedOut = useRef(false);
  useEffect(() => {
    if (!isNative() || isLoading) return;
    const previous = previousUserId.current;
    previousUserId.current = userId;
    if (!userId) {
      sawSignedOut.current = true;
      forgetNativePushSession();
      dropRecoveredPhoto();
      if (previous) {
        void clearLocalReminders();
        return;
      }
      // Même sans session vue pendant cette exécution : elle a pu être révoquée app fermée. Une session
      // lue en retard garde ses rappels : sans réseau, ils ne pourraient pas être reprogrammés.
      let superseded = false;
      void tokenStorage.settled().then(() => {
        if (!superseded && !readStorage(TOKEN_KEY)) return clearLocalReminders();
      });
      return () => {
        superseded = true;
      };
    }
    if (userId === previous || !state.current) return;
    const afterSignIn = sawSignedOut.current;
    void syncDevice(state.current).then((result) => {
      if (afterSignIn && result?.outcome === 'no-permission' && (result.planned ?? 0) > 0) {
        return offerPermission.current();
      }
    });
  }, [isLoading, userId]);

  // Photo prise juste avant la fermeture de l'app : rendue à son écran, une fois la session connue.
  useEffect(() => {
    if (!restored || isLoading) return;
    let superseded = false;
    void (async () => {
      if (!userId) {
        // Session lue en retard : l'effet repasse quand elle est connue, sans perdre la photo.
        await tokenStorage.settled();
        if (superseded || readStorage(TOKEN_KEY)) return;
      }
      setRestored(null);
      const path = await recoverPhoto(restored, userId);
      const current = state.current;
      if (!path || !current) return;
      setPhotoRecovered(true);
      current.push(appRoute(current.locale, path));
    })().catch(() => undefined);
    return () => {
      superseded = true;
    };
  }, [restored, isLoading, userId]);

  // Achats intégrés : identité RevenueCat alignée sur la session (jamais pour un invité).
  useEffect(() => {
    if (!isNative() || isLoading) return;
    void syncPurchasesUser(userId ? { id: userId, isGuest } : null).catch(() => undefined);
  }, [isLoading, userId, isGuest]);

  const acceptPrimer = async () => {
    setPrimerBusy(true);
    try {
      if ((await requestReminderPermission()) === 'granted' && state.current) await syncDevice(state.current);
    } finally {
      setPrimerBusy(false);
      setPrimerOpen(false);
    }
  };

  const closePhotoToast = useCallback(() => setPhotoRecovered(false), []);
  const laterPrimer = () => {
    setPrimerOpen(false);
    void markReminderPermissionAsked();
  };

  return (
    <>
      <NotificationPrimer open={primerOpen} busy={primerBusy} onAccept={() => void acceptPrimer()} onLater={laterPrimer} />
      {photoRecovered ? <Toast message={t('recovered')} type="success" onClose={closePhotoToast} /> : null}
    </>
  );
}
