'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Copy, Share2 } from 'lucide-react';
import type { Animal } from '@/lib/api';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { fetchAgenda, type AgendaItem, type AgendaOverview } from '@/lib/agenda';
import { createCareShare, periodProblem, updateCareShare, type CareShareInput, type CareShareState, type PeriodProblem } from '@/lib/care-share';
import { copyText, shareLink } from '@/lib/share';
import { formatDay, formatTime, shiftDay } from '@/lib/zoned-time';
import { QrCode } from '@/components/animal-share/QrCode';
import { ShareStatus } from '@/components/animal-share/ShareStatus';
import { Alert, Button, Field, Modal } from '@/components/ui';
import { CallEntry, LONG_DAY, useNameList } from './common';

export type ShareDialogState = { kind: 'create' } | { kind: 'edit'; share: CareShareState } | { kind: 'link'; url: string; label: string };

/** Jusqu'à ce nombre, tous les animaux sont cochés d'avance. */
const FEW_ANIMALS = 5;

interface Values {
  label: string;
  startsOn: string;
  endsOn: string;
  animalIds: string[];
  instructions: string;
  contactName: string;
  contactPhone: string;
  vetName: string;
  vetPhone: string;
  canCheck: boolean;
}

interface Props {
  state: ShareDialogState;
  token: string;
  animals: Animal[];
  shares: CareShareState[];
  overview: AgendaOverview | null;
  today: string;
  timeZone: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Valeurs de départ : la garde à modifier, sinon les contacts repris de la dernière. */
function initialValues({ state, animals, shares, overview, today }: Props, defaultLabel: (names: string[]) => string): Values {
  if (state.kind === 'edit') {
    const { share } = state;
    return {
      label: share.label,
      startsOn: share.startsOn,
      endsOn: share.endsOn,
      animalIds: share.animals.map((animal) => animal.id).filter((id) => animals.some((animal) => animal.id === id)),
      instructions: share.instructions ?? '',
      contactName: share.contactName ?? '',
      contactPhone: share.contactPhone ?? '',
      vetName: share.vetName ?? '',
      vetPhone: share.vetPhone ?? '',
      canCheck: share.canCheck,
    };
  }
  const last = [...shares].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const visitVet = overview?.animals.find((animal) => animal.nextAppointment)?.nextAppointment?.vetName;
  const chosen = animals.length <= FEW_ANIMALS ? animals : [];
  return {
    label: defaultLabel(chosen.map((animal) => animal.name)),
    startsOn: today,
    endsOn: '',
    animalIds: chosen.map((animal) => animal.id),
    instructions: '',
    contactName: last?.contactName ?? '',
    contactPhone: last?.contactPhone ?? '',
    vetName: last?.vetName ?? visitVet ?? '',
    vetPhone: last?.vetPhone ?? '',
    canCheck: true,
  };
}

const inputOf = (values: Values): CareShareInput => {
  const text = (value: string) => value.trim() || null;
  return {
    label: values.label.trim(),
    startsOn: values.startsOn,
    endsOn: values.endsOn,
    animalIds: values.animalIds,
    instructions: text(values.instructions),
    contactName: text(values.contactName),
    contactPhone: text(values.contactPhone),
    vetName: text(values.vetName),
    vetPhone: text(values.vetPhone),
    canCheck: values.canCheck,
  };
};

const PERIOD_ERRORS: Record<PeriodProblem, string> = {
  missing: 'errors.dates',
  order: 'errors.order',
  long: 'errors.long',
  past: 'errors.past',
  far: 'errors.far',
};

/** Préparer, vérifier, envoyer : la garde en trois temps, dans une seule fenêtre. */
export function ShareDialog(props: Props) {
  const { state, token, animals, today, onClose, onSaved } = props;
  const t = useTranslations('careShare');
  const tAll = useTranslations();
  const list = useNameList();
  const defaultLabel = (names: string[]) => {
    const label = names.length > 0 ? t('form.defaultLabel', { names: list(names) }) : '';
    return label.length > 80 ? t('form.defaultLabelShort') : label;
  };
  const [values, setValues] = useState(() => initialValues(props, defaultLabel));
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [link, setLink] = useState(state.kind === 'link' ? state.url : null);
  const [errors, setErrors] = useState<Partial<Record<'label' | 'animals' | 'period', string>>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const edit = state.kind === 'edit' ? state.share : null;

  const set = (change: Partial<Values>) => setValues((held) => ({ ...held, ...change }));

  const toggleAnimal = (id: string, checked: boolean) => {
    const animalIds = animals.map((animal) => animal.id).filter((other) => (other === id ? checked : values.animalIds.includes(other)));
    const names = (ids: string[]) => animals.filter((animal) => ids.includes(animal.id)).map((animal) => animal.name);
    // Le nom proposé suit le choix des animaux tant qu'il n'a pas été réécrit.
    const followed = !edit && values.label === defaultLabel(names(values.animalIds));
    set({ animalIds, ...(followed ? { label: defaultLabel(names(animalIds)) } : {}) });
  };

  const validate = () => {
    const problem = periodProblem(values.startsOn, values.endsOn, today, edit ?? undefined);
    const next = {
      ...(values.label.trim() ? {} : { label: t('errors.label') }),
      ...(values.animalIds.length > 0 ? {} : { animals: t('errors.animals') }),
      ...(problem ? { period: t(PERIOD_ERRORS[problem]) } : {}),
    };
    setErrors(next);
    if (Object.keys(next).length === 0) return true;
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
    return false;
  };

  const save = async () => {
    setBusy(true);
    setFailure('');
    try {
      if (edit) {
        await updateCareShare(token, edit.id, inputOf(values));
        onSaved();
        onClose();
      } else {
        const { url } = await createCareShare(token, inputOf(values));
        setLink(url);
        onSaved();
      }
    } catch (err) {
      const limit = err instanceof ApiError && err.code === 'CARE_SHARE_LIMIT';
      setFailure(
        tAll(
          errorKey(err, {
            codes: {
              CARE_SHARE_PERIOD: 'careShare.errors.period',
              CARE_SHARE_LIMIT: 'careShare.errors.limit',
              CARE_SHARE_REVOKED: 'careShare.errors.revoked',
              GUEST_ACCOUNT: 'careShare.errors.guest',
            },
            fallback: 'careShare.errors.save',
          }),
        ),
      );
      if (limit) onSaved();
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    if (edit) void save();
    else {
      setFailure('');
      setStep('preview');
    }
  };

  // D'une étape à l'autre, on repart du haut de la fenêtre.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.closest('[role="dialog"]')?.scrollTo?.({ top: 0 });
  }, [step, link]);

  const title = link ? t('link.title') : step === 'preview' ? t('preview.title') : edit ? t('form.editTitle') : t('form.title');

  return (
    <Modal open onClose={onClose} title={title} size="lg" dismissible={!busy} closeOnOverlayClick={false}>
      <div ref={top}>
        {link ? (
          <LinkPanel url={link} label={state.kind === 'link' ? state.label : values.label.trim()} onClose={onClose} />
        ) : step === 'preview' ? (
          <div className="grid gap-4">
            <Preview values={values} token={token} animals={animals} timeZone={props.timeZone} />
            {failure ? <Alert severity="urgent" title={failure} /> : null}
            <div className="flex flex-wrap gap-3">
              <Button wrap loading={busy} onClick={() => void save()}>
                {t('preview.create')}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setStep('form')}>
                {t('preview.back')}
              </Button>
            </div>
          </div>
        ) : (
          <form ref={form} onSubmit={submit} className="grid gap-4" noValidate>
            <fieldset className="m-0 grid min-w-0 gap-1 border-0 p-0">
              <legend className="mb-1 p-0 text-ui font-medium text-ink">{t('form.animals')}</legend>
              <div className="grid gap-x-4 sm:grid-cols-2">
                {animals.map((animal) => (
                  <label key={animal.id} className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0"
                      checked={values.animalIds.includes(animal.id)}
                      aria-invalid={errors.animals ? true : undefined}
                      onChange={(event) => toggleAnimal(animal.id, event.target.checked)}
                    />
                    <span className="min-w-0 wrap-anywhere text-body text-ink">{animal.name}</span>
                  </label>
                ))}
              </div>
              {errors.animals ? <p className="m-0 text-meta font-medium text-danger">{errors.animals}</p> : null}
            </fieldset>

            <div className="grid gap-1.5">
              <div className="grid gap-3 min-[400px]:grid-cols-2">
                <Field label={t('form.startsOn')}>
                  <input
                    type="date"
                    className="min-w-0 font-mono"
                    value={values.startsOn}
                    min={edit ? undefined : today}
                    max={shiftDay(today, 366)}
                    aria-invalid={errors.period ? true : undefined}
                    onChange={(event) => set({ startsOn: event.target.value })}
                  />
                </Field>
                <Field label={t('form.endsOn')}>
                  <input
                    type="date"
                    className="min-w-0 font-mono"
                    value={values.endsOn}
                    min={values.startsOn > today ? values.startsOn : today}
                    aria-invalid={errors.period ? true : undefined}
                    onChange={(event) => set({ endsOn: event.target.value })}
                  />
                </Field>
              </div>
              {errors.period ? (
                <p role="alert" className="m-0 text-meta font-medium text-danger">
                  {errors.period}
                </p>
              ) : null}
            </div>

            <Field label={t('form.instructions')} hint={t('form.instructionsHint')}>
              <textarea rows={3} maxLength={3000} value={values.instructions} onChange={(event) => set({ instructions: event.target.value })} />
            </Field>

            <div className="grid gap-3 min-[400px]:grid-cols-2">
              <Field label={t('form.contactName')} hint={t('form.contactNameHint')}>
                <input type="text" maxLength={80} autoComplete="given-name" value={values.contactName} onChange={(event) => set({ contactName: event.target.value })} />
              </Field>
              <Field label={t('form.contactPhone')} hint={t('form.contactPhoneHint')}>
                <input type="tel" maxLength={40} autoComplete="tel" value={values.contactPhone} onChange={(event) => set({ contactPhone: event.target.value })} />
              </Field>
            </div>

            <label className="flex min-h-11 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={values.canCheck} onChange={(event) => set({ canCheck: event.target.checked })} />
              <span className="grid gap-0.5">
                <span className="text-ui font-medium text-ink">{t('form.canCheck')}</span>
                <span className="text-meta text-ink-2">{t('form.canCheckHint')}</span>
              </span>
            </label>

            <details className="border-y border-line">
              <summary className="flex min-h-11 cursor-pointer items-center text-ui font-medium text-ink">
                {values.vetName || values.vetPhone ? t('form.vetFilled', { name: values.vetName || values.vetPhone }) : t('form.vetAdd')}
              </summary>
              <div className="grid gap-3 pt-1 pb-3 min-[400px]:grid-cols-2">
                <Field label={t('form.vetName')}>
                  <input type="text" maxLength={80} value={values.vetName} onChange={(event) => set({ vetName: event.target.value })} />
                </Field>
                <Field label={t('form.vetPhone')}>
                  <input type="tel" maxLength={40} value={values.vetPhone} onChange={(event) => set({ vetPhone: event.target.value })} />
                </Field>
              </div>
            </details>

            <Field label={t('form.label')} hint={t('form.labelHint')} error={errors.label}>
              <input type="text" maxLength={80} value={values.label} onChange={(event) => set({ label: event.target.value })} />
            </Field>

            {failure ? <Alert severity="urgent" title={failure} /> : null}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" wrap loading={busy}>
                {t(edit ? 'form.save' : 'form.preview')}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={onClose}>
                {tAll('common.cancel')}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

/** Ce que la personne qui garde aura sous les yeux, avant de créer le lien. */
function Preview({ values, token, animals, timeZone }: { values: Values; token: string; animals: Animal[]; timeZone: string }) {
  const t = useTranslations('careShare.preview');
  const tGuest = useTranslations('careGuest');
  const locale = useLocale();
  const list = useNameList();
  const chosen = animals.filter((animal) => values.animalIds.includes(animal.id));
  const [cares, setCares] = useState<AgendaItem[] | 'error' | null>(null);
  const contact = values.contactName.trim();

  useEffect(() => {
    let stale = false;
    fetchAgenda(token, { from: values.startsOn, to: values.startsOn, locale })
      .then((agenda) => {
        if (stale) return;
        // Comme sur la page de garde : ni rappel de vaccin, ni rendez-vous annulé.
        setCares(agenda.items.filter((item) => item.animalId && values.animalIds.includes(item.animalId) && item.type !== 'vaccination' && item.status !== 'cancelled'));
      })
      .catch(() => {
        if (!stale) setCares('error');
      });
    return () => {
      stale = true;
    };
  }, [token, locale, values.startsOn, values.animalIds]);

  const allergic = chosen.filter((animal) => animal.allergies?.trim());
  const day = formatDay(values.startsOn, locale, LONG_DAY);

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 rounded-card border border-line bg-paper p-4">
        <div className="grid gap-1">
          <p className="m-0 font-display text-h4 font-semibold wrap-anywhere text-ink">{tGuest('heading', { names: list(chosen.map((animal) => animal.name)) })}</p>
          <p className="m-0 text-ui text-ink-2">
            {tGuest(contact ? 'periodFor' : 'period', { name: contact, start: day, end: formatDay(values.endsOn, locale, LONG_DAY) })}
          </p>
        </div>
        {values.contactPhone.trim() || values.vetName.trim() || values.vetPhone.trim() ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {values.contactPhone.trim() ? (
              <CallEntry inert label={contact ? tGuest('call', { name: contact }) : tGuest('callOwner')} name={null} phone={values.contactPhone.trim()} />
            ) : null}
            <CallEntry inert label={tGuest(values.vetPhone.trim() ? 'callVet' : 'vet')} name={values.vetName.trim() || null} phone={values.vetPhone.trim() || null} />
          </div>
        ) : null}
        {allergic.length > 0 ? (
          <Alert severity="warning" title={tGuest('allergies')}>
            {allergic.map((animal) => (
              <p key={animal.id} className="m-0 wrap-anywhere">
                <strong>{animal.name}</strong> : {animal.allergies}
              </p>
            ))}
          </Alert>
        ) : null}
        {values.instructions.trim() ? (
          <div>
            <p className="m-0 text-ui font-semibold text-ink">{tGuest('instructions')}</p>
            <p className="m-0 line-clamp-6 text-ui whitespace-pre-line wrap-anywhere text-ink">{values.instructions.trim()}</p>
          </div>
        ) : null}
        <div>
          <p className="m-0 text-ui font-semibold text-ink">{t('cares', { day })}</p>
          {cares === null ? (
            <p role="status" className="m-0 text-ui text-ink-2">
              {t('loading')}
            </p>
          ) : cares === 'error' ? (
            <p className="m-0 text-ui text-ink-2">{t('unavailable')}</p>
          ) : cares.length === 0 ? (
            <p className="m-0 text-ui text-ink-2">{t('none')}</p>
          ) : (
            <ul className="m-0 grid list-none p-0">
              {cares.map((care) => (
                <li key={care.id} className="flex gap-3 border-t border-line py-1.5 text-ui text-ink first:border-t-0">
                  <span className="shrink-0 font-mono">{formatTime(care.date, locale, timeZone)}</span>
                  <span className="min-w-0 wrap-anywhere">
                    {care.title}
                    <span className="text-ink-2"> · {care.animalName}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="m-0 text-ui text-ink-2">{t(values.canCheck ? 'rights' : 'rightsReadOnly')}</p>
    </div>
  );
}

/** Le lien, montré une seule fois : partager, copier ou faire scanner. */
function LinkPanel({ url, label, onClose }: { url: string; label: string; onClose: () => void }) {
  const t = useTranslations('careShare.link');
  const tCommon = useTranslations('publicLink');
  const [status, setStatus] = useState<{ text: string; failed: boolean } | null>(null);

  const report = (ok: boolean) => setStatus(ok ? { text: tCommon('copied'), failed: false } : { text: tCommon('copyFailed'), failed: true });
  const copy = async () => report(await copyText(url));
  const share = async () => {
    const outcome = await shareLink({ title: label, text: t('shareText'), url });
    if (outcome === 'copied' || outcome === 'failed') report(outcome === 'copied');
    else setStatus(null);
  };

  return (
    <div className="grid gap-4">
      <p className="m-0 text-body text-ink">{t('body')}</p>
      <p className="m-0 rounded-control border border-line bg-sunken p-3 font-mono text-meta break-all text-ink select-all">{url}</p>
      <div className="grid gap-2 min-[400px]:grid-cols-2">
        <Button wrap onClick={() => void share()} iconStart={<Share2 size={18} strokeWidth={1.75} />}>
          {t('share')}
        </Button>
        <Button variant="secondary" wrap onClick={() => void copy()} iconStart={<Copy size={18} strokeWidth={1.75} />}>
          {t('copy')}
        </Button>
      </div>
      <ShareStatus status={status} />
      <figure className="m-0 grid justify-items-center gap-2">
        <QrCode url={url} label={t('qrLabel')} className="w-full max-w-52 rounded-control border border-line" fallback={<p className="m-0 text-ui text-ink-2">{tCommon('qrError')}</p>} />
        <figcaption className="text-center text-meta text-ink-2">{t('qrHint')}</figcaption>
      </figure>
      <Button variant="secondary" onClick={onClose} className="justify-self-start">
        {t('done')}
      </Button>
    </div>
  );
}
