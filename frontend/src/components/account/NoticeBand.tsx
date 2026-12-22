import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

const TONES = {
  warn: { band: 'bg-warn-soft', dot: 'bg-warn' },
  info: { band: 'bg-info-soft', dot: 'bg-info' },
  ok: { band: 'bg-ok-soft', dot: 'bg-ok' },
} as const;

export const noticeActionClasses = (quiet = false) =>
  cx(
    'min-h-11 rounded-control px-2 transition-colors hover:bg-sunken disabled:opacity-60',
    quiet ? 'text-ink-2 hover:text-ink' : 'font-medium text-ink underline decoration-1 underline-offset-[0.18em]',
  );

/**
 * Bandeau d'une ligne en haut de page. Sur téléphone, le texte garde toute la largeur et les actions
 * passent dessous. `noprint` : jamais sur le carnet imprimé.
 */
export function NoticeBand({ tone, children, actions }: { tone: keyof typeof TONES; children: ReactNode; actions: ReactNode }) {
  return (
    <div role="status" className={cx('noprint w-full border-b border-line text-ink', TONES[tone].band)}>
      <div className="cv-container flex flex-wrap items-center gap-x-4 pt-1 text-ui sm:py-1">
        <p className="m-0 min-w-0 flex-1 basis-full pt-1 leading-snug sm:basis-0 sm:py-2">
          <span aria-hidden="true" className={cx('mr-2 inline-block size-2 rounded-full align-middle', TONES[tone].dot)} />
          {children}
        </p>
        <div className="-ml-2 flex flex-wrap items-center gap-x-1 sm:ml-0">{actions}</div>
      </div>
    </div>
  );
}

export default NoticeBand;
