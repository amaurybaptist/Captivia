'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Smartphone, X } from 'lucide-react';
import { usePathname } from '@/i18n/navigation';
import { Button, Card } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { APP_HOME_PATH } from '@/lib/config';
import { isGuestUser } from '@/lib/guest';
import { dismissInvite, installMode, promptInstall, subscribeInstall, visitAllowsInvite, type InstallMode } from '@/lib/install';

function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribeInstall, installMode, () => null);
}

function InstallContent({ mode, onDeclined }: { mode: Exclude<InstallMode, null>; onDeclined?: () => void }) {
  const t = useTranslations('pwa');
  const install = async () => {
    if (!(await promptInstall())) onDeclined?.();
  };
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-3">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <h2 className="m-0 flex items-center gap-2 text-h4 text-ink">
          <Smartphone size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-accent-text" />
          {t('installTitle')}
        </h2>
        <p className="m-0 text-ui text-ink-2">
          {t('installText')}
          {mode === 'ios' ? ` ${t('installSteps')}` : null}
        </p>
      </div>
      {mode === 'prompt' ? (
        <Button variant="secondary" onClick={() => void install()}>
          {t('installAction')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Invitation à installer, en fin de page « Aujourd'hui » : à partir du deuxième jour, pour un compte
 * dont l'adresse est vérifiée (l'invité et l'adresse à vérifier ont déjà leur bandeau).
 */
export function InstallInvite() {
  const t = useTranslations('pwa');
  const mode = useInstallMode();
  const pathname = usePathname();
  const { user } = useAuth();
  const [allowed, setAllowed] = useState(false);
  const eligible = mode !== null && pathname === APP_HOME_PATH && !!user && !isGuestUser(user) && user.emailVerified !== false;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mémoire de l'appareil (localStorage), lisible après le montage
    if (eligible) setAllowed(visitAllowsInvite());
  }, [eligible]);

  const dismiss = () => {
    dismissInvite();
    setAllowed(false);
  };

  if (!eligible || !allowed) return null;
  return (
    <div className="cv-container noprint pb-8">
      <Card as="section" className="flex items-start gap-3" data-install-invite="">
        <InstallContent mode={mode} onDeclined={dismiss} />
        <button
          type="button"
          aria-label={t('installDismiss')}
          title={t('installDismiss')}
          onClick={dismiss}
          className="-mr-2 -mt-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </Card>
    </div>
  );
}

/** Même proposition, toujours à sa place dans « Compte » tant que l'app n'est pas installée. */
export function InstallCard() {
  const mode = useInstallMode();
  if (!mode) return null;
  return (
    <Card as="section">
      <InstallContent mode={mode} />
    </Card>
  );
}
