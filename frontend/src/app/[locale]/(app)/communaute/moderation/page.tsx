'use client';

import { Suspense, useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import * as Tabs from '@radix-ui/react-tabs';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import {
  COMMUNITY_LIMITS,
  COMMUNITY_REASONS,
  communityErrorKey,
  formatLongDate,
  moderationApi,
  type AppealItem,
  type CommunityMedia,
  type CommunityReason,
  type LogItem,
  type MessageExcerpt,
  type ModerationContent,
  type ModerationCounts,
  type ModerationPage,
  type QueueItem,
  type ReportedMember,
  type ReportedMessage,
} from '@/lib/community';
import { communityPostPath, communityProfilePath } from '@/lib/platform';
import { Badge, Button, Card, EmptyState, Field, Figure, Modal, SectionHeader, Skeleton, SkeletonGroup, Toast, cx } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, useCommunity } from '@/components/community/CommunityGate';
import CommunityNav, { CountPill } from '@/components/community/CommunityNav';
import { refreshCommunityStatus } from '@/components/community/communityStatus';
import { AppealBadge, useDecisionTitle, useReasonLabel, useStatementText } from '@/components/community/Decisions';
import { CharCount, CommunityAvatar, PlainText } from '@/components/community/primitives';
import { LoadMore, useCursorList } from '@/components/community/useCursorList';
import { useMediaSource } from '@/components/community/useMediaSource';

type ActionKind =
  | 'hide'
  | 'keepHidden'
  | 'delete'
  | 'restore'
  | 'dismiss'
  | 'suspend'
  | 'unsuspend'
  | 'removeAvatar'
  | 'removeBio'
  | 'deleteMessage'
  | 'dismissMessage'
  | 'resetHandle'
  | 'dismissMember'
  | 'uphold'
  | 'reverse';

interface PendingAction {
  kind: ActionKind;
  /** Contenu visé (publication ou réponse), membre, suspension à lever ou recours. */
  content?: ModerationContent;
  handle?: string;
  /** Signalement d'un message privé : l'équipe ne connaît que lui, jamais la conversation. */
  reportId?: string;
  decisionId?: string;
  appealId?: string;
  /** Recours contre une suppression : rien ne sera rétabli. */
  irreversible?: boolean;
  /** Ce recours porte sur un message privé. */
  reportedMessage?: boolean;
}

const NEEDS_REASON: ActionKind[] = ['hide', 'keepHidden', 'delete', 'deleteMessage', 'suspend', 'removeAvatar', 'removeBio', 'resetHandle'];
const DESTRUCTIVE = NEEDS_REASON;
/** Ces décisions ne préviennent personne : la note reste au journal. */
const INTERNAL: ActionKind[] = ['dismiss', 'dismissMember', 'dismissMessage'];
/** Rien n'est reproché : le membre reçoit une réponse, pas un exposé des motifs. */
const ANSWER: ActionKind[] = ['restore', 'unsuspend', 'uphold', 'reverse'];

/**
 * Décision d'opérateur : motif (liste fermée) quand la décision est défavorable, exposé des motifs
 * obligatoire (10 à 2 000 caractères, envoyé à l'auteur), durée pour une suspension.
 */
function ActionModal({ action, token, onClose, onDone }: { action: PendingAction | null; token: string; onClose: () => void; onDone: (message: string) => void }) {
  const t = useTranslations('community');
  const tc = useTranslations('common');
  const id = useId();
  const [reason, setReason] = useState<CommunityReason | ''>('');
  const [statement, setStatement] = useState('');
  const [days, setDays] = useState('7');
  const [errors, setErrors] = useState<{ reason?: string; statement?: string; days?: string; submit?: string }>({});
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setReason('');
    setStatement('');
    setDays('7');
    setErrors({});
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!action) return;
    const next: typeof errors = {};
    const needsReason = NEEDS_REASON.includes(action.kind);
    if (needsReason && !reason) next.reason = t('moderation.form.reasonRequired');
    const text = statement.trim();
    if (text.length < COMMUNITY_LIMITS.statementMin) next.statement = t('moderation.form.statementTooShort', { min: COMMUNITY_LIMITS.statementMin });
    const dayCount = Number.parseInt(days, 10);
    if (action.kind === 'suspend' && (!Number.isInteger(dayCount) || dayCount < 1 || dayCount > COMMUNITY_LIMITS.suspensionMaxDays)) {
      next.days = t('moderation.form.daysRange', { max: COMMUNITY_LIMITS.suspensionMaxDays });
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const c = action.content;
      const kind = c?.targetType === 'COMMENT' ? 'comments' : 'posts';
      switch (action.kind) {
        case 'hide':
        case 'keepHidden':
          await moderationApi.hide(token, kind, c!.targetId, { reason: reason as CommunityReason, statement: text });
          break;
        case 'delete':
          await moderationApi.remove(token, kind, c!.targetId, { reason: reason as CommunityReason, statement: text });
          break;
        case 'restore':
          await moderationApi.restore(token, kind, c!.targetId, { statement: text });
          break;
        case 'dismiss':
          await moderationApi.dismiss(token, kind, c!.targetId, { statement: text });
          break;
        case 'suspend': {
          const body = { reason: reason as CommunityReason, statement: text, days: dayCount };
          await (action.reportId ? moderationApi.suspendSender(token, action.reportId, body) : moderationApi.suspend(token, action.handle!, body));
          break;
        }
        case 'unsuspend':
          await moderationApi.liftSuspension(token, action.decisionId!, { statement: text });
          break;
        case 'removeAvatar':
          await moderationApi.removeAvatar(token, action.handle!, { reason: reason as CommunityReason, statement: text });
          break;
        case 'removeBio':
          await moderationApi.removeBio(token, action.handle!, { reason: reason as CommunityReason, statement: text });
          break;
        case 'deleteMessage':
          await moderationApi.removeMessage(token, action.reportId!, { reason: reason as CommunityReason, statement: text });
          break;
        case 'dismissMessage':
          await moderationApi.dismissMessage(token, action.reportId!, { statement: text });
          break;
        case 'resetHandle':
          await moderationApi.resetHandle(token, action.handle!, { reason: reason as CommunityReason, statement: text });
          break;
        case 'dismissMember':
          await moderationApi.dismissMember(token, action.handle!, { statement: text });
          break;
        case 'uphold':
        case 'reverse':
          await moderationApi.resolveAppeal(token, action.appealId!, { outcome: action.kind === 'uphold' ? 'UPHELD' : 'REVERSED', statement: text });
          break;
      }
      const done = t(`moderation.done.${action.kind}`);
      reset();
      onDone(done);
    } catch (err) {
      setErrors({ submit: t(`errors.${communityErrorKey(err)}.title`) });
    } finally {
      setBusy(false);
    }
  };

  const destructive = action !== null && DESTRUCTIVE.includes(action.kind);
  const text = action === null ? 'statement' : INTERNAL.includes(action.kind) ? 'note' : ANSWER.includes(action.kind) ? 'answer' : 'statement';
  /** Auteur d'un message signalé, parti depuis : plus de pseudo à nommer. */
  const former = action?.kind === 'suspend' && action.reportId !== undefined && !action.handle;
  const description = !action ? undefined : former ? t('moderation.actions.suspend.bodyFormer') : t(action.kind === 'reverse' && action.irreversible ? (action.reportedMessage ? 'moderation.actions.reverse.bodyMessage' : 'moderation.actions.reverse.bodyDeleted') : `moderation.actions.${action.kind}.body`);
  return (
    <Modal
      open={action !== null}
      onClose={close}
      title={former ? t('moderation.actions.suspend.titleFormer') : action ? t(`moderation.actions.${action.kind}.title`, { handle: action.handle ?? action.content?.authorHandle ?? '' }) : ''}
      description={description}
      dismissible={!busy}
      size="lg"
    >
      <form onSubmit={submit} className="grid gap-5" noValidate>
        {action && NEEDS_REASON.includes(action.kind) ? (
          <Field label={t('moderation.form.reason')} error={errors.reason} required>
            <select value={reason} onChange={(e) => setReason(e.target.value as CommunityReason | '')}>
              <option value="">{t('moderation.form.chooseReason')}</option>
              {COMMUNITY_REASONS.map((value) => (
                <option key={value} value={value}>
                  {t(`reasons.${value}.label`)}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {action?.kind === 'suspend' ? (
          <Field label={t('moderation.form.days')} hint={t('moderation.form.daysHint', { max: COMMUNITY_LIMITS.suspensionMaxDays })} error={errors.days} required>
            <input type="number" inputMode="numeric" min={1} max={COMMUNITY_LIMITS.suspensionMaxDays} value={days} onChange={(e) => setDays(e.target.value)} className="max-w-32 font-mono" />
          </Field>
        ) : null}
        <Field
          id={`${id}-statement`}
          label={t(`moderation.form.${text}`)}
          hint={
            <span className="flex flex-wrap justify-between gap-2">
              <span>{t(`moderation.form.${text}Hint`)}</span>
              <CharCount value={statement} max={COMMUNITY_LIMITS.statementMax} />
            </span>
          }
          error={errors.statement}
          required
        >
          <textarea rows={4} value={statement} maxLength={COMMUNITY_LIMITS.statementMax} onChange={(e) => setStatement(e.target.value)} />
        </Field>
        {errors.submit ? (
          <p role="alert" className="m-0 text-ui font-medium text-danger">
            {errors.submit}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant={destructive ? 'danger' : 'primary'} loading={busy}>
            {action ? t(`moderation.actions.${action.kind}.confirm`) : ''}
          </Button>
          <Button variant="secondary" onClick={close} disabled={busy}>
            {tc('cancel')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ModerationPhoto({ media, hidden, alt }: { media: CommunityMedia; hidden: boolean; alt: string }) {
  const { token } = useCommunity();
  const src = useMediaSource(media.url, { hidden, token });
  if (!src) return <Figure alt={alt} ratio="1/1" fallbackKind="other" />;
  return <Figure key={src} userPhoto src={src} alt={alt} ratio="1/1" fallbackKind="other" sizes="96px" />;
}

function ContentBlock({ content }: { content: ModerationContent }) {
  const t = useTranslations('community');
  const locale = useLocale();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 text-meta text-ink-2">
        <Badge tone={content.targetType === 'POST' ? 'accent' : 'neutral'}>{t(`moderation.target.${content.targetType}`)}</Badge>
        {content.postType ? <Badge>{t(`type.${content.postType}`)}</Badge> : null}
        {content.status !== 'VISIBLE' ? (
          <Badge tone="warn" dot>
            {t(`moderation.status.${content.status}`)}
          </Badge>
        ) : null}
        <span className="font-medium text-ink">{content.authorHandle ? `@${content.authorHandle}` : t('card.formerMember')}</span>
        <span className="font-mono">{formatLongDate(content.createdAt, locale)}</span>
        {content.editedAt ? <span>{t('moderation.editedOn', { date: formatLongDate(content.editedAt, locale) })}</span> : null}
      </div>
      {content.body ? <PlainText text={content.body} className="rounded-control bg-sunken px-3 py-2 text-body text-ink" as="blockquote" /> : null}
      {content.media.length > 0 ? (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {content.media.map((m, i) => (
            <li key={m.id} className="size-24">
              <ModerationPhoto media={m} hidden={content.status !== 'VISIBLE'} alt={t('moderation.imageAlt', { n: i + 1 })} />
            </li>
          ))}
        </ul>
      ) : null}
      {content.postId ? (
        <Link
          href={communityPostPath(content.postId, content.targetType === 'COMMENT' ? content.targetId : undefined)}
          className="inline-flex min-h-11 items-center justify-self-start text-meta text-accent-text underline underline-offset-2"
        >
          {t('moderation.openPost')}
        </Link>
      ) : null}
    </div>
  );
}

/** Pourquoi une décision n'est pas proposée : personne ne juge son propre cas ni sa propre décision. */
function BlockedNote({ children }: { children: ReactNode }) {
  return <p className="m-0 border-t border-line pt-3 text-ui text-ink-2">{children}</p>;
}

/**
 * Décisions possibles sur un contenu. Masqué automatiquement, il attend un vrai choix : le rétablir ou
 * le garder masqué avec un motif ; « sans suite » n'a de sens que s'il est resté visible.
 */
function ContentActions({ content, onAction, reported = false }: { content: ModerationContent; onAction: (a: PendingAction) => void; reported?: boolean }) {
  const t = useTranslations('community');
  const hidden = content.status !== 'VISIBLE';
  if (content.isMine) return <BlockedNote>{t('moderation.ownContent')}</BlockedNote>;
  return (
    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
      {hidden ? (
        <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'restore', content })}>
          {t('moderation.actions.restore.short')}
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'hide', content })}>
          {t('moderation.actions.hide.short')}
        </Button>
      )}
      {content.status === 'HIDDEN_AUTO' ? (
        <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'keepHidden', content })}>
          {t('moderation.actions.keepHidden.short')}
        </Button>
      ) : null}
      {reported && !hidden ? (
        <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'dismiss', content })}>
          {t('moderation.actions.dismiss.short')}
        </Button>
      ) : null}
      <Button size="sm" variant="quiet" onClick={() => onAction({ kind: 'delete', content })}>
        {t('moderation.actions.delete.short')}
      </Button>
      {content.authorHandle ? (
        <Button size="sm" variant="quiet" onClick={() => onAction({ kind: 'suspend', content, handle: content.authorHandle! })}>
          {t('moderation.actions.suspend.short')}
        </Button>
      ) : null}
    </div>
  );
}

/** File paginée par décalage, lue par la même liste que le fil ; `version` change après chaque décision. */
function useQueue<T extends object>(name: string, version: number, load: (token: string, offset: number) => Promise<ModerationPage<T>>, idOf: (item: T) => string) {
  const { token } = useCommunity();
  return useCursorList<T & { id: string }>(`${name}-${version}`, async (cursor) => {
    const page = await load(token, cursor ? Number(cursor) : 0);
    return {
      items: page.items.map((item) => ({ ...item, id: idOf(item) })),
      nextCursor: page.nextOffset === null || page.nextOffset === undefined ? null : String(page.nextOffset),
    };
  });
}

type Queue<T extends { id: string }> = ReturnType<typeof useCursorList<T>>;

/** États communs des files : chargement, erreur, file vide, puis la liste et sa suite. */
function QueueList<T extends { id: string }>({ list, emptyTitle, emptyBody, children }: { list: Queue<T>; emptyTitle: string; emptyBody: string; children: (item: T) => ReactNode }) {
  if (list.loading) return <ListSkeleton />;
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />;
  if (list.items.length === 0) return <EmptyState headingLevel={2} title={emptyTitle} benefit={emptyBody} />;
  return (
    <>
      <ul className="m-0 grid list-none gap-4 p-0">
        {list.items.map((item) => (
          <Card as="li" key={item.id} className="grid gap-4">
            {children(item)}
          </Card>
        ))}
      </ul>
      {list.hasMore ? (
        <div className="mt-4">
          <LoadMore count={list.items.length} hasMore loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} allowAuto={false} />
        </div>
      ) : null}
    </>
  );
}

function ListSkeleton() {
  const t = useTranslations('community');
  return (
    <SkeletonGroup label={t('moderation.loading')} className="grid gap-3">
      <Skeleton shape="block" height={160} />
      <Skeleton shape="block" height={160} />
    </SkeletonGroup>
  );
}

type Reported = Pick<QueueItem, 'openReports' | 'firstReportedAt' | 'reasons' | 'details'>;

/** Ce que les signalants ont dit : nombre, motifs, précisions. */
function ReportSummary({ item }: { item: Reported }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const reasonOf = useReasonLabel();
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="danger" dot>
          {t('moderation.openReports', { count: item.openReports })}
        </Badge>
        {item.firstReportedAt ? <span className="font-mono text-meta text-ink-2">{t('moderation.firstReport', { date: formatLongDate(item.firstReportedAt, locale) })}</span> : null}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={t('moderation.reasonsLabel')}>
        {Object.entries(item.reasons).map(([reason, count]) => (
          <li key={reason}>
            <Badge>
              {reasonOf(reason)} · <span className="font-mono">{count}</span>
            </Badge>
          </li>
        ))}
      </ul>
    </>
  );
}

function ReportDetails({ details }: { details: Reported['details'] }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const reasonOf = useReasonLabel();
  if (details.length === 0) return null;
  return (
    <details className="text-ui">
      <summary className="flex min-h-11 cursor-pointer items-center text-accent-text">{t('moderation.details', { count: details.length })}</summary>
      <ul className="m-0 mt-2 grid list-none gap-2 p-0">
        {details.map((d, i) => (
          <li key={i} className="grid gap-0.5 border-l border-line pl-3">
            <span className="text-meta text-ink-2">
              {reasonOf(d.reason)} · <span className="font-mono">{formatLongDate(d.createdAt, locale)}</span>
            </span>
            {d.details ? <PlainText text={d.details} className="text-ui text-ink" /> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

const contentId = (item: ModerationContent) => `${item.targetType}-${item.targetId}`;

function QueuePanel({ version, onAction }: { version: number; onAction: (a: PendingAction) => void }) {
  const t = useTranslations('community');
  const list = useQueue('queue', version, moderationApi.queue, contentId);
  return (
    <QueueList list={list} emptyTitle={t('moderation.queueEmptyTitle')} emptyBody={t('moderation.queueEmptyBody')}>
      {(item) => (
        <>
          <ReportSummary item={item} />
          <ContentBlock content={item} />
          <ReportDetails details={item.details} />
          <ContentActions content={item} onAction={onAction} reported />
        </>
      )}
    </QueueList>
  );
}

/** Dernières décisions prises sur un membre. */
function PastDecisions({ decisions }: { decisions: ReportedMember['decisions'] }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const titleOf = useDecisionTitle();
  if (decisions.length === 0) return null;
  return (
    <div className="grid gap-1">
      <p className="m-0 text-meta text-ink-2">{t('moderation.pastDecisions')}</p>
      <ul className="m-0 grid list-none gap-1 p-0 text-ui text-ink">
        {decisions.map((d) => (
          <li key={d.id}>
            {titleOf(d)} · <span className="font-mono text-meta text-ink-2">{formatLongDate(d.createdAt, locale)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Message signalé et les quelques messages qui le précèdent : tout ce que l'équipe en voit. */
function MessageBlock({ message }: { message: MessageExcerpt }) {
  const t = useTranslations('community');
  const locale = useLocale();
  return (
    <div className="grid gap-3">
      {message.context.length > 0 ? (
        <div className="grid gap-1">
          <p className="m-0 text-meta text-ink-2">{t('moderation.messageContext')}</p>
          <ul className="m-0 grid list-none gap-2 border-l border-line p-0 pl-3">
            {message.context.map((line, index) => (
              <li key={index} className="grid gap-0.5">
                <span className="text-meta text-ink-2">
                  {t(line.fromReporter ? 'moderation.fromReporter' : 'moderation.fromSender')} · <span className="font-mono">{formatLongDate(line.at, locale)}</span>
                </span>
                <PlainText text={line.body} className="text-ui text-ink" />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="grid gap-1">
        <p className="m-0 text-meta text-ink-2">
          {t('moderation.reportedMessage')} · <span className="font-mono">{formatLongDate(message.sentAt, locale)}</span>
        </p>
        <PlainText text={message.body} className="rounded-control bg-sunken px-3 py-2 text-body text-ink" as="blockquote" />
      </div>
    </div>
  );
}

function MessagesPanel({ version, onAction }: { version: number; onAction: (a: PendingAction) => void }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const reasonOf = useReasonLabel();
  const list = useQueue('messages', version, moderationApi.messages, (item: ReportedMessage) => item.id);
  return (
    <>
      <p className="m-0 mb-4 max-w-prose text-ui text-ink-2">{t('moderation.messagesNote')}</p>
      <QueueList list={list} emptyTitle={t('moderation.messagesEmptyTitle')} emptyBody={t('moderation.messagesEmptyBody')}>
        {(item) => (
          <>
            <div className="flex flex-wrap items-center gap-2 text-meta text-ink-2">
              <Badge tone="danger" dot>
                {reasonOf(item.reason)}
              </Badge>
              <span className="font-medium text-ink">{item.senderHandle ? `@${item.senderHandle}` : t('card.formerMember')}</span>
              <span className="font-mono">{t('moderation.reportedOn', { date: formatLongDate(item.reportedAt, locale) })}</span>
              {item.suspendedUntil ? <span className="text-warn">{t('moderation.suspendedUntil', { date: formatLongDate(item.suspendedUntil, locale) })}</span> : null}
            </div>
            <MessageBlock message={item} />
            {item.details ? (
              <div className="grid gap-0.5">
                <p className="m-0 text-meta text-ink-2">{t('moderation.reporterDetails')}</p>
                <PlainText text={item.details} className="text-ui text-ink" />
              </div>
            ) : null}
            <PastDecisions decisions={item.decisions} />
            {item.isMe ? (
              <BlockedNote>{t('moderation.ownMessage')}</BlockedNote>
            ) : (
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'deleteMessage', reportId: item.id, handle: item.senderHandle ?? '' })}>
                  {t('moderation.actions.deleteMessage.short')}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'dismissMessage', reportId: item.id })}>
                  {t('moderation.actions.dismissMessage.short')}
                </Button>
                <Button size="sm" variant="quiet" onClick={() => onAction({ kind: 'suspend', reportId: item.id, handle: item.senderHandle ?? undefined })}>
                  {t('moderation.actions.suspend.shortMember')}
                </Button>
              </div>
            )}
          </>
        )}
      </QueueList>
    </>
  );
}

function MembersPanel({ version, onAction }: { version: number; onAction: (a: PendingAction) => void }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const list = useQueue('members', version, moderationApi.members, (member: ReportedMember) => member.handle);
  return (
    <QueueList list={list} emptyTitle={t('moderation.membersEmptyTitle')} emptyBody={t('moderation.membersEmptyBody')}>
      {(member) => (
        <>
          <ReportSummary item={member} />
          <div className="flex flex-wrap items-center gap-3">
            <CommunityAvatar url={member.avatarUrl} size={56} />
            <div className="grid min-w-0 gap-0.5">
              <Link href={communityProfilePath(member.handle)} className="inline-flex min-h-11 items-center font-display text-h4 font-semibold text-ink no-underline hover:text-accent-text hover:underline">
                @{member.handle}
              </Link>
              <span className="text-meta text-ink-2">{t('member.since', { date: formatLongDate(member.memberSince, locale) })}</span>
              {member.suspendedUntil ? (
                <span className="text-meta text-warn">{t('moderation.suspendedUntil', { date: formatLongDate(member.suspendedUntil, locale) })}</span>
              ) : null}
            </div>
          </div>
          {member.bio ? <PlainText text={member.bio} className="rounded-control bg-sunken px-3 py-2 text-body text-ink" as="blockquote" /> : null}
          <ReportDetails details={member.details} />
          <PastDecisions decisions={member.decisions} />
          {member.isMe ? (
            <BlockedNote>{t('moderation.ownProfile')}</BlockedNote>
          ) : (
            <div className="flex flex-wrap gap-2 border-t border-line pt-3">
              {member.avatarUrl ? (
                <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'removeAvatar', handle: member.handle })}>
                  {t('moderation.actions.removeAvatar.short')}
                </Button>
              ) : null}
              {member.bio ? (
                <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'removeBio', handle: member.handle })}>
                  {t('moderation.actions.removeBio.short')}
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'resetHandle', handle: member.handle })}>
                {t('moderation.actions.resetHandle.short')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'dismissMember', handle: member.handle })}>
                {t('moderation.actions.dismissMember.short')}
              </Button>
              <Button size="sm" variant="quiet" onClick={() => onAction({ kind: 'suspend', handle: member.handle })}>
                {t('moderation.actions.suspend.shortMember')}
              </Button>
            </div>
          )}
        </>
      )}
    </QueueList>
  );
}

function HiddenPanel({ version, onAction }: { version: number; onAction: (a: PendingAction) => void }) {
  const t = useTranslations('community');
  const list = useQueue('hidden', version, moderationApi.hidden, contentId);
  return (
    <QueueList list={list} emptyTitle={t('moderation.hiddenEmptyTitle')} emptyBody={t('moderation.hiddenEmptyBody')}>
      {(item) => (
        <>
          <ContentBlock content={item} />
          <ContentActions content={item} onAction={onAction} />
        </>
      )}
    </QueueList>
  );
}

function AppealsPanel({ version, onAction }: { version: number; onAction: (a: PendingAction) => void }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const titleOf = useDecisionTitle();
  const reasonOf = useReasonLabel();
  const statementOf = useStatementText();
  const list = useQueue('appeals', version, moderationApi.appeals, (appeal: AppealItem) => appeal.id);
  return (
    <QueueList list={list} emptyTitle={t('moderation.appealsEmptyTitle')} emptyBody={t('moderation.appealsEmptyBody')}>
      {(item) => {
        const irreversible = item.action === 'DELETE' && !['USER', 'BIO'].includes(item.targetType);
        return (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{titleOf(item)}</span>
              <AppealBadge status={item.appealStatus} />
              <span className="font-mono text-meta text-ink-2">{formatLongDate(item.createdAt, locale)}</span>
              {item.subjectHandle ? <span className="text-meta text-ink-2">@{item.subjectHandle}</span> : null}
            </div>
            <dl className="m-0 grid gap-3">
              <div className="grid gap-0.5">
                <dt className="text-meta text-ink-2">{t('decisions.facts.reason')}</dt>
                <dd className="m-0 text-ui text-ink">{reasonOf(item.reason)}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-meta text-ink-2">{t('decisions.statementTitle')}</dt>
                <dd className="m-0">
                  <PlainText text={statementOf(item)} className="text-ui text-ink" />
                </dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-meta text-ink-2">
                  {t('moderation.appealText')}
                  {item.appealedAt ? <span className="font-mono"> · {formatLongDate(item.appealedAt, locale)}</span> : null}
                </dt>
                <dd className="m-0">
                  <PlainText text={item.appealText ?? ''} className="rounded-control bg-sunken px-3 py-2 text-ui text-ink" as="blockquote" />
                </dd>
              </div>
            </dl>
            {item.content ? <ContentBlock content={item.content} /> : null}
            {item.message ? <MessageBlock message={item.message} /> : null}
            {irreversible ? <p className="m-0 text-ui text-ink-2">{t(item.targetType === 'MESSAGE' ? 'moderation.appealDeletedMessage' : 'moderation.appealDeleted')}</p> : null}
            {item.blockedBy ? (
              <BlockedNote>{t(`moderation.blockedBy.${item.blockedBy}`)}</BlockedNote>
            ) : (
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <Button size="sm" variant="secondary" onClick={() => onAction({ kind: 'reverse', appealId: item.id, handle: item.subjectHandle ?? '', irreversible, reportedMessage: item.targetType === 'MESSAGE' })}>
                  {t('moderation.actions.reverse.short')}
                </Button>
                <Button size="sm" variant="quiet" onClick={() => onAction({ kind: 'uphold', appealId: item.id, handle: item.subjectHandle ?? '' })}>
                  {t('moderation.actions.uphold.short')}
                </Button>
              </div>
            )}
          </>
        );
      }}
    </QueueList>
  );
}

function LogPanel({ version, onAction }: { version: number; onAction: (a: PendingAction) => void }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const { token } = useCommunity();
  const titleOf = useDecisionTitle();
  const reasonOf = useReasonLabel();
  const statementOf = useStatementText();
  const fetchPage = useCallback((cursor: string | null) => moderationApi.log(token, cursor), [token]);
  const list = useCursorList<LogItem>(`log-${version}`, fetchPage);
  if (list.loading) return <ListSkeleton />;
  if (list.error) return <CommunityNotice errorKey={list.error} severity="urgent" onRetry={list.retry} />;
  if (list.items.length === 0) return <EmptyState headingLevel={2} title={t('moderation.logEmptyTitle')} benefit={t('moderation.logEmptyBody')} />;
  return (
    <>
      <ol className="m-0 grid list-none divide-y divide-line rounded-card border border-line bg-surface p-0">
        {list.items.map((item) => (
          <li key={item.id} className="grid gap-1 px-4 py-3">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{titleOf(item)}</span>
              {item.automated ? <Badge tone="info">{t('moderation.automated')}</Badge> : null}
              <AppealBadge status={item.appealStatus} />
            </span>
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-meta text-ink-2">
              <span className="font-mono">{formatLongDate(item.createdAt, locale)}</span>
              {item.subjectHandle ? <span>@{item.subjectHandle}</span> : null}
              {item.reason ? <span>{reasonOf(item.reason)}</span> : null}
              <span>{item.operatorHandle ? t('moderation.by', { handle: item.operatorHandle }) : item.automated ? t('moderation.byAutomation') : t('moderation.byTeam')}</span>
              {item.notifiedAt ? null : <span className="text-warn">{t('moderation.notNotified')}</span>}
            </span>
            <PlainText text={statementOf(item)} clamp className="text-ui text-ink" />
            {item.canLift ? (
              <div>
                <Button size="sm" variant="quiet" onClick={() => onAction({ kind: 'unsuspend', decisionId: item.id, handle: item.subjectHandle ?? '' })}>
                  {t('moderation.actions.unsuspend.short')}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <LoadMore count={list.items.length} hasMore={list.hasMore} loading={list.loadingMore} error={list.moreError} onLoadMore={list.loadMore} allowAuto={false} />
    </>
  );
}

const TABS = ['queue', 'members', 'messages', 'appeals', 'hidden', 'log'] as const;
type ModerationTab = (typeof TABS)[number];
/** Onglet dans l'adresse (`?onglet=recours`) : l'e-mail d'alerte et le retour du navigateur ouvrent le bon. */
const TAB_SLUGS: Record<ModerationTab, string> = { queue: 'contenus', members: 'membres', messages: 'messages', appeals: 'recours', hidden: 'masques', log: 'journal' };
const tabFromSlug = (slug: string | null): ModerationTab => TABS.find((tab) => TAB_SLUGS[tab] === slug) ?? 'queue';
/** Files dont le nombre attend une décision ; les contenus masqués et le journal n'attendent rien. */
const TAB_COUNTS: Partial<Record<ModerationTab, keyof ModerationCounts>> = { queue: 'reports', members: 'members', messages: 'messages', appeals: 'appeals' };

function TabCount({ counts, tab }: { counts: ModerationCounts | null; tab: ModerationTab }) {
  const t = useTranslations('community');
  const field = TAB_COUNTS[tab];
  const count = (counts && field ? counts[field] : 0) ?? 0;
  return <CountPill count={count} active={false} label={t('nav.pending', { count })} />;
}

function ModerationView() {
  const t = useTranslations('community');
  const { token } = useCommunity();
  const slug = useSearchParams().get('onglet');
  const [opened, setOpened] = useState({ slug, tab: tabFromSlug(slug) });
  if (opened.slug !== slug) setOpened({ slug, tab: tabFromSlug(slug) });
  const { tab } = opened;
  const openTab = (next: ModerationTab) => {
    setOpened({ slug, tab: next });
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${next === 'queue' ? '' : `?onglet=${TAB_SLUGS[next]}`}`);
  };
  const [action, setAction] = useState<PendingAction | null>(null);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [counts, setCounts] = useState<ModerationCounts | null>(null);

  // Accès : l'API répond 403 à un compte qui n'est pas opérateur (ou dont l'e-mail n'est pas vérifié).
  useEffect(() => {
    let cancelled = false;
    moderationApi
      .counts(token)
      .then((data) => {
        if (cancelled) return;
        setCounts(data);
        setAllowed(true);
      })
      .catch((err: unknown) => !cancelled && setAllowed(!(err instanceof ApiError && (err.status === 403 || err.status === 401))));
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  if (allowed === null) return <ListSkeleton />;
  if (!allowed) {
    return <EmptyState size="page" headingLevel={2} title={t('moderation.forbiddenTitle')} benefit={t('moderation.forbiddenBody')} />;
  }

  return (
    <>
      <Tabs.Root value={tab} onValueChange={(v) => openTab(v as ModerationTab)} className="grid gap-5">
        <Tabs.List aria-label={t('moderation.tabsLabel')} className="flex flex-wrap gap-2">
          {TABS.map((value) => (
            <Tabs.Trigger
              key={value}
              value={value}
              className={cx(
                'inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 text-ui font-medium transition-colors',
                tab === value ? 'border-accent bg-accent-soft text-ink' : 'border-line bg-surface text-ink-2 hover:bg-sunken hover:text-ink',
              )}
            >
              {t(`moderation.tabs.${value}`)}
              <TabCount counts={counts} tab={value} />
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="queue">{tab === 'queue' ? <QueuePanel version={version} onAction={setAction} /> : null}</Tabs.Content>
        <Tabs.Content value="members">{tab === 'members' ? <MembersPanel version={version} onAction={setAction} /> : null}</Tabs.Content>
        <Tabs.Content value="messages">{tab === 'messages' ? <MessagesPanel version={version} onAction={setAction} /> : null}</Tabs.Content>
        <Tabs.Content value="hidden">{tab === 'hidden' ? <HiddenPanel version={version} onAction={setAction} /> : null}</Tabs.Content>
        <Tabs.Content value="appeals">{tab === 'appeals' ? <AppealsPanel version={version} onAction={setAction} /> : null}</Tabs.Content>
        <Tabs.Content value="log">{tab === 'log' ? <LogPanel version={version} onAction={setAction} /> : null}</Tabs.Content>
      </Tabs.Root>
      <ActionModal
        action={action}
        token={token}
        onClose={() => setAction(null)}
        onDone={(message) => {
          setAction(null);
          setVersion((v) => v + 1);
          void refreshCommunityStatus(token);
          setToast(message);
        }}
      />
      {toast ? <Toast type="success" message={toast} onClose={() => setToast(null)} /> : null}
    </>
  );
}

/** File de modération (opérateurs) : contenus, membres et messages signalés, recours, contenus masqués, journal. */
export default function CommunityModerationPage() {
  const t = useTranslations('community');
  return (
    <CommunityGate>
      <CommunityPage>
        <SectionHeader title={t('moderation.title')} description={t('moderation.lead')} />
        <CommunityNav current="moderation" />
        <Suspense fallback={null}>
          <ModerationView />
        </Suspense>
      </CommunityPage>
    </CommunityGate>
  );
}
