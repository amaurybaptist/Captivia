'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { loadReminderSettings, saveReminderSettings } from '@/lib/reminder-settings';
import { deviceTimeZone, formatTime, sameClock } from '@/lib/zoned-time';

const KEPT_KEY = 'captivia:time-zone-kept';

const readKept = () => {
  try {
    return localStorage.getItem(KEPT_KEY);
  } catch {
    return null;
  }
};

/**
 * L'appareil n'est pas à l'heure du compte (voyage, déménagement) : propose de faire suivre
 * l'agenda et les rappels. Jamais d'office : en voyage, on garde souvent l'heure de la maison. Une
 * réponse vaut pour ce couple de fuseaux ; la question ne revient qu'au voyage suivant.
 */
export function TimeZonePrompt() {
  const t = useTranslations('care.timeZone');
  const locale = useLocale();
  const pathname = usePathname();
  const { user, token } = useAuth();
  const [zones, setZones] = useState<{ account: string; device: string; now: Date } | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');
  const signedIn = Boolean(user && token);

  useEffect(() => {
    const device = deviceTimeZone();
    if (!signedIn || !token || !device) return;
    let cancelled = false;
    loadReminderSettings(token)
      .then(({ timeZone }) => {
        if (cancelled) return;
        const now = new Date();
        const same = sameClock(timeZone, device, now) || readKept() === `${timeZone}|${device}`;
        setZones(same ? null : { account: timeZone, device, now });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, token, pathname]);

  if (!signedIn || !token || !zones) return null;

  const keep = () => {
    try {
      localStorage.setItem(KEPT_KEY, `${zones.account}|${zones.device}`);
    } catch {
      // stockage indisponible : la question reviendra à la prochaine visite
    }
    setZones(null);
  };
  const follow = async () => {
    setState('saving');
    try {
      await saveReminderSettings(token, { timeZone: zones.device });
      setZones(null);
      setState('idle');
    } catch {
      setState('error');
    }
  };

  const link =
    'min-h-11 rounded-control px-2 font-medium transition-colors hover:bg-sunken disabled:opacity-60';
  return (
    <div role="status" className="noprint w-full border-b border-line bg-info-soft text-ink">
      <div className="cv-container flex flex-wrap items-center gap-x-4 py-1 text-ui">
        <p className="m-0 min-w-0 flex-[1_1_16rem] py-2">
          {state === 'error'
            ? t('error')
            : t('text', { device: formatTime(zones.now, locale, zones.device), account: formatTime(zones.now, locale, zones.account) })}
        </p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => void follow()} disabled={state === 'saving'} className={`${link} text-ink underline decoration-1 underline-offset-[0.18em]`}>
            {t('follow')}
          </button>
          <button type="button" onClick={keep} disabled={state === 'saving'} className={`${link} text-ink-2 hover:text-ink`}>
            {t('keep')}
          </button>
        </div>
      </div>
    </div>
  );
}
