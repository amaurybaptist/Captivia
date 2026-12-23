'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { parseSnooze } from '@/lib/notification-preferences';
import type { DeliveryChannel, NotificationCapabilities, ReminderSettings } from '@/lib/reminder-settings';
import { deviceTimeZone, formatTime, sameClock } from '@/lib/zoned-time';
import { Button, Card, Field, cx } from '@/components/ui';

interface Props {
  settings: ReminderSettings;
  save: (patch: Partial<ReminderSettings>) => void;
}

const CHANNELS: DeliveryChannel[] = ['push', 'email', 'both'];

/** Une case et son explication, sur toute la largeur. */
function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
      <span className="min-w-0">
        <span className="block font-medium text-ink">{label}</span>
        {hint ? <span className="block text-ui text-ink-2">{hint}</span> : null}
      </span>
    </label>
  );
}

export function ChannelCard({ settings, save, capabilities, guest }: Props & { capabilities: NotificationCapabilities | null; guest: boolean }) {
  const t = useTranslations('reminderSettings.channel');
  const tGuest = useTranslations('guest');
  const noEmail = guest || capabilities?.email === false;
  return (
    <Card as="section" title={t('title')} titleId="channel-title">
      <fieldset className="m-0 grid gap-2 border-0 p-0" aria-labelledby="channel-title">
        {CHANNELS.map((channel) => {
          const checked = settings.deliveryChannel === channel;
          const locked = channel !== 'push' && noEmail;
          return (
            <label
              key={channel}
              className={cx(
                'flex min-h-11 items-start gap-3 rounded-control border px-3 py-2.5 text-ui transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
                checked ? 'border-accent bg-accent-soft' : 'border-line-field bg-surface',
                locked ? 'cursor-not-allowed opacity-60' : cx('cursor-pointer', !checked && 'hover:bg-sunken'),
              )}
            >
              <input
                type="radio"
                name="delivery-channel"
                value={channel}
                checked={checked}
                disabled={locked}
                aria-describedby={locked ? 'channel-note' : undefined}
                onChange={() => save({ deliveryChannel: channel })}
                className="mt-0.5 size-4 shrink-0"
              />
              <span className="font-medium text-ink">{t(channel)}</span>
            </label>
          );
        })}
      </fieldset>
      {noEmail ? (
        <p id="channel-note" className="m-0 mt-3 text-ui text-ink-2">
          {guest ? tGuest('emailChannelNote') : t('emailUnavailable')}
        </p>
      ) : settings.deliveryChannel === 'push' ? (
        <div className="mt-3 border-t border-line pt-2">
          <Toggle label={t('fallback')} hint={t('fallbackHint')} checked={settings.emailFallback} onChange={(emailFallback) => save({ emailFallback })} />
        </div>
      ) : null}
    </Card>
  );
}

const DEFAULT_QUIET = { start: '22:00', end: '08:00' };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function QuietHoursCard({ settings, save }: Props) {
  const t = useTranslations('reminderSettings.quiet');
  const { quietHours } = settings;
  // Heures en cours de saisie : envoyées en quittant le champ, une fois complètes.
  const [draft, setDraft] = useState<Partial<Record<'start' | 'end', string>>>({});
  const commit = (field: 'start' | 'end') => {
    const value = draft[field];
    setDraft((previous) => ({ ...previous, [field]: undefined }));
    if (quietHours && value && TIME.test(value) && value !== quietHours[field]) save({ quietHours: { ...quietHours, [field]: value } });
  };
  return (
    <Card as="section" title={t('title')} titleId="quiet-title">
      <div className="grid gap-3">
        <Toggle label={t('enable')} hint={t('enableHint')} checked={quietHours !== null} onChange={(on) => save({ quietHours: on ? DEFAULT_QUIET : null })} />
        {quietHours ? (
          <>
            <div className="grid grid-cols-2 items-start gap-3 *:min-w-0">
              {(['start', 'end'] as const).map((field) => (
                <Field key={field} label={t(field)} id={`quiet-${field}`}>
                  <input
                    type="time"
                    className="font-mono"
                    value={draft[field] ?? quietHours[field]}
                    onChange={(e) => setDraft((previous) => ({ ...previous, [field]: e.target.value }))}
                    onBlur={() => commit(field)}
                  />
                </Field>
              ))}
            </div>
            <div className="border-t border-line pt-1">
              <Toggle
                label={t('medications')}
                hint={t('medicationsHint')}
                checked={settings.medicationsAnytime}
                onChange={(medicationsAnytime) => save({ medicationsAnytime })}
              />
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
}

export function SnoozeCard({ settings, save }: Props) {
  const t = useTranslations();
  const [input, setInput] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const commit = () => {
    if (input === null) return;
    const snooze = parseSnooze(input);
    setInvalid(snooze === null);
    if (snooze === null) return;
    setInput(null);
    if (snooze !== settings.snooze) save({ snooze });
  };
  return (
    <Card as="section" title={t('notifications.snoozeTitle')} titleId="snooze-title">
      <Field
        label={t('notifications.snooze')}
        hint={t('notifications.snoozeHint')}
        error={invalid ? t('notifications.snoozeInvalid') : undefined}
        id="snooze-minutes"
      >
        <input
          type="text"
          inputMode="numeric"
          maxLength={3}
          className="font-mono"
          value={input ?? String(settings.snooze)}
          onChange={(e) => {
            setInput(e.target.value);
            setInvalid(false);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
        />
      </Field>
    </Card>
  );
}

/** Fuseaux du navigateur, rangés par région ; celui du compte y figure toujours. */
function zonesByRegion(current: string): [string, string[]][] {
  const supported = (Intl as { supportedValuesOf?: (key: 'timeZone') => string[] }).supportedValuesOf?.('timeZone') ?? [];
  const regions = new Map<string, string[]>();
  for (const zone of new Set([current, ...supported])) {
    const region = zone.includes('/') ? zone.slice(0, zone.indexOf('/')) : zone;
    regions.set(region, [...(regions.get(region) ?? []), zone]);
  }
  return [...regions.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([region, zones]) => [region, zones.sort((a, b) => a.localeCompare(b))]);
}

const cityOf = (zone: string) => zone.slice(zone.indexOf('/') + 1).replace(/_/g, ' ').replace(/\//g, ', ');

export function TimeZoneCard({ settings, save, locale }: Props & { locale: string }) {
  const t = useTranslations('reminderSettings.timeZone');
  const { timeZone } = settings;
  const regions = useMemo(() => zonesByRegion(timeZone), [timeZone]);
  const [now] = useState(() => new Date());
  const device = deviceTimeZone();
  const differs = device !== null && !sameClock(timeZone, device, now);
  return (
    <Card as="section" title={t('title')} titleId="time-zone-title">
      <Field label={t('label')} hint={t('hint', { time: formatTime(now, locale, timeZone) })} id="time-zone">
        <select value={timeZone} onChange={(e) => save({ timeZone: e.target.value })}>
          {regions.map(([region, zones]) => (
            <optgroup key={region} label={region}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {cityOf(zone)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>
      {differs ? (
        <Button variant="secondary" size="sm" className="mt-3 min-h-11" onClick={() => save({ timeZone: device })}>
          {t('useDevice', { city: cityOf(device), time: formatTime(now, locale, device) })}
        </Button>
      ) : null}
    </Card>
  );
}
