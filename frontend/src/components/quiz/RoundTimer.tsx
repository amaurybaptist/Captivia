'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cx } from '@/components/ui';

interface RoundTimerProps {
  /** Temps restant au départ de ce décompte. */
  from: number;
  running: boolean;
  onTick: (remainingMs: number) => void;
  onEnd: () => void;
  onPause: (remainingMs: number) => void;
}

/** Décompte d'une partie chronométrée. Il s'arrête de lui-même quand l'onglet ou l'app passe à l'arrière-plan. */
export default function RoundTimer({ from, running, onTick, onEnd, onPause }: RoundTimerProps) {
  const t = useTranslations('quiz');
  const [left, setLeft] = useState(from);
  const tick = useEffectEvent((remaining: number) => {
    setLeft(remaining);
    onTick(remaining);
    if (remaining === 0) onEnd();
  });
  const pause = useEffectEvent(onPause);

  useEffect(() => {
    if (!running) return;
    const end = Date.now() + from;
    const remaining = () => Math.max(0, end - Date.now());
    const interval = setInterval(() => tick(remaining()), 250);
    const onHidden = () => {
      if (document.hidden) pause(remaining());
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [from, running]);

  const seconds = Math.ceil(left / 1000);
  return (
    <p role="timer" className={cx('m-0 font-mono', seconds <= 10 ? 'font-semibold text-danger' : 'text-ink')}>
      <span className="sr-only">{t('timeLeft')} </span>
      {t('seconds', { seconds })}
    </p>
  );
}
