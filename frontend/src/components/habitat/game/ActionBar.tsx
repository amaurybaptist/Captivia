import type { ReactNode } from 'react';

/** Barre d'action : sous le pouce au-dessus des onglets, dans la page sur un grand écran. */
export function ActionBar({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div aria-hidden="true" className={note ? 'h-24 lg:hidden' : 'h-16 lg:hidden'} />
      <div className="noprint fixed inset-x-0 bottom-[calc(var(--tabbar-h,60px)+env(safe-area-inset-bottom,0px))] z-20 grid gap-2 border-t border-line-strong bg-paper px-[max(var(--gutter,16px),env(safe-area-inset-left,0px))] py-2 lg:static lg:border-0 lg:p-0">
        {note}
        <div className="flex gap-2 lg:flex-wrap">{children}</div>
      </div>
    </>
  );
}
