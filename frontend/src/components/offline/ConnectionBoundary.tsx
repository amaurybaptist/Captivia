'use client';

import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CloudOff } from 'lucide-react';
import { usePathname } from '@/i18n/navigation';
import { Button } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import Toast from '@/components/ui/Toast';
import { API_URL } from '@/lib/config';
import { getOfflineStatus, getServerOfflineStatus, noteLive, resetSavedAt, subscribeOfflineStatus } from '@/lib/offline/status';
import { keepPagesOffline } from '@/lib/service-worker';

/** Reprises de contact avec l'API quand elle ne répond pas (la mise en route de l'hébergement prend jusqu'à une minute). */
const RETRY_DELAYS_MS = [8_000, 15_000, 30_000, 60_000];
/** Attente après l'affichage d'une page avant de la garder hors ligne : le contenu passe d'abord. */
const KEEP_PAGE_DELAY_MS = 3_000;
const TOAST_MS = 6_000;

/**
 * Contenu de l'app et état de sa connexion (docs/OFFLINE.md) : mention « Hors ligne, données du … »
 * en tête de page, refus des écritures sans réseau, retour aux données à jour quand l'API répond.
 */
export function ConnectionBoundary({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const locale = useLocale();
  const pathname = usePathname();
  const { offline, unreachable, savedAt, refusedWrites, lastWriteSent, heldUntil } = useSyncExternalStore(subscribeOfflineStatus, getOfflineStatus, getServerOfflineStatus);
  const { user } = useAuth();
  const [generation, setGeneration] = useState(0);
  // Fin de session ou autre compte : la page repart de zéro, sans rien garder de ce qu'elle affichait.
  // L'arrivée d'une session (chargement, connexion) et l'invité devenu compte gardent la page.
  const account = user?.id ?? null;
  const [shownAccount, setShownAccount] = useState(account);
  if (account !== shownAccount) {
    setShownAccount(account);
    if (shownAccount !== null) setGeneration((value) => value + 1);
  }
  const [dismissedWrites, setDismissedWrites] = useState(refusedWrites);
  const content = useRef<HTMLDivElement>(null);
  /** Une saisie en cours sur la page : ne jamais la perdre en actualisant. */
  const edited = useRef(false);
  const refreshed = useRef(false);

  useEffect(() => {
    resetSavedAt();
    edited.current = false;
    refreshed.current = false;
  }, [pathname]);

  // L'adresse d'une fiche cite l'animal : sans session, elle ne se garde pas.
  const keepable = account !== null || !/^\/mes-animaux\/./.test(pathname);
  useEffect(() => {
    if (!keepable) return;
    const timer = setTimeout(() => void keepPagesOffline(window.location.pathname), KEEP_PAGE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pathname, account, keepable]);

  useEffect(() => {
    const node = content.current;
    const onInput = () => {
      edited.current = true;
    };
    node?.addEventListener('input', onInput);
    return () => node?.removeEventListener('input', onInput);
  }, []);

  /** Recharge la page affichée, sans recharger l'app : ses données sont redemandées. */
  const refresh = useCallback(() => {
    refreshed.current = true;
    edited.current = false;
    resetSavedAt();
    setGeneration((value) => value + 1);
  }, []);

  const back = !offline && !unreachable && savedAt !== null;
  useEffect(() => {
    if (!back || edited.current || refreshed.current || window.scrollY > 240 || document.querySelector('[role="dialog"]')) return;
    refresh();
  }, [back, refresh]);

  useEffect(() => {
    if (!unreachable || offline) return;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;
    const plan = () => {
      timer = setTimeout(async () => {
        try {
          if (document.visibilityState === 'visible' && (await fetch(`${API_URL}/health`, { cache: 'no-store' })).ok) {
            noteLive();
            return;
          }
        } catch {
          // Toujours injoignable : nouvel essai plus tard.
        }
        plan();
      }, RETRY_DELAYS_MS[Math.min(attempt++, RETRY_DELAYS_MS.length - 1)]);
    };
    plan();
    return () => clearTimeout(timer);
  }, [unreachable, offline]);

  const date = savedAt === null ? null : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(savedAt);
  let message: string | null = null;
  if (offline) message = date ? t('offline.saved', { date }) : t('offline.notice');
  else if (date) message = unreachable ? t('offline.unreachable', { date }) : t('offline.back', { date });

  if (date && heldUntil) {
    const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${heldUntil}T00:00:00Z`));
    message += ` ${t('offline.agendaUntil', { date: day })}`;
  }

  return (
    <>
      {/* Région annoncée toujours présente : son changement est lu, pas seulement son apparition. */}
      <div aria-live="polite" className="noprint" data-connection={message ? (offline ? 'offline' : unreachable ? 'unreachable' : 'back') : 'live'}>
        {message ? (
          <div className="border-b border-line bg-sunken text-ink">
            <div className="cv-container flex flex-wrap items-center gap-x-3 py-1 text-ui">
              <CloudOff size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-ink-2" />
              <p className="m-0 min-w-0 flex-1 py-2 leading-snug">{message}</p>
              {!offline ? (
                <Button size="sm" variant="quiet" onClick={refresh}>
                  {t('offline.refresh')}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      <div ref={content} className="contents">
        <Fragment key={generation}>{children}</Fragment>
      </div>
      {refusedWrites > dismissedWrites ? (
        <Toast key={refusedWrites} type="error" duration={TOAST_MS} message={t(lastWriteSent ? 'apiErrors.offlineSent' : 'apiErrors.offlineWrite')} onClose={() => setDismissedWrites(refusedWrites)} />
      ) : null}
    </>
  );
}

export default ConnectionBoundary;
