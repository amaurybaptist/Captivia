'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Field } from '@/components/ui';
import { api, type Animal } from '@/lib/api';
import {
  COMMUNITY_LIMITS,
  MESSAGE_POLICIES,
  communityApi,
  communityErrorKey,
  type MessagePolicy,
  type MyProfile,
} from '@/lib/community';
import { useCommunity } from './CommunityGate';
import { CharCount } from './primitives';

type Status = { failed: boolean; message: string } | null;

/** Résultat d'un enregistrement, sous le réglage concerné. */
function SaveStatus({ status }: { status: Status }) {
  return (
    <p role={status?.failed ? 'alert' : 'status'} className={status?.failed ? 'm-0 text-meta font-medium text-danger' : 'm-0 min-h-4 text-meta text-ink-2'}>
      {status?.message}
    </p>
  );
}

/** Présentation courte et publique. Suspendu, un membre peut l'effacer mais pas la réécrire. */
export function BioForm({ profile, suspended, describedBy }: { profile: MyProfile; suspended: boolean; describedBy?: string }) {
  const t = useTranslations('community');
  const { token, reloadMe } = useCommunity();
  const saved = profile.bio ?? '';
  const [bio, setBio] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const text = bio.trim();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (text === saved) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await communityApi.updateProfile(token, { bio: text || null });
      await reloadMe();
      setStatus({ failed: false, message: t('profile.prefs.saved') });
    } catch (err) {
      const key = communityErrorKey(err);
      setError(`${t(`errors.${key}.title`)}. ${t(`errors.${key}.body`)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-2" noValidate>
      <Field label={t('profile.bioLabel')} hint={<span className="flex flex-wrap justify-between gap-2"><span>{t('profile.bioHint')}</span><CharCount value={bio} max={COMMUNITY_LIMITS.bio} /></span>} error={error ?? undefined}>
        <textarea rows={2} value={bio} maxLength={COMMUNITY_LIMITS.bio} onChange={(e) => setBio(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" loading={busy} disabled={text === saved || (suspended && text !== '')} aria-describedby={describedBy}>
          {t('profile.saveBio')}
        </Button>
        <SaveStatus status={status} />
      </div>
    </form>
  );
}

/** Animaux montrés sur le profil : seuls leur nom, leur espèce et une photo déjà publiée. */
export function ShownAnimalsForm() {
  const t = useTranslations('community');
  const { token, me } = useCommunity();
  const id = useId();
  const [animals, setAnimals] = useState<Animal[] | null>(null);
  const [shown, setShown] = useState<string[]>(me.shownAnimalIds ?? []);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getMyAnimals(token)
      .then((data: unknown) => !cancelled && setAnimals(Array.isArray(data) ? (data as Animal[]) : []))
      .catch(() => !cancelled && setAnimals([]));
    return () => {
      cancelled = true;
    };
  }, [token]);

  const toggle = async (animalId: string, on: boolean) => {
    const before = shown;
    const next = on ? [...shown, animalId] : shown.filter((other) => other !== animalId);
    setShown(next);
    setBusy(true);
    setStatus(null);
    try {
      await communityApi.updateProfile(token, { shownAnimalIds: next });
      setStatus({ failed: false, message: t('profile.prefs.saved') });
    } catch (err) {
      setShown(before);
      setStatus({ failed: true, message: t(`errors.${communityErrorKey(err)}.title`) });
    } finally {
      setBusy(false);
    }
  };

  if (!animals || animals.length === 0) return null;
  const full = shown.length >= COMMUNITY_LIMITS.shownAnimals;
  return (
    <Card as="section" title={t('profile.animalsTitle')} titleId="mes-animaux-montres">
      <fieldset className="m-0 grid gap-1 border-0 p-0" aria-describedby={`${id}-hint`}>
        <legend className="sr-only">{t('profile.animalsTitle')}</legend>
        <p id={`${id}-hint`} className="m-0 mb-2 text-ui text-ink-2">
          {t('profile.animalsHint', { max: COMMUNITY_LIMITS.shownAnimals })}
        </p>
        {animals.map((animal) => {
          const checked = shown.includes(String(animal.id));
          return (
            <label key={animal.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-ink">
              <input type="checkbox" className="shrink-0" checked={checked} disabled={busy || (!checked && full)} onChange={(e) => void toggle(String(animal.id), e.target.checked)} />
              <span className="[overflow-wrap:anywhere]">{animal.name}</span>
            </label>
          );
        })}
      </fieldset>
      <SaveStatus status={status} />
    </Card>
  );
}

/** Qui peut m'écrire. Les conversations déjà acceptées continuent, quel que soit le choix. */
export function MessagePolicyForm({ profile }: { profile: MyProfile }) {
  const t = useTranslations('community');
  const { token } = useCommunity();
  const id = useId();
  const [policy, setPolicy] = useState<MessagePolicy>(profile.messagePolicy ?? 'EVERYONE');
  const [status, setStatus] = useState<Status>(null);

  const choose = async (next: MessagePolicy) => {
    const before = policy;
    setPolicy(next);
    setStatus(null);
    try {
      await communityApi.updateProfile(token, { messagePolicy: next });
      setStatus({ failed: false, message: t('profile.prefs.saved') });
    } catch (err) {
      setPolicy(before);
      setStatus({ failed: true, message: t(`errors.${communityErrorKey(err)}.title`) });
    }
  };

  return (
    <Card as="section" title={t('profile.policyTitle')} titleId="messages" className="scroll-mt-24">
      <fieldset className="m-0 grid gap-2 border-0 p-0">
        <legend className="sr-only">{t('profile.policyTitle')}</legend>
        {MESSAGE_POLICIES.map((value) => (
          <label key={value} htmlFor={`${id}-${value}`} className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-body text-ink">
            <input id={`${id}-${value}`} type="radio" name={`${id}-policy`} className="mt-1 shrink-0" checked={policy === value} onChange={() => void choose(value)} aria-describedby={`${id}-${value}-hint`} />
            <span className="grid gap-0.5">
              <span>{t(`profile.policy.${value}.label`)}</span>
              <span id={`${id}-${value}-hint`} className="text-meta text-ink-2">
                {t(`profile.policy.${value}.hint`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <SaveStatus status={status} />
    </Card>
  );
}
