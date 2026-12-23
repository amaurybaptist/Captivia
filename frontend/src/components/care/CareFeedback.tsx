'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { cx } from '@/components/ui';
import type { CareFeedback as Feedback } from './useCareActions';

/** Assez pour lire et se raviser ; suspendu tant que la souris ou le focus est dessus. */
const DURATION_MS = 8000;

interface Props {
  feedback: Feedback | null;
  onDismiss: () => void;
}

/**
 * Retour d'une action sur un soin, avec « Annuler ». La zone est toujours dans la page : les
 * lecteurs d'écran annoncent le message sans que le focus bouge. Ce que le message propose reste
 * faisable sans lui (décocher la case, « Remettre à faire »).
 */
export function CareFeedback({ feedback, onDismiss }: Props) {
  const t = useTranslations();
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!feedback || held) return;
    const timer = setTimeout(onDismiss, DURATION_MS);
    return () => clearTimeout(timer);
  }, [feedback, held, onDismiss]);

  // Le message disparaît sous le bouton touché : le focus retourne d'où il venait.
  const cameFrom = useRef<HTMLElement | null>(null);
  const leave = (run?: () => void) => {
    setHeld(false);
    cameFrom.current?.focus({ preventScroll: true });
    run?.();
  };

  return (
    <div
      role="region"
      aria-label={t('care.feedback.region')}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-40 flex justify-center px-4 md:bottom-6"
    >
      <div aria-live="polite" role="status" className="max-w-full">
        {feedback ? (
          <div
            key={feedback.id}
            onMouseEnter={() => setHeld(true)}
            onMouseLeave={() => setHeld(false)}
            onFocus={(event) => {
              setHeld(true);
              if (!event.currentTarget.contains(event.relatedTarget)) cameFrom.current = event.relatedTarget as HTMLElement | null;
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false);
            }}
            className={cx(
              'pointer-events-auto flex max-w-lg items-center gap-1 rounded-control py-1 pr-1 pl-4 text-ui font-medium shadow-overlay motion-safe:animate-[cv-rise_180ms_cubic-bezier(0.2,0.6,0.2,1)]',
              feedback.error ? 'bg-danger text-on-danger' : 'bg-ink text-paper',
            )}
          >
            <span className="min-w-0 flex-1 py-2 wrap-anywhere">{feedback.text}</span>
            {feedback.undo ? (
              <button
                type="button"
                onClick={() => leave(feedback.undo)}
                className="min-h-11 shrink-0 rounded-control px-3 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-current"
              >
                {t('care.feedback.undo')}
              </button>
            ) : null}
            <button
              type="button"
              aria-label={t('common.close')}
              onClick={() => leave(onDismiss)}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-control focus-visible:outline-2 focus-visible:outline-current"
            >
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
