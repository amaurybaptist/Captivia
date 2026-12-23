'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { copyText } from '@/lib/clipboard';
import { buildFeedUrl, getCalendarTokenStatus, regenerateCalendarToken, revokeCalendarToken } from '@/lib/agenda';
import { Badge, Button, Card, Field, cx } from '@/components/ui';

const FEED_URL_KEY = 'captivia:agenda-feed-url';

function readCachedFeedUrl(userId: string | undefined): string | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(FEED_URL_KEY);
    const parsed = raw ? (JSON.parse(raw) as { userId?: string; url?: string }) : null;
    return parsed?.userId === userId && typeof parsed.url === 'string' ? parsed.url : null;
  } catch {
    return null;
  }
}

function writeCachedFeedUrl(userId: string, url: string | null) {
  try {
    if (url) localStorage.setItem(FEED_URL_KEY, JSON.stringify({ userId, url }));
    else localStorage.removeItem(FEED_URL_KEY);
  } catch {
    // stockage indisponible : le lien reste affiché pour la session courante
  }
}

interface Props {
  token: string;
  userId: string;
}

/** Abonnement d'un calendrier personnel (flux iCalendar), réservé aux comptes. */
export function CalendarSubscription({ token, userId }: Props) {
  const t = useTranslations('agenda.sub');
  const [active, setActive] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCalendarTokenStatus(token)
      .then((status) => {
        if (cancelled) return;
        setActive(status.active);
        setUrl(status.active ? readCachedFeedUrl(userId) : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, userId]);

  const copy = async (value: string, successKey: 'copied' | 'regenerated') => {
    try {
      await copyText(value);
      setMessage({ text: t(successKey), error: false });
    } catch {
      setMessage({ text: t('copyFailed'), error: false });
    }
  };

  const generate = async (successKey: 'copied' | 'regenerated') => {
    setBusy(true);
    setMessage(null);
    try {
      const { feedPath } = await regenerateCalendarToken(token);
      const next = buildFeedUrl(feedPath);
      writeCachedFeedUrl(userId, next);
      setUrl(next);
      setActive(true);
      await copy(next, successKey);
    } catch {
      setMessage({ text: t('error'), error: true });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await revokeCalendarToken(token);
      writeCachedFeedUrl(userId, null);
      setUrl(null);
      setActive(false);
      setConfirming(false);
      setMessage({ text: t('revoked'), error: false });
    } catch {
      setMessage({ text: t('error'), error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      as="section"
      title={t('title')}
      titleId="agenda-sub-title"
      actions={
        <Badge tone={active ? 'ok' : 'neutral'} dot>
          {active ? t('activeBadge') : t('inactiveBadge')}
        </Badge>
      }
    >
      <div className="grid gap-5">
        <p className="m-0 text-ui text-ink-2">{t('description')}</p>
        <ol className="m-0 grid list-none gap-0 p-0">
          {[1, 2, 3].map((n) => (
            <li key={n} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 border-t border-line py-2.5 text-ui">
              <span className="font-mono text-meta leading-6 text-ink-2">{String(n).padStart(2, '0')}</span>
              <span className="text-ink">{t(`step${n}`)}</span>
            </li>
          ))}
        </ol>

        <Button variant="secondary" fullWidth onClick={() => (active && url ? void copy(url, 'copied') : void generate('copied'))} loading={busy}>
          {!active ? t('button') : url ? t('buttonCopy') : t('buttonNew')}
        </Button>

        {active && url ? (
          <Field label={t('urlLabel')} hint={t('secret')} id="agenda-feed-url">
            <input type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="font-mono text-meta" />
          </Field>
        ) : null}

        {active ? (
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button ref={trigger} size="sm" variant="quiet" className="min-h-11" aria-expanded={confirming} onClick={() => setConfirming(!confirming)} disabled={busy}>
              {t('regenerate')}
            </Button>

        {confirming ? (
          <div
            role="group"
            aria-labelledby="agenda-regenerate-question"
            className="grid gap-3 rounded-control bg-warn-soft p-4 text-ink shadow-[inset_3px_0_0_var(--warn)]"
          >
            <p id="agenda-regenerate-question" className="m-0 text-ui font-medium">
              {t('regenerateConfirm')}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="min-h-11" onClick={() => {
                  trigger.current?.focus();
                  void generate('regenerated');
                }}
                disabled={busy}>
                {t('confirmYes')}
              </Button>
              <Button size="sm" variant="quiet" className="min-h-11" onClick={() => {
                  trigger.current?.focus();
                  setConfirming(false);
                }}>
                {t('confirmNo')}
              </Button>
            </div>
          </div>
        ) : null}
            <Button size="sm" variant="quiet" className="min-h-11" onClick={() => void revoke()} disabled={busy}>
              {t('revoke')}
            </Button>
          </div>
        ) : null}

        <p role="status" aria-live="polite" className={cx('m-0 text-ui empty:hidden', message?.error ? 'text-danger' : 'text-ok')}>
          {message?.text}
        </p>
      </div>
    </Card>
  );
}
