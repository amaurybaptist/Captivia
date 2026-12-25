'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircle2, Flag, Pencil, Trash2, type LucideIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Badge, Button, cx } from '@/components/ui';
import {
  COMMUNITY_LIMITS,
  communityApi,
  communityErrorKey,
  type CommunityComment,
  type CommunityErrorKey,
} from '@/lib/community';
import { communityProfilePath } from '@/lib/platform';
import { CharCount, CommunityAvatar, EditedMark, PostTime } from './primitives';
import { RichText } from './RichText';

/** Formulaire de réponse : commentaire racine, réponse à un commentaire, ou correction (`editing`). */
export function CommentForm({
  token,
  postId,
  parentId,
  editing,
  label,
  submitLabel,
  autoFocus = false,
  onSaved,
  onCancel,
}: {
  token: string;
  postId: string;
  parentId?: string;
  /** Réponse à corriger : le formulaire part de son texte. */
  editing?: CommunityComment;
  label: string;
  submitLabel: string;
  autoFocus?: boolean;
  onSaved: (comment: CommunityComment) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations('community');
  const tc = useTranslations('common');
  const id = useId();
  const [body, setBody] = useState(editing?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  const tooLong = body.length > COMMUNITY_LIMITS.commentBody;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (!text) {
      setError('bodyRequired');
      return;
    }
    if (tooLong) return;
    if (editing && text === editing.body) {
      onCancel?.();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await communityApi.editComment(token, editing.id, text)
        : await communityApi.comment(token, postId, { body: text, ...(parentId ? { parentId } : {}) });
      if (!editing) setBody('');
      onSaved({ ...saved, replies: saved.replies ?? [] });
    } catch (err) {
      setError(communityErrorKey(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-2" noValidate>
      <label htmlFor={`${id}-body`} className="text-ui font-medium text-ink">
        {label}
      </label>
      <textarea
        id={`${id}-body`}
        rows={parentId || editing ? 2 : 3}
        value={body}
        autoFocus={autoFocus}
        onChange={(e) => {
          setBody(e.target.value);
          if (error === 'bodyRequired') setError(null);
        }}
        aria-invalid={error || tooLong ? true : undefined}
        aria-describedby={`${id}-count${error ? ` ${id}-error` : ''}`}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CharCount id={`${id}-count`} value={body} max={COMMUNITY_LIMITS.commentBody} />
        <div className="flex flex-wrap gap-2">
          {onCancel ? (
            <Button variant="quiet" size="sm" onClick={onCancel} disabled={busy}>
              {tc('cancel')}
            </Button>
          ) : null}
          <Button type="submit" size="sm" loading={busy} disabled={tooLong}>
            {submitLabel}
          </Button>
        </div>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="m-0 text-meta font-medium text-danger">
          {t(`errors.${error}.title`)} {error !== 'bodyRequired' ? t(`errors.${error}.body`) : null}
        </p>
      ) : null}
    </form>
  );
}

export interface CommentActions {
  canReply: boolean;
  /** Le compte peut écrire : il peut aussi corriger ses réponses. */
  canEdit: boolean;
  /** Auteur de la question : peut marquer la réponse utile. */
  canMarkHelpful: boolean;
  onReport: (comment: CommunityComment) => void;
  onDelete: (comment: CommunityComment) => void;
  onEdited: (comment: CommunityComment) => void;
  onToggleHelpful: (comment: CommunityComment) => void;
  onReplyCreated: (parentId: string, reply: CommunityComment) => void;
  helpfulBusy: string | null;
}

/** Action discrète d'une réponse : icône seule, pour que tout tienne sur une ligne au téléphone. */
function IconAction({ icon: Icon, label, onClick, expanded }: { icon: LucideIcon; label: string; onClick: () => void; expanded?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-expanded={expanded}
      title={label}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

/** Une réponse : auteur, date, texte brut, marque « réponse utile », actions discrètes. */
export function CommentItem({
  comment,
  token,
  actions,
  isReply = false,
}: {
  comment: CommunityComment;
  token: string;
  actions: CommentActions;
  isReply?: boolean;
}) {
  const t = useTranslations('community');
  const tc = useTranslations('common');
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const handle = comment.author.handle;
  const hidden = comment.status !== 'VISIBLE';
  const item = useRef<HTMLLIElement>(null);
  // Le formulaire qui se ferme emporte le focus : il revient à la réponse, pas en haut du document.
  const close = (form: (open: boolean) => void) => {
    item.current?.focus({ preventScroll: true });
    form(false);
  };

  return (
    <li
      ref={item}
      id={`reponse-${comment.id}`}
      tabIndex={-1}
      className={cx(
        'grid scroll-mt-24 gap-1 pb-1',
        comment.isHelpful ? 'rounded-control bg-ok-soft px-3 pt-3 shadow-[inset_3px_0_0_var(--ok)]' : isReply ? 'pt-4 pl-4' : 'pt-4 first:pt-0',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <CommunityAvatar url={comment.author.avatarUrl} size={28} />
        {handle ? (
          <Link href={communityProfilePath(handle)} className="cv-hit text-ui font-semibold text-ink no-underline hover:text-accent-text hover:underline">
            @{handle}
          </Link>
        ) : (
          <span className="text-ui font-semibold text-ink-2">{t('card.formerMember')}</span>
        )}
        <span>
          <PostTime iso={comment.createdAt} />
          <EditedMark at={comment.editedAt} />
        </span>
        {comment.isHelpful ? (
          <Badge tone="ok">
            <CheckCircle2 size={14} aria-hidden="true" className="mr-1 inline align-[-2px]" />
            {t('comments.helpful')}
          </Badge>
        ) : null}
        {hidden ? (
          <Badge tone="warn" dot>
            {t('card.hidden')}
          </Badge>
        ) : null}
      </div>
      {editing ? (
        <CommentForm
          token={token}
          postId={comment.postId}
          editing={comment}
          label={t('comments.editLabel')}
          submitLabel={tc('save')}
          autoFocus
          onCancel={() => close(setEditing)}
          onSaved={(saved) => {
            close(setEditing);
            actions.onEdited(saved);
          }}
        />
      ) : (
        <>
          <RichText text={comment.body} mentions={comment.mentions} className="text-body text-ink" />
          <div className="-ml-3 flex items-center gap-x-1">
            {actions.canReply && !isReply ? (
              <Button variant="quiet" size="sm" onClick={() => setReplying((v) => !v)} aria-expanded={replying}>
                {t('comments.reply')}
              </Button>
            ) : null}
            {actions.canMarkHelpful && !comment.isMine && !hidden ? (
              <Button variant="quiet" size="sm" wrap onClick={() => actions.onToggleHelpful(comment)} loading={actions.helpfulBusy === comment.id} aria-pressed={comment.isHelpful}>
                {comment.isHelpful ? t('comments.unmarkHelpful') : t('comments.markHelpful')}
              </Button>
            ) : null}
            <span className="flex-1" />
            {comment.isMine ? (
              <>
                {actions.canEdit && !hidden ? <IconAction icon={Pencil} label={t('comments.edit')} onClick={() => setEditing(true)} /> : null}
                <IconAction icon={Trash2} label={t('comments.delete')} onClick={() => actions.onDelete(comment)} />
              </>
            ) : (
              <IconAction icon={Flag} label={t('comments.report')} onClick={() => actions.onReport(comment)} />
            )}
          </div>
        </>
      )}
      {replying ? (
        <div className="border-l border-line pl-4">
          <CommentForm
            token={token}
            postId={comment.postId}
            parentId={comment.id}
            label={t('comments.replyTo', { handle: handle ?? '' })}
            submitLabel={t('comments.sendReply')}
            autoFocus
            onCancel={() => close(setReplying)}
            onSaved={(reply) => {
              close(setReplying);
              actions.onReplyCreated(comment.id, reply);
            }}
          />
        </div>
      ) : null}
      {comment.replies && comment.replies.length > 0 ? (
        <ul className="m-0 list-none border-l border-line p-0" aria-label={t('comments.repliesTo', { handle: handle ?? '' })}>
          {comment.replies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} token={token} actions={actions} isReply />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
