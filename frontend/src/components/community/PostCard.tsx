'use client';

import { SpeciesName } from '@/components/species/SpeciesName';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Bookmark, Flag, Heart, MessageCircle, PawPrint, Pencil, Share2, Trash2, UserX, type LucideIcon } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Badge, cx } from '@/components/ui';
import {
  communityApi,
  communityErrorKey,
  animalSpeciesName,
  type CommunityErrorKey,
  type CommunityPost,
} from '@/lib/community';
import { communityPostPath, communityProfilePath, communityTopicPath } from '@/lib/platform';
import { PhotoGrid } from './Photos';
import { CommunityAvatar, EditedMark, PostTime } from './primitives';
import { RichText } from './RichText';

type LikeState = Pick<CommunityPost, 'likedByMe' | 'likeCount'>;

/** « J'aime » : bascule immédiate (rétablie si l'API refuse), compteur en mono, `aria-pressed`. */
export function LikeButton({
  post,
  token,
  onError,
  onChange,
}: {
  post: CommunityPost;
  token: string;
  onError?: (key: CommunityErrorKey) => void;
  /** Résultat confirmé par l'API : la page le garde avec la publication. */
  onChange?: (state: LikeState) => void;
}) {
  const t = useTranslations('community');
  // Ce que le doigt vient de faire, tant que la publication reçue ne le dit pas encore.
  const [pending, setPending] = useState<LikeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(0);
  const { likedByMe: liked, likeCount: count } = pending ?? post;

  const toggle = async () => {
    if (busy) return;
    const before = pending;
    const next = !liked;
    setBusy(true);
    setPending({ likedByMe: next, likeCount: Math.max(0, count + (next ? 1 : -1)) });
    if (next) setPulse((n) => n + 1);
    try {
      const res = next ? await communityApi.like(token, post.id) : await communityApi.unlike(token, post.id);
      const confirmed = { likedByMe: next, likeCount: res.likeCount };
      onChange?.(confirmed);
      setPending(onChange ? null : confirmed);
    } catch (err) {
      setPending(before);
      onError?.(communityErrorKey(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      aria-label={t('card.likeLabel', { count })}
      className={cx(
        'relative z-10 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-ui transition-colors hover:bg-sunken',
        liked ? 'text-danger' : 'text-ink-2 hover:text-ink',
      )}
    >
      <Heart
        key={pulse}
        size={18}
        strokeWidth={1.75}
        aria-hidden="true"
        fill={liked ? 'currentColor' : 'none'}
        className={pulse > 0 && liked ? 'motion-safe:animate-[cv-pop_180ms_var(--ease)]' : undefined}
      />
      <span className="font-mono" aria-hidden="true">
        {count}
      </span>
    </button>
  );
}

/** Enregistrer pour plus tard : bascule immédiate, privée (ni compteur, ni annonce à l'auteur). */
function SaveButton({ post, token, onError, onChange }: { post: CommunityPost; token: string; onError?: (key: CommunityErrorKey) => void; onChange: (saved: boolean) => void }) {
  const t = useTranslations('community');
  const [pending, setPending] = useState<boolean | null>(null);
  const saved = pending ?? post.savedByMe === true;
  const toggle = async () => {
    if (pending !== null) return;
    const next = !saved;
    setPending(next);
    try {
      await (next ? communityApi.save(token, post.id) : communityApi.unsave(token, post.id));
      onChange(next);
    } catch (err) {
      onError?.(communityErrorKey(err));
    } finally {
      setPending(null);
    }
  };
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-pressed={saved}
      aria-label={t('card.save')}
      title={t('card.save')}
      className={cx(
        'relative z-10 inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 transition-colors hover:bg-sunken',
        saved ? 'text-accent-text' : 'text-ink-2 hover:text-ink',
      )}
    >
      <Bookmark size={16} strokeWidth={1.75} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}

/** Espèce de la publication, qui mène au thème : tout ce qui se dit sur elle. */
function SpeciesLine({ post }: { post: CommunityPost }) {
  const t = useTranslations('community');
  const locale = useLocale();
  const shown = post.animal ?? post.topic;
  if (!shown) return null;
  const species = animalSpeciesName(shown, locale);
  const name = (
    <>
      {species.isLatin ? null : <><SpeciesName display={species} />{' '}</>}
      <i lang="la" className="latin">
        {shown.scientificName}
      </i>
    </>
  );
  return (
    <p className="m-0 flex items-center gap-2 text-ui text-ink-2">
      <PawPrint size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-ink-3" />
      <span>
        {post.animal ? (
          <>
            <span className="font-medium text-ink">{post.animal.name}</span>
            {' · '}
          </>
        ) : null}
        {post.topic ? (
          <Link href={communityTopicPath(post.topic.speciesId)} className="cv-hit relative z-10 text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-accent-text">
            <span className="sr-only">{t('card.topic')} </span>
            {name}
          </Link>
        ) : (
          name
        )}
      </span>
    </p>
  );
}

/** Action de pied de carte : icône au téléphone, icône et mot dès qu'il y a la place. */
function FooterAction({ icon: Icon, label, short, onClick }: { icon: LucideIcon; label: string; short: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="relative z-10 inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-control px-2 text-ui text-ink-2 transition-colors hover:bg-sunken hover:text-ink"
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{short}</span>
    </button>
  );
}

/** Une question longue se lit comme un texte, pas comme un titre. */
const DISPLAY_QUESTION_MAX = 240;

export interface PostCardProps {
  post: CommunityPost;
  token: string;
  /** Détail : texte complet, pas de lien vers soi-même, photos plus grandes. */
  variant?: 'feed' | 'detail';
  /** 1 sur la page de détail (la publication est le sujet de la page). */
  headingLevel?: 1 | 2 | 3;
  onReport?: (post: CommunityPost) => void;
  /** Partage de l'adresse de la publication. */
  onShare?: () => void;
  /** Enregistrement confirmé par l'API ; absent : pas de bouton. */
  onSave?: (saved: boolean) => void;
  /** Détail : ce que l'auteur, ou un autre membre, peut faire de la publication. */
  onEdit?: () => void;
  onDelete?: () => void;
  onBlock?: () => void;
  onLike?: (state: LikeState) => void;
  onError?: (key: CommunityErrorKey) => void;
  /** Lecture seule (invité) : pas de « j'aime » cliquable. */
  readOnly?: boolean;
}

/**
 * Publication : auteur (avatar, pseudo, date), photos, texte brut, animal montré (nom et espèce,
 * rien d'autre), « j'aime », réponses, enregistrement, partage, signalement. Surface + filet + rayon 10, comme `MediaCard` ;
 * en fil, toute la carte ouvre le détail (lien étendu), les actions restent cliquables au-dessus.
 */
export default function PostCard({
  post,
  token,
  variant = 'feed',
  headingLevel = 2,
  onReport,
  onShare,
  onSave,
  onEdit,
  onDelete,
  onBlock,
  onLike,
  onError,
  readOnly = false,
}: PostCardProps) {
  const t = useTranslations('community');
  const feed = variant === 'feed';
  const Heading = `h${headingLevel}` as const;
  const handle = post.author.handle;
  const hidden = post.status !== 'VISIBLE';
  const isQuestion = post.type === 'QUESTION';
  // Sur la page de la question, la réponse utile est déjà marquée plus bas.
  const answered = feed && isQuestion && post.helpfulCommentId !== null;
  const asTitle = isQuestion && (post.body?.length ?? 0) <= DISPLAY_QUESTION_MAX;

  return (
    <article
      className={cx(
        'relative flex min-w-0 flex-col overflow-hidden rounded-card border bg-surface text-ink',
        hidden ? 'border-dashed border-line-strong' : 'border-line',
        feed && 'transition-colors duration-150 hover:border-line-field focus-within:border-line-field',
      )}
      aria-labelledby={`post-${post.id}-title`}
    >
      <header className="flex items-center gap-3 px-4 pt-4 pb-3">
        <CommunityAvatar url={post.author.avatarUrl} size={36} />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <Heading id={`post-${post.id}-title`} className="-my-3 truncate py-3 font-sans text-ui font-semibold text-ink">
            {handle ? (
              <Link href={communityProfilePath(handle)} className="cv-hit z-10 text-ink no-underline hover:text-accent-text hover:underline">
                @{handle}
              </Link>
            ) : (
              t('card.formerMember')
            )}
            <span className="sr-only">
              {' · '}
              {isQuestion ? t('type.QUESTION') : t('type.PHOTO')}
            </span>
          </Heading>
          {feed ? (
            <Link href={communityPostPath(post.id)} className="text-ink-2 no-underline after:absolute after:inset-0 after:content-[''] hover:text-ink">
              <PostTime iso={post.createdAt} />
              <EditedMark at={post.editedAt} />
              <span className="sr-only"> · {t('card.open')}</span>
            </Link>
          ) : (
            <span>
              <PostTime iso={post.createdAt} />
              <EditedMark at={post.editedAt} />
            </span>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          {isQuestion ? <Badge tone="info">{t('type.QUESTION')}</Badge> : null}
          {post.speciesCategory ? <Badge>{t(`categories.${post.speciesCategory}`)}</Badge> : null}
          {hidden ? (
            <Badge tone="warn" dot>
              {t('card.hidden')}
            </Badge>
          ) : null}
        </div>
      </header>

      {post.media.length > 0 ? <PhotoGrid post={post} token={token} zoomable={!feed} /> : null}

      <div className="grid gap-3 px-4 pt-3 pb-4">
        {post.body ? (
          <RichText
            text={post.body}
            mentions={post.mentions}
            clamp={feed}
            className={cx(asTitle ? 'font-display text-h4 leading-snug text-ink' : 'text-body text-ink')}
          />
        ) : null}
        <SpeciesLine post={post} />
      </div>

      <footer className="relative mt-auto flex flex-wrap items-center gap-1 border-t border-line px-2 py-1">
        {readOnly ? (
          <span className="inline-flex min-h-11 items-center gap-1.5 px-2 text-ui text-ink-2">
            <Heart size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="font-mono">{post.likeCount}</span>
            <span className="sr-only">{t('card.likeLabel', { count: post.likeCount })}</span>
          </span>
        ) : (
          <LikeButton key={post.id} post={post} token={token} onError={onError} onChange={onLike} />
        )}
        {feed ? (
          <Link
            href={communityPostPath(post.id)}
            className="relative z-10 inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-ui text-ink-2 no-underline transition-colors hover:bg-sunken hover:text-ink"
            aria-label={t('card.repliesLabel', { count: post.commentCount })}
          >
            <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="font-mono" aria-hidden="true">
              {post.commentCount}
            </span>
          </Link>
        ) : (
          <span className="inline-flex min-h-11 items-center gap-1.5 px-2 text-ui text-ink-2">
            <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="font-mono" aria-hidden="true">
              {post.commentCount}
            </span>
            <span className="sr-only">{t('card.repliesLabel', { count: post.commentCount })}</span>
          </span>
        )}
        {answered ? (
          <Badge tone="ok" dot className="ml-1">
            {t('card.answered')}
          </Badge>
        ) : null}
        <span className="flex-1" />
        {onSave && !readOnly && !hidden ? <SaveButton post={post} token={token} onError={onError} onChange={onSave} /> : null}
        {onShare && !hidden ? <FooterAction icon={Share2} label={t('card.share')} short={t('card.shareShort')} onClick={onShare} /> : null}
        {onEdit ? <FooterAction icon={Pencil} label={t(isQuestion ? 'post.editQuestionTitle' : 'post.editTitle')} short={t('post.edit')} onClick={onEdit} /> : null}
        {onDelete ? <FooterAction icon={Trash2} label={t('post.delete')} short={t('comments.delete')} onClick={onDelete} /> : null}
        {onBlock && handle ? <FooterAction icon={UserX} label={t('blocks.blockHandle', { handle })} short={t('blocks.block')} onClick={onBlock} /> : null}
        {!post.isMine && onReport ? (
          <FooterAction icon={Flag} label={t('card.report')} short={t('card.reportShort')} onClick={() => onReport(post)} />
        ) : null}
      </footer>
    </article>
  );
}

/** Gabarit de chargement d'une carte du fil (forme du contenu attendu). */
export function PostCardSkeleton({ withPhoto = true }: { withPhoto?: boolean }) {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-card border border-line bg-surface">
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <span className="block size-9 rounded-full bg-sunken motion-safe:animate-pulse" />
        <span className="grid flex-1 gap-1.5">
          <span className="block h-3 w-28 rounded-[3px] bg-sunken motion-safe:animate-pulse" />
          <span className="block h-2.5 w-16 rounded-[3px] bg-sunken motion-safe:animate-pulse" />
        </span>
      </div>
      {withPhoto ? <span className="block aspect-[3/2] w-full bg-sunken motion-safe:animate-pulse" /> : null}
      <div className="grid gap-2 px-4 py-4">
        <span className="block h-3 w-full rounded-[3px] bg-sunken motion-safe:animate-pulse" />
        <span className="block h-3 w-3/5 rounded-[3px] bg-sunken motion-safe:animate-pulse" />
      </div>
      <div className="h-12 border-t border-line" />
    </div>
  );
}
