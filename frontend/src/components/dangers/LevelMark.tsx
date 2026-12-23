import type { ShownLevel } from '@/lib/dangers/data';

/** Pictogramme du niveau. La forme change avec le niveau : losange, triangle, cercle pointillé, demi-cercle, coche. */
export function LevelMark({ level, size = 20 }: { level: ShownLevel; size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} fill="none" aria-hidden="true" className="danger-mark" data-level={level}>
      {level === 'dangerous' ? (
        <>
          <path d="M10 .8 19.2 10 10 19.2.8 10Z" fill="currentColor" />
          <path d="M10 5.6v5M10 13.6v.1" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : null}
      {level === 'caution' ? (
        <>
          <path d="M10 2.2 18.4 17H1.6Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M10 7.8v4M10 14.2v.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : null}
      {level === 'unknown' ? (
        <>
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2.6" />
          <path d="M7.9 7.9a2.1 2.1 0 1 1 3.2 1.8c-.7.45-1.1.9-1.1 1.7M10 14.1v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      ) : null}
      {level === 'safe_small' ? (
        <>
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
          <path d="M2 10a8 8 0 0 0 16 0Z" fill="currentColor" />
        </>
      ) : null}
      {level === 'safe' ? (
        <>
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
          <path d="m6.4 10.3 2.5 2.5 4.8-5.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : null}
    </svg>
  );
}
