'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { api, type Animal } from '@/lib/api';
import { fetchAgendaOverview, type AgendaOverview } from '@/lib/agenda';
import { deleteCareShare, listCareShares, renewCareShareLink, revokeCareShare, type CareShareState } from '@/lib/care-share';
import { errorKey } from '@/lib/api-errors';
import { isGuestUser } from '@/lib/guest';
import { useDocumentTitle } from '@/lib/use-document-title';
import { dayInZone, deviceTimeZone, formatDay } from '@/lib/zoned-time';
import { GuestFeatureNote } from '@/components/guest/GuestFeatureNote';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { Alert, AnimalSilhouette, Badge, Button, Card, EmptyState, Modal, SectionHeader, Skeleton, SkeletonGroup, type BadgeTone } from '@/components/ui';
import { SHORT_DAY, formatMoment, useNameList } from './common';
import { ShareDialog, type ShareDialogState } from './ShareDialog';

/** Mots montrés avant « Tous les mots ». */
const NOTES_FIRST = 2;

const TONES: Record<CareShareState['phase'], BadgeTone> = { active: 'ok', upcoming: 'info', ended: 'neutral', revoked: 'neutral' };

type Confirm = { action: 'revoke' | 'delete' | 'renew'; share: CareShareState };

interface Data {
  shares: CareShareState[];
  animals: Animal[];
  overview: AgendaOverview | null;
}

/** « Faire garder » : les gardes en cours, à venir et passées, et la création d'un lien. */
export function OwnerShares() {
  const t = useTranslations('careShare');
  const tAll = useTranslations();
  const { user, token, isLoading } = useAuth();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [dialog, setDialog] = useState<ShareDialogState | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [announce, setAnnounce] = useState('');
  const guest = isGuestUser(user);

  useDocumentTitle(t('title'));

  const load = useCallback(async () => {
    if (!token || guest) return;
    try {
      const [shares, animals, overview] = await Promise.all([
        listCareShares(token),
        api.getAllAnimals(token) as Promise<Animal[]>,
        // Repères facultatifs : fuseau du compte et vétérinaire du prochain rendez-vous.
        fetchAgendaOverview(token).catch(() => null),
      ]);
      setData({ shares, animals: (Array.isArray(animals) ? animals : []).filter((animal) => !animal.archivedAt), overview });
      setFailed(null);
    } catch (err) {
      setFailed(errorKey(err, { fallback: 'careShare.errors.load' }));
    }
  }, [token, guest]);

  useEffect(() => {
    void load();
    const onReturn = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [load]);

  if (!isLoading && !user) return <GuestEntry />;

  const timeZone = data?.overview?.timeZone ?? deviceTimeZone() ?? 'UTC';
  const today = data?.overview?.today ?? dayInZone(new Date(), timeZone);
  const shares = data?.shares ?? [];
  const groups = [
    { key: 'active', items: shares.filter((share) => share.phase === 'active') },
    { key: 'upcoming', items: shares.filter((share) => share.phase === 'upcoming').reverse() },
    { key: 'past', items: shares.filter((share) => share.phase === 'ended' || share.phase === 'revoked') },
  ] as const;
  const canCreate = Boolean(data && data.animals.length > 0);
  const create = () => setDialog({ kind: 'create' });

  const run = async () => {
    if (!confirm || !token) return;
    setBusy(true);
    setConfirmError('');
    const { action, share } = confirm;
    try {
      if (action === 'renew') {
        const { url } = await renewCareShareLink(token, share.id);
        setDialog({ kind: 'link', url, label: share.label });
      } else if (action === 'revoke') {
        await revokeCareShare(token, share.id);
        setAnnounce(t('done.revoked'));
      } else {
        await deleteCareShare(token, share.id);
        setAnnounce(t('done.deleted'));
      }
      setConfirm(null);
      await load();
    } catch (err) {
      setConfirmError(tAll(errorKey(err, { codes: { CARE_SHARE_REVOKED: 'careShare.errors.revoked' } })));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cv-container grid grid-cols-1 gap-6 py-6 sm:py-8">
      <SectionHeader
        title={t('title')}
        description={t('lead')}
        actions={canCreate && shares.length > 0 ? <Button onClick={create}>{t('new')}</Button> : undefined}
      />
      <p className="sr-only" role="status">
        {announce}
      </p>

      {guest ? (
        <GuestFeatureNote>{t('errors.guest')}</GuestFeatureNote>
      ) : failed && !data ? (
        <Alert
          severity="urgent"
          title={tAll(failed)}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={() => void load()}>
              {tAll('common.retry')}
            </Button>
          }
        />
      ) : !data ? (
        <SkeletonGroup label={tAll('common.loading')} className="grid max-w-3xl gap-4">
          <Skeleton shape="block" height={180} />
          <Skeleton shape="block" height={180} />
        </SkeletonGroup>
      ) : data.animals.length === 0 && shares.length === 0 ? (
        <EmptyState size="page" headingLevel={2} title={t('noAnimal.title')} benefit={t('noAnimal.body')} illustration={<AnimalSilhouette kind="other" size={72} />} />
      ) : shares.length === 0 ? (
        <EmptyState
          size="page"
          headingLevel={2}
          title={t('empty.title')}
          benefit={t('empty.body')}
          illustration={<AnimalSilhouette kind="mammal" size={72} />}
          action={<Button onClick={create}>{t('new')}</Button>}
        />
      ) : (
        <div className="grid max-w-3xl gap-8">
          {groups.map(({ key, items }) =>
            items.length > 0 ? (
              <section key={key} aria-labelledby={`shares-${key}`} className="grid gap-3">
                <h2 id={`shares-${key}`} className="m-0 font-display text-h3 font-semibold text-ink">
                  {t(`groups.${key}`)}
                </h2>
                {key === 'past' ? <p className="m-0 text-ui text-ink-2">{t('pastHint')}</p> : null}
                {items.map((share) => (
                  <ShareCard
                    key={share.id}
                    share={share}
                    timeZone={timeZone}
                    onEdit={() => setDialog({ kind: 'edit', share })}
                    onConfirm={(action) => {
                      setConfirmError('');
                      setConfirm({ action, share });
                    }}
                  />
                ))}
              </section>
            ) : null,
          )}
        </div>
      )}

      {dialog && data && token ? (
        <ShareDialog
          state={dialog}
          token={token}
          animals={data.animals}
          shares={data.shares}
          overview={data.overview}
          today={today}
          timeZone={timeZone}
          onClose={() => setDialog(null)}
          onSaved={() => void load()}
        />
      ) : null}

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm ? t(`confirm.${confirm.action}.title`, { label: confirm.share.label }) : ''}
        description={confirm ? t(`confirm.${confirm.action}.body`) : undefined}
        variant="alertdialog"
        size="sm"
        dismissible={!busy}
        hideCloseButton
      >
        {confirmError ? (
          <p role="alert" className="m-0 mb-3 text-ui font-medium text-danger">
            {confirmError}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button variant="danger" wrap loading={busy} onClick={() => void run()}>
            {confirm ? t(`confirm.${confirm.action}.action`) : ''}
          </Button>
          <Button variant="secondary" onClick={() => setConfirm(null)} disabled={busy}>
            {tAll('common.cancel')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function ShareCard({
  share,
  timeZone,
  onEdit,
  onConfirm,
}: {
  share: CareShareState;
  timeZone: string;
  onEdit: () => void;
  onConfirm: (action: Confirm['action']) => void;
}) {
  const t = useTranslations('careShare');
  const locale = useLocale();
  const list = useNameList();
  const [all, setAll] = useState(false);
  const revoked = share.phase === 'revoked';
  const past = revoked || share.phase === 'ended';
  const titleId = `share-${share.id}`;
  const notes = share.notes.filter((note) => note.note.trim());
  const shown = all ? notes : notes.slice(0, NOTES_FIRST);
  const name = (id: string | null) => share.animals.find((animal) => animal.id === id)?.name;

  return (
    <Card as="article" aria-labelledby={titleId}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h3 id={titleId} className="m-0 min-w-0 font-display text-h4 font-semibold wrap-anywhere text-ink">
          {share.label}
        </h3>
        <Badge tone={TONES[share.phase]} dot>
          {t(`phase.${share.phase}`)}
        </Badge>
      </div>
      <p className="m-0 mt-1 text-ui wrap-anywhere text-ink-2">
        {t('period', { start: formatDay(share.startsOn, locale, SHORT_DAY), end: formatDay(share.endsOn, locale, SHORT_DAY) })}
        {share.animals.length > 0 ? ` · ${list(share.animals.map((animal) => animal.name))}` : null}
      </p>

      <dl className="m-0 mt-3 grid gap-1 text-ui">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-2">{t('opened')}</dt>
          <dd className="m-0 text-ink">{share.lastViewedAt ? formatMoment(share.lastViewedAt, locale, timeZone) : t('notOpened')}</dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-ink-2">{t('checks')}</dt>
          <dd className="m-0 text-ink">{share.canCheck || share.checks > 0 ? share.checks : t('readOnlyShare')}</dd>
        </div>
      </dl>

      {notes.length > 0 ? (
        <div className="mt-3">
          <p className="m-0 text-ui font-semibold text-ink">{t('notes', { count: notes.length })}</p>
          <ul className="m-0 grid list-none p-0">
            {shown.map((note) => (
              <li key={note.id} className="border-t border-line py-2 first:border-t-0">
                <p className="m-0 text-body whitespace-pre-line wrap-anywhere text-ink">{note.note}</p>
                <p className="m-0 text-meta text-ink-2">
                  <span className="font-mono">{formatMoment(note.createdAt, locale, timeZone)}</span>
                  {name(note.animalId) ? ` · ${name(note.animalId)}` : null}
                </p>
              </li>
            ))}
          </ul>
          {notes.length > NOTES_FIRST ? (
            <Button variant="quiet" size="sm" className="-ml-3 max-w-none! min-h-11" aria-expanded={all} onClick={() => setAll((value) => !value)}>
              {all ? t('fewerNotes') : t('allNotes', { count: notes.length })}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {revoked ? null : (
          <>
            <Button variant="secondary" size="sm" className="min-h-11" onClick={onEdit}>
              {t(share.phase === 'ended' ? 'extend' : 'edit')}
            </Button>
            {past ? null : (
              <>
                <Button variant="quiet" size="sm" className="min-h-11" onClick={() => onConfirm('renew')}>
                  {t('renew')}
                </Button>
                <Button variant="quiet" size="sm" className="min-h-11" onClick={() => onConfirm('revoke')}>
                  {t('stop')}
                </Button>
              </>
            )}
          </>
        )}
        {past ? (
          <Button variant="quiet" size="sm" className="min-h-11" onClick={() => onConfirm('delete')}>
            {t('delete')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
