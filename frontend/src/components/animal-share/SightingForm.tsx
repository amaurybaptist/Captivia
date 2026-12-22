'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { errorKey } from '@/lib/api-errors';
import { Alert, Button, Field } from '@/components/ui';

export interface SightingFormProps {
  slug: string;
  /** Aucun autre moyen de prévenir le propriétaire : le formulaire est ouvert d'emblée. */
  defaultOpen?: boolean;
}

/**
 * « J'ai vu cet animal » : un message court, transmis par e-mail au propriétaire sans dévoiler son
 * adresse ni garder le texte. Sans compte ; l'API limite le nombre de messages.
 */
export function SightingForm({ slug, defaultOpen = false }: SightingFormProps) {
  const t = useTranslations('animalPublic');
  const tAll = useTranslations();
  const [open, setOpen] = useState(defaultOpen);
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [tooShort, setTooShort] = useState(false);
  const [error, setError] = useState('');
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);
  const openedByUser = useRef(false);
  const titleId = useId();

  useEffect(() => {
    if (open && openedByUser.current) messageRef.current?.focus();
  }, [open]);

  // Le bouton d'envoi disparaît avec le formulaire : le focus suit la confirmation.
  useEffect(() => {
    if (state === 'sent') sentRef.current?.focus();
  }, [state]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (state === 'sending') return;
    setError('');
    if (message.trim().length < 3) {
      setTooShort(true);
      messageRef.current?.focus();
      return;
    }
    setState('sending');
    try {
      await api.sendSighting(slug, {
        message: message.trim(),
        ...(contact.trim() ? { contact: contact.trim() } : {}),
        ...(website ? { website } : {}),
      });
      setState('sent');
      setMessage('');
    } catch (err) {
      setState('idle');
      setError(
        tAll(
          errorKey(err, {
            codes: { SIGHTING_NOT_SENT: 'animalPublic.sightingFailed' },
            statuses: { 404: 'animalPublic.sightingClosed', 429: 'animalPublic.sightingTooMany' },
            fallback: 'animalPublic.sightingFailed',
          }),
        ),
      );
    }
  };

  if (!open) {
    return (
      <Button
        variant="secondary"
        fullWidth
        onClick={() => {
          openedByUser.current = true;
          setOpen(true);
        }}
      >
        {t('sightingTitle')}
      </Button>
    );
  }

  return (
    <section aria-labelledby={titleId} className="grid gap-4 border-t border-line pt-4">
      <div className="grid gap-1">
        <h2 id={titleId} className="m-0 font-display text-h4 font-semibold text-ink">
          {t('sightingTitle')}
        </h2>
        <p className="m-0 text-ui text-ink-2">{t('sightingIntro')}</p>
      </div>
      {state === 'sent' ? (
        <div ref={sentRef} tabIndex={-1} className="outline-none">
          <Alert
            severity="info"
            title={t('sightingSent')}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  openedByUser.current = true;
                  setState('idle');
                }}
              >
                {t('sightingAnother')}
              </Button>
            }
          />
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <Field label={t('sightingMessage')} hint={t('sightingMessageHint')} error={tooShort ? t('sightingShort') : undefined} required>
            <textarea
              ref={messageRef}
              rows={3}
              maxLength={500}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setTooShort(false);
              }}
            />
          </Field>
          <Field label={t('sightingContact')} hint={t('sightingContactHint')}>
            <input type="text" autoComplete="off" maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
          </Field>
          {/* Piège à robots : hors de l'écran, hors du clavier et hors des lecteurs d'écran. */}
          <div aria-hidden="true" className="absolute -left-[999rem] size-px overflow-hidden">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="m-0 text-ui font-medium text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant={defaultOpen ? 'primary' : 'secondary'} loading={state === 'sending'} className="justify-self-start">
            {t('sightingSend')}
          </Button>
        </form>
      )}
    </section>
  );
}
