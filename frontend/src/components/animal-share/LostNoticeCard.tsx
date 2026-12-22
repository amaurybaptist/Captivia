'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Copy, Eye, Pencil, Printer, Share2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { api, type Animal, type LostNoticeInput, type LostNoticeState } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { GUEST_ACCOUNT_CODE } from '@/lib/guest';
import { animalPosterPath, publicAnimalPath } from '@/lib/platform';
import { Alert, Badge, Button, Card, buttonClasses } from '@/components/ui';
import { LostNoticeForm } from './LostNoticeForm';
import { ShareStatus } from './ShareStatus';
import { formatDay, sexKey } from './format';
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
  const [busy, setBusy] = useState<'publish' | 'close' | null>(null);
  const [error, setError] = useState('');
  const [justPublished, setJustPublished] = useState(false);
  const [closed, setClosed] = useState<LostNoticeInput | null>(null);
  const sex = sexKey(animal.sex);

  const publish = async (input: LostNoticeInput) => {
    if (busy) return;
    setBusy('publish');
    setError('');
    try {
      onChange(await api.publishLostNotice(animal.id, token, input, locale));
      setOpen(false);
      setClosed(null);
      setJustPublished(true);
      setFormKey((key) => key + 1);
    } catch (err) {
      setError(
        tAll(
          errorKey(err, {
            codes: {
              [GUEST_ACCOUNT_CODE]: 'guest.publicLinkNote',
              LOST_CONTACT_REQUIRED: 'lostNotice.contactError',
              ANIMAL_ARCHIVED: 'lostNotice.archived',
            },
            fallback: 'lostNotice.publishError',
          }),
        ),
      );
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
      onChange(await api.closeLostNotice(animal.id, token, locale));
      setClosed(previous);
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

  if (!notice.active || !notice.url || !notice.since) {
    return (
      <Card as="section" id="avis" title={t('title')} titleId="lost-notice-title" className="scroll-mt-20">
        <div className="grid justify-items-start gap-4">
          {closed ? (
            <Alert
              severity="info"
              className="w-full"
              title={t('foundDone', { name: animal.name })}
              action={
                <Button variant="secondary" size="sm" onClick={() => void publish(closed)} loading={busy === 'publish'}>
                  {t('undo')}
                </Button>
              }
            />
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
        </div>
        {justPublished ? <Alert severity="info" title={t('published')}>{t('nextSteps')}</Alert> : null}
        {animal.photos?.[0] ? null : <Alert severity="warning" title={t('photoMissing')} />}

        <div className="@container grid gap-2">
          <Button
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
        </div>

        <div className="grid gap-2 border-t border-line pt-4">
          <Button variant="secondary" wrap onClick={() => void markFound()} loading={busy === 'close'}>
            {t('found', { name: animal.name, sex })}
          </Button>
          <p className="m-0 text-meta text-ink-2">{t('foundHelp')}</p>
          {failure}
        </div>
      </div>
      {form}
    </Card>
  );
}
