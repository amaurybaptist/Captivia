import type { ReactNode } from 'react';

export function EquipmentList({ children }: { children: ReactNode }) {
  return <ul className="m-0 grid list-none gap-x-8 gap-y-2 p-0 sm:grid-cols-2">{children}</ul>;
}

/** Un article : son nom, sa quantité ou sa taille, puis où l'acheter. */
export function EquipmentLine({ label, lang, amount, children }: { label: string; lang?: string; amount?: string | null; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 border-b border-dotted border-line pb-2 text-body text-ink">
      <span lang={lang}>{label}</span>
      <span className="ml-auto flex flex-wrap items-center gap-x-3">
        {amount ? <span className="font-mono text-meta text-ink-2">{amount}</span> : null}
        {children}
      </span>
    </li>
  );
}
