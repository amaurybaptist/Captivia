'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Copy, Eye, Pencil, Printer, Share2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { api, type Animal, type LostNoticeInput, type LostNoticeState } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { GUEST_ACCOUNT_CODE } from '@/lib/guest';
import { animalPosterPath, publicAnimalPath } from '@/lib/platform';
import { Alert, Badge, Button, Card, buttonClasses } from '@/components/ui';
import { LostNoticeForm } from './LostNoticeForm';
import { ShareLinkText, ShareStatus } from './ShareStatus';
import { formatDay, sexKey } from './format';
import { useNoticeAnchor } from './useNoticeAnchor';
import { useShareTools } from './useShareTools';

export interface LostNoticeCardProps {
  animal: Animal;
  token: string;
  notice: LostNoticeState;
  accountEmail?: string | null;
  onChange: (notice: LostNoticeState) => void;
}

const asInput = (notice: LostNoticeState): LostNoticeInput => ({
  since: notice.since ?? '',
  place: notice.place ?? '',
  message: notice.message ?? '',
  distinctiveMarks: notice.distinctiveMarks ?? '',
  ...(notice.contact ? { contact: notice.contact.value } : {}),
});

/** Avis de recherche, côté propriétaire : signaler, partager, puis « il est retrouvé » en un geste. */
export function LostNoticeCard({ animal, token, notice, accountEmail, onChange }: LostNoticeCardProps) {
  const t = useTranslations('lostNotice');
  const tAll = useTranslations();
  const locale = useLocale();
  const { status, copy, share } = useShareTools(animal.name);
  const [open, setOpen] = useState(false);
  /** Change après chaque publication ou clôture : le formulaire repart des valeurs enregistrées. */
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState<'publish' | 'close' | 'confirm' | null>(null);
  const [error, setError] = useState('');
  const [justPublished, setJustPublished] = useState(false);
  const [kept, setKept] = useState(false);
  const [closed, setClosed] = useState<LostNoticeInput | null>(null);
  const shareRef = useRef<HTMLButtonElement>(null);
  const outcomeRef = useRef<HTMLDivElement>(null);
  const sex = sexKey(animal.sex);

  const publishFailure = (err: unknown, fallback: string) =>
    tAll(
      errorKey(err, {
        codes: {
          [GUEST_ACCOUNT_CODE]: 'guest.publicLinkNote',
          LOST_CONTACT_REQUIRED: 'lostNotice.contactError',
          ANIMAL_ARCHIVED: 'lostNotice.archived',
          LOST_NOTICE_MISSING: 'lostNotice.missing',
        },
        fallback,
      }),
    );

  /** « Toujours perdu » : l'avis reste en ligne, ou y revient tel quel après 90 jours sans réponse. */
  const confirm = async () => {
    if (busy) return;
    setBusy('confirm');
    setError('');
    const wasLapsed = notice.lapsed;
    try {
      onChange(await api.confirmLostNotice(animal.id, token));
      setJustPublished(wasLapsed);
      setKept(!wasLapsed);
    } catch (err) {
      setError(publishFailure(err, 'lostNotice.confirmError'));
    } finally {
      setBusy(null);
    }
  };

  const publish = async (input: LostNoticeInput) => {
    if (busy) return;
    setBusy('publish');
    setError('');
    try {
      onChange(await api.publishLostNotice(animal.id, token, input));
      setOpen(false);
      setClosed(null);
      setKept(false);
      setJustPublished(true);
      setFormKey((key) => key + 1);
    } catch (err) {
      setError(publishFailure(err, 'lostNotice.publishError'));
    } finally {
      setBusy(null);
    }
  };

  const markFound = async () => {
    if (busy) return;
    setBusy('close');
    setError('');
    const previous = asInput(notice);
    try {
      onChange(await api.closeLostNotice(animal.id, token));
      setClosed(previous);
      setKept(false);
      setJustPublished(false);
      setFormKey((key) => key + 1);
    } catch (err) {
      setError(tAll(errorKey(err, { fallback: 'lostNotice.closeError' })));
    } finally {
      setBusy(null);
    }
  };

  const form = (
    <LostNoticeForm
      key={formKey}
      open={open}
      onClose={() => setOpen(false)}
      animal={animal}
      notice={notice}
      accountEmail={accountEmail}
      submitting={busy === 'publish'}
      error={open ? error : undefined}
      onSubmit={publish}
    />
  );
  const failure =
    error && !open ? (
      <p role="alert" className="m-0 text-ui font-medium text-danger">
        {error}
      </p>
    ) : null;

  const openForm = () => {
    setError('');
    setOpen(true);
  };

  useNoticeAnchor(() => {
    if (!notice.active && !notice.lapsed) openForm();
  });

  // Publié : la suite est de partager. Le bouton qui avait ouvert le formulaire n'existe plus.
  useEffect(() => {
    if (justPublished) shareRef.current?.focus();
  }, [justPublished]);

  // Confirmé ou retrouvé : le bouton pressé disparaît, le focus passe au résultat.
  useEffect(() => {
    if (kept || closed) outcomeRef.current?.focus();
  }, [kept, closed]);

  const found = (
    <Button variant="secondary" wrap onClick={() => void markFound()} loading={busy === 'close'}>
      {t('found', { name: animal.name, sex })}
    </Button>
  );

  if (notice.lapsed && notice.since) {
    const summary = [notice.place, notice.contact?.value].filter(Boolean).join(' · ');
    return (
      <Card as="section" id="avis" title={t('title')} titleId="lost-notice-title" className="scroll-mt-20" actions={<Badge tone="neutral">{t('offline')}</Badge>}>
        <div className="grid gap-4">
          <div className="grid gap-1">
            <p className="m-0 text-body font-semibold text-ink">{tAll('animalPublic.lostSince', { sex, date: formatDay(notice.since, locale) })}</p>
            {summary ? <p className="m-0 text-ui wrap-anywhere text-ink-2">{summary}</p> : null}
          </div>
          <p className="m-0 text-ui text-ink">{t('lapsed')}</p>
          <div className="@container grid gap-2">
            <Button wrap onClick={() => void confirm()} loading={busy === 'confirm'}>
              {t('undo')}
            </Button>
            <div className="grid gap-2 @md:grid-cols-2">
              <Button variant="secondary" wrap onClick={openForm} iconStart={<Pencil size={18} strokeWidth={1.75} />}>
                {t('edit')}
              </Button>
              {found}
            </div>
          </div>
          {failure}
        </div>
        {form}
      </Card>
    );
  }

  if (!notice.active || !notice.url || !notice.since) {
    return (
      <Card as="section" id="avis" title={t('title')} titleId="lost-notice-title" className="scroll-mt-20">
        <div className="grid justify-items-start gap-4">
          {closed ? (
            <div ref={outcomeRef} tabIndex={-1} className="w-full">
              <Alert
                stacked
                severity="info"
                title={t('foundDone', { name: animal.name })}
                action={
                  <Button variant="secondary" size="sm" onClick={() => void publish(closed)} loading={busy === 'publish'}>
                    {t('undo')}
                  </Button>
                }
              />
            </div>
          ) : (
            <p className="m-0 text-ui text-ink-2">{t('intro', { name: animal.name })}</p>
          )}
          {failure}
          <Button variant="secondary" wrap onClick={openForm}>
            {t('report')}
          </Button>
        </div>
        {form}
      </Card>
    );
  }

  const url = notice.url;
  const since = formatDay(notice.since, locale);
  const secondary = buttonClasses({ variant: 'secondary', wrap: true, className: 'w-full py-2' });

  return (
    <Card
      as="section"
      id="avis"
      title={t('title')}
      titleId="lost-notice-title"
      className="scroll-mt-20"
      actions={
        <Badge tone="danger" dot>
          {t('online')}
        </Badge>
      }
    >
      <div className="grid gap-4">
        <div className="grid gap-1">
          <p className="m-0 text-body font-semibold text-ink">{tAll('animalPublic.lostSince', { sex, date: since })}</p>
          {notice.place ? <p className="m-0 text-ui wrap-anywhere text-ink-2">{notice.place}</p> : null}
          {notice.onlineUntil && !notice.askStillLost && !kept ? (
            <p className="m-0 text-meta text-ink-2">{t(notice.relay ? 'onlineUntil' : 'onlineUntilApp', { date: formatDay(notice.onlineUntil, locale) })}</p>
          ) : null}
        </div>
        {notice.askStillLost && notice.onlineUntil ? (
          <Alert
            stacked
            severity="warning"
            title={t('askTitle', { name: animal.name, sex })}
            action={
              <Button variant="secondary" size="sm" wrap onClick={() => void confirm()} loading={busy === 'confirm'}>
                {t('stillLost')}
              </Button>
            }
          >
            {t('askBody', { date: formatDay(notice.onlineUntil, locale) })}
          </Alert>
        ) : null}
        {kept && notice.onlineUntil ? (
          <div ref={outcomeRef} tabIndex={-1}>
            <p role="status" className="m-0 text-ui font-medium text-ok">
              {t('kept', { date: formatDay(notice.onlineUntil, locale) })}
            </p>
          </div>
        ) : null}
        {justPublished ? (
          <p role="status" className="m-0 text-ui font-medium text-ok">
            {t('published')}
          </p>
        ) : null}
        {animal.photos?.[0] ? null : <Alert severity="warning" title={t('photoMissing')} />}

        <div className="@container grid gap-2">
          <Button
            ref={shareRef}
            wrap
            onClick={() => void share({ title: t('shareTitle', { name: animal.name }), text: t('shareText', { name: animal.name, sex, date: since }), url })}
            iconStart={<Share2 size={18} strokeWidth={1.75} />}
          >
            {t('share')}
          </Button>
          <div className="grid gap-2 @md:grid-cols-2">
            <Link href={animalPosterPath(animal.id)} className={secondary}>
              <Printer size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
              {t('poster')}
            </Link>
            <Button variant="secondary" wrap onClick={() => void copy(url)} iconStart={<Copy size={18} strokeWidth={1.75} />}>
              {tAll('publicLink.copy')}
            </Button>
            {notice.slug ? (
              <Link href={publicAnimalPath(notice.slug)} className={secondary}>
                <Eye size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
                {tAll('publicLink.view')}
              </Link>
            ) : null}
            <Button variant="secondary" wrap onClick={openForm} iconStart={<Pencil size={18} strokeWidth={1.75} />}>
              {t('edit')}
            </Button>
          </div>
          <ShareStatus status={status} />
          {status?.failed ? <ShareLinkText url={url} /> : null}
        </div>
        <p className="m-0 text-ui text-ink-2">{t('nextSteps')}</p>

        <div className="grid gap-2 border-t border-line pt-4">
          {found}
          <p className="m-0 text-meta text-ink-2">{t('foundHelp')}</p>
          {failure}
        </div>
      </div>
      {form}
    </Card>
  );
}
