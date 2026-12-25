'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Flag, Trash2, UserX } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { Alert, Button, EmptyState, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import {
  COMMUNITY_LIMITS,
  communityApi,
  communityErrorKey,
  formatLongDate,
  lookupErrorKey,
  newClientKey,
  type CommunityErrorKey,
  type Conversation,
  type PrivateMessage,
} from '@/lib/community';
import { communityProfilePath } from '@/lib/platform';
import { CommunityNotice, EligibilityNotice, useCommunity } from './CommunityGate';
import { forgetFeed } from './communityMemory';
import { refreshUnreadMessages } from './communityStatus';
import { CharCount, CommunityAvatar, ConfirmModal, PlainText } from './primitives';
import ReportModal, { type ReportTarget } from './ReportModal';
import { useVisibleInterval } from './useVisibleInterval';

const REFRESH_MS = 15_000;
/** Assez près du bas pour que l'arrivée d'un message fasse suivre la lecture. */
const NEAR_BOTTOM_PX = 120;

/** Du plus récent au plus ancien, sans doublon : page relue, envois et suite se recouvrent. */
function merge(a: PrivateMessage[], b: PrivateMessage[]): PrivateMessage[] {
  const byId = new Map([...a, ...b].map((m) => [m.id, m]));
  return [...byId.values()].sort((x, y) => (x.createdAt < y.createdAt ? 1 : x.createdAt > y.createdAt ? -1 : 0));
}

function Bubble({ message, handle, onReport }: { message: PrivateMessage; handle: string; onReport: () => void }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(message.createdAt));
  return (
    <div className={cx('flex max-w-full items-end gap-1', message.sentByMe ? 'justify-end pl-10' : 'pr-2')}>
      <div className={cx('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5 rounded-card px-3.5 py-2', message.sentByMe ? 'bg-accent-soft' : 'bg-sunken')}>
        <span className="sr-only">{message.sentByMe ? t('messages.you') : `@${handle}`}</span>
        <PlainText text={message.body} className="text-body text-ink" />
        <time dateTime={message.createdAt} className="justify-self-end font-mono text-meta text-ink-2" suppressHydrationWarning>
          {time}
        </time>
      </div>
      {message.sentByMe ? null : (
        <button
          type="button"
          onClick={onReport}
          aria-label={t('messages.report')}
          title={t('messages.report')}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
        >
          <Flag size={14} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function Composer({ handle, asRequest, onSent }: { handle: string; asRequest: boolean; onSent: (message: PrivateMessage) => void }) {
  const t = useTranslations('community');
  const { token } = useCommunity();
  const id = useId();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  /** Un même texte renvoyé après une coupure porte le même jeton : il n'arrive qu'une fois. */
  const attempt = useRef<{ text: string; key: string } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (!text) {
      setError('bodyRequired');
      field.current?.focus();
      return;
    }
    if (busy) return;
    if (attempt.current?.text !== text) attempt.current = { text, key: newClientKey() };
    setBusy(true);
    setError(null);
    try {
      const sent = await communityApi.sendMessage(token, handle, { body: text, clientKey: attempt.current.key });
      attempt.current = null;
      setBody('');
      onSent(sent);
    } catch (err) {
      setError(communityErrorKey(err));
    } finally {
      setBusy(false);
      field.current?.focus();
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-2" noValidate>
      {asRequest ? (
        <p id={`${id}-request`} className="m-0 text-ui text-ink-2">
          {t('messages.requestNote', { handle })}
        </p>
      ) : null}
      <label htmlFor={`${id}-body`} className="text-ui font-medium text-ink">
        {t('messages.label', { handle })}
      </label>
      <textarea
        ref={field}
        id={`${id}-body`}
        rows={2}
        value={body}
        maxLength={COMMUNITY_LIMITS.message}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-count${asRequest ? ` ${id}-request` : ''}${error ? ` ${id}-error` : ''}`}
        onChange={(e) => {
          setBody(e.target.value);
          if (error) setError(null);
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CharCount id={`${id}-count`} value={body} max={COMMUNITY_LIMITS.message} />
        <Button type="submit" size="sm" loading={busy}>
          {t('messages.send')}
        </Button>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="m-0 text-meta font-medium text-danger">
          {t(`errors.${error}.title`)}
          {error === 'bodyRequired' ? null : `. ${t(`errors.${error}.body`)}`}
        </p>
      ) : null}
    </form>
  );
}

/**
 * Une conversation à deux, en texte seul. Relue toutes les quinze secondes tant que l'écran est
 * visible ; ouvrir la conversation vaut lecture, sans que l'autre membre en soit averti.
 */
export default function ConversationView({ handle }: { handle: string }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const router = useRouter();
  const { token, me } = useCommunity();
  const [data, setData] = useState<Conversation | null>(null);
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [older, setOlder] = useState<{ busy: boolean; error: CommunityErrorKey | null }>({ busy: false, error: null });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [confirm, setConfirm] = useState<'delete' | 'decline' | 'block' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const read = useRef<string | null>(null);

  const receive = useCallback((next: Conversation, first: boolean) => {
    setData((prev) => ({
      ...next,
      items: prev && !first ? merge(prev.items, next.items) : next.items,
      // Les anciens messages déjà chargés gardent leur propre suite.
      nextCursor: prev && !first ? prev.nextCursor : next.nextCursor,
    }));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (handle ? communityApi.conversation(token, handle) : Promise.reject(new Error('handle')))
      .then((next) => {
        if (cancelled) return;
        receive(next, true);
        setError(null);
      })
      .catch((err: unknown) => !cancelled && setError(handle ? lookupErrorKey(err) : 'notFound'));
    return () => {
      cancelled = true;
    };
  }, [token, handle, attempt, receive]);

  const refresh = useCallback(() => {
    communityApi
      .conversation(token, handle)
      .then((next) => receive(next, false))
      .catch((err: unknown) => {
        // Bloqué ou parti entre-temps : la page le dit ; une coupure passagère ne vide rien.
        if (lookupErrorKey(err) === 'notFound') setError('notFound');
      });
  }, [token, handle, receive]);
  useVisibleInterval(refresh, REFRESH_MS, data !== null && error === null);

  const items = data?.items;
  const newestReceived = items?.find((m) => !m.sentByMe)?.id ?? null;
  useEffect(() => {
    if (!newestReceived || read.current === newestReceived || document.visibilityState === 'hidden') return;
    read.current = newestReceived;
    communityApi
      .readConversation(token, handle, newestReceived)
      .then(() => refreshUnreadMessages(token))
      .catch(() => {
        read.current = null;
      });
  }, [newestReceived, token, handle]);

  // En bas à l'ouverture et à chaque message, sauf si l'on relit plus haut ; les anciens messages
  // s'ajoutent au-dessus sans déplacer ce qui est sous les yeux.
  const view = useRef({ newest: '', oldest: '', height: 0 });
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !items || items.length === 0) return;
    const before = view.current;
    const next = { newest: items[0].id, oldest: items[items.length - 1].id, height: element.scrollHeight };
    const near = before.height - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX;
    if (!before.newest || (before.newest !== next.newest && (near || items[0].sentByMe))) element.scrollTop = element.scrollHeight;
    else if (before.oldest !== next.oldest) element.scrollTop += next.height - before.height;
    view.current = next;
  }, [items]);

  if (error === 'notFound') {
    return (
      <EmptyState
        size="page"
        headingLevel={1}
        title={t('messages.goneTitle')}
        benefit={t('messages.goneBody')}
        action={
          <Link href="/communaute/messages" className={buttonClasses({ variant: 'secondary' })}>
            {t('messages.back')}
          </Link>
        }
      />
    );
  }
  if (!data) {
    if (error) {
      return (
        <CommunityNotice
          errorKey={error}
          severity="urgent"
          token={token}
          onRetry={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        />
      );
    }
    return (
      <SkeletonGroup label={t('messages.loadingOne')} className="grid gap-4">
        <Skeleton width="40%" height={32} />
        <Skeleton shape="block" height={56} width="70%" />
        <Skeleton shape="block" height={56} width="60%" className="justify-self-end" />
      </SkeletonGroup>
    );
  }

  const other = data.member.handle;
  const thread = [...data.items].reverse();
  const loadOlder = async () => {
    if (!data.nextCursor) return;
    setOlder({ busy: true, error: null });
    try {
      const page = await communityApi.conversation(token, handle, data.nextCursor);
      setData((prev) => prev && { ...prev, items: merge(prev.items, page.items), nextCursor: page.nextCursor });
      setOlder({ busy: false, error: null });
    } catch (err) {
      setOlder({ busy: false, error: communityErrorKey(err) });
    }
  };
  const accept = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await communityApi.acceptConversation(token, other);
      setData({ ...data, state: 'open', canWrite: true, asRequest: false });
      refreshUnreadMessages(token);
    } catch (err) {
      setActionError(t(`errors.${communityErrorKey(err)}.title`));
    } finally {
      setBusy(false);
    }
  };
  const runConfirm = async () => {
    setBusy(true);
    setActionError(null);
    try {
      if (confirm === 'block') {
        await communityApi.block(token, other);
        forgetFeed();
      } else await communityApi.deleteConversation(token, other);
      refreshUnreadMessages(token);
      router.replace('/communaute/messages');
    } catch (err) {
      setActionError(t(`errors.${communityErrorKey(err)}.title`));
      setBusy(false);
    }
  };
  const action = 'px-2 sm:px-3';

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="m-0 flex min-w-0 items-center gap-3 text-h3 text-ink">
          <CommunityAvatar url={data.member.avatarUrl} size={40} />
          <Link href={communityProfilePath(other)} className="cv-hit min-w-0 text-ink no-underline [overflow-wrap:anywhere] hover:text-accent-text hover:underline">
            @{other}
          </Link>
        </h1>
        <div className="flex gap-1">
          {thread.length > 0 ? (
            <Button variant="quiet" size="sm" className={action} title={t('messages.delete')} aria-label={t('messages.delete')} onClick={() => setConfirm('delete')}>
              <Trash2 size={16} aria-hidden="true" />
              <span aria-hidden="true" className="hidden sm:inline">
                {t('comments.delete')}
              </span>
            </Button>
          ) : null}
          <Button variant="quiet" size="sm" className={action} title={t('blocks.blockHandle', { handle: other })} aria-label={t('blocks.blockHandle', { handle: other })} onClick={() => setConfirm('block')}>
            <UserX size={16} aria-hidden="true" />
            <span aria-hidden="true" className="hidden sm:inline">
              {t('blocks.block')}
            </span>
          </Button>
        </div>
      </header>

      {thread.length > 0 ? (
        <div className="grid gap-2">
          {data.nextCursor ? (
            <div className="grid justify-items-center gap-1">
              <Button variant="quiet" size="sm" loading={older.busy} onClick={() => void loadOlder()}>
                {t('messages.older')}
              </Button>
              {older.error ? (
                <p role="alert" className="m-0 text-meta font-medium text-danger">
                  {t(`errors.${older.error}.title`)}
                </p>
              ) : null}
            </div>
          ) : null}
          <div
            ref={box}
            role="log"
            tabIndex={0}
            aria-label={t('messages.thread', { handle: other })}
            className="grid max-h-[56dvh] grid-cols-[minmax(0,1fr)] content-start gap-2 overflow-y-auto overscroll-contain rounded-card border border-line bg-surface p-3 sm:p-4"
          >
            {thread.map((message, index) => {
              const day = formatLongDate(message.createdAt, locale);
              const newDay = index === 0 || formatLongDate(thread[index - 1].createdAt, locale) !== day;
              return (
                <div key={message.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
                  {newDay ? <p className="m-0 py-1 text-center font-mono text-meta text-ink-2">{day}</p> : null}
                  <Bubble message={message} handle={other} onReport={() => setReport({ kind: 'message', id: message.id })} />
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {actionError && !confirm ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {actionError}
        </p>
      ) : null}
      {data.state === 'received' ? (
        <Alert
          severity="info"
          title={t('messages.receivedTitle', { handle: other })}
          action={
            <div className="flex flex-wrap gap-2">
              <Button size="sm" loading={busy && !confirm} onClick={() => void accept()}>
                {t('messages.accept')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setConfirm('decline')}>
                {t('messages.decline')}
              </Button>
            </div>
          }
        >
          {t('messages.receivedBody')}
        </Alert>
      ) : data.state === 'sent' ? (
        <Alert severity="info" title={t('messages.sentTitle')}>
          {t('messages.sentBody', { handle: other })}
        </Alert>
      ) : !me.canPublish ? (
        <EligibilityNotice />
      ) : data.canWrite ? (
        <Composer
          handle={other}
          asRequest={data.asRequest}
          onSent={(message) => {
            setData((prev) => prev && { ...prev, items: merge([message], prev.items) });
            // Une demande attend une réponse, une réponse accepte : l'API sait où l'on en est.
            if (data.state !== 'open') refresh();
          }}
        />
      ) : (
        <CommunityNotice errorKey="messagesClosed" severity="info" />
      )}
      <p className="m-0 text-meta text-ink-2">{t('messages.privacy')}</p>

      <ReportModal target={report} token={token} onClose={() => setReport(null)} />
      <ConfirmModal
        open={confirm !== null}
        title={confirm === 'block' ? t('blocks.confirmTitle', { handle: other }) : t(confirm === 'decline' ? 'messages.declineTitle' : 'messages.deleteTitle')}
        message={confirm === 'block' ? t('blocks.confirmBody') : t(confirm === 'decline' ? 'messages.declineBody' : 'messages.deleteBody', { handle: other })}
        confirmLabel={confirm === 'block' ? t('blocks.block') : t(confirm === 'decline' ? 'messages.decline' : 'comments.delete')}
        busy={busy}
        error={actionError}
        onConfirm={runConfirm}
        onCancel={() => {
          setConfirm(null);
          setActionError(null);
        }}
      />
    </>
  );
}
