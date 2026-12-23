'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** Barre d'action : sous le pouce au-dessus des onglets, dans la page sur un grand écran. */
export function ActionBar({ note, children }: { note?: ReactNode; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  // Sa hauteur dépend de la langue et de l'indice : ce qui reçoit le focus doit rester au-dessus.
  useEffect(() => {
    const element = bar.current;
    const bench = element?.closest<HTMLElement>('.habitat-game-bench');
    if (!element || !bench || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => bench.style.setProperty('--bar-h', `${element.offsetHeight}px`));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div aria-hidden="true" className="h-[var(--bar-h,6rem)] lg:hidden" />
      <div ref={bar} className="noprint fixed inset-x-0 bottom-[calc(var(--tabbar-h,60px)+env(safe-area-inset-bottom,0px))] z-20 grid gap-2 border-t border-line-strong bg-paper px-[max(var(--gutter,16px),env(safe-area-inset-left,0px))] py-2 lg:static lg:border-0 lg:p-0">
        {note}
        <div className="flex gap-2 lg:flex-wrap">{children}</div>
      </div>
    </>
  );
}
