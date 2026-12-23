'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Field, Modal } from '@/components/ui';
import { COMMUNITY_LIMITS, communityApi, communityErrorKey, type CommunityErrorKey, type CommunityPost } from '@/lib/community';
import { CharCount } from './primitives';

/**
 * Correction d'une publication : son texte et la description de ses photos. Les photos elles-mêmes
 * ne changent pas, et un contenu signalé ou masqué est verrouillé par l'API.
 */
function EditForm({ post, token, onSaved, onClose, onBusy }: { post: CommunityPost; token: string; onSaved: (post: CommunityPost) => void; onClose: () => void; onBusy: (busy: boolean) => void }) {
  const t = useTranslations('community');
  const tc = useTranslations('common');
  const id = useId();
  const [body, setBody] = useState(post.body);
  const [alts, setAlts] = useState(() => post.media.map((m) => m.alt ?? ''));
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const isQuestion = post.type === 'QUESTION';
  const tooLong = body.length > COMMUNITY_LIMITS.postBody;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = body.trim();
    if (isQuestion && !text) {
      setError('bodyRequired');
      return;
    }
    if (tooLong) return;
    const mediaAlts = alts.map((alt) => alt.trim());
    const altsChanged = mediaAlts.some((alt, i) => alt !== (post.media[i].alt ?? ''));
    if (text === post.body && !altsChanged) {
      onClose();
      return;
    }
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      onSaved(await communityApi.editPost(token, post.id, { ...(text !== post.body ? { body: text } : {}), ...(altsChanged ? { mediaAlts } : {}) }));
    } catch (err) {
      setError(communityErrorKey(err));
      setBusy(false);
      onBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <Field
        label={isQuestion ? t('compose.questionLabel') : t('compose.captionLabel')}
        required={isQuestion}
        error={error === 'bodyRequired' ? t('compose.bodyRequired') : tooLong ? t('compose.bodyTooLong') : undefined}
        hint={<CharCount value={body} max={COMMUNITY_LIMITS.postBody} />}
      >
        <textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      {alts.length > 0 ? (
        <div className="grid gap-4">
          {alts.map((alt, index) => (
            <Field key={post.media[index].id} label={alts.length > 1 ? t('compose.altLabelN', { n: index + 1 }) : t('compose.altLabel')}>
              <input
                type="text"
                value={alt}
                maxLength={COMMUNITY_LIMITS.mediaAlt}
                autoComplete="off"
                aria-describedby={`${id}-alt`}
                onChange={(e) => setAlts((prev) => prev.map((value, i) => (i === index ? e.target.value : value)))}
              />
            </Field>
          ))}
          <p id={`${id}-alt`} className="m-0 -mt-2 text-meta text-ink-2">
            {t('compose.altHint')}
          </p>
        </div>
      ) : null}
      {error && error !== 'bodyRequired' ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {t(`errors.${error}.title`)} {t(`errors.${error}.body`)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy} disabled={tooLong}>
          {tc('save')}
        </Button>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          {tc('cancel')}
        </Button>
      </div>
    </form>
  );
}

export default function EditPostModal({ post, open, token, onSaved, onClose }: { post: CommunityPost; open: boolean; token: string; onSaved: (post: CommunityPost) => void; onClose: () => void }) {
  const t = useTranslations('community');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={post.type === 'QUESTION' ? t('post.editQuestionTitle') : t('post.editTitle')}
      description={t('post.editBody')}
      dismissible={!busy}
    >
      <EditForm
        post={post}
        token={token}
        onBusy={setBusy}
        onClose={onClose}
        onSaved={(saved) => {
          setBusy(false);
          onSaved(saved);
        }}
      />
    </Modal>
  );
}
