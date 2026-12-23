'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { noChecks, readChecks, subscribeChecks, writeChecks } from '@/lib/guide-checks';

export interface GuideChecklistLine {
  code: string;
  label: string;
  /** Quantité ou mention, à droite. */
  note?: string | null;
  /** Lien d'achat, hors du libellé : le suivre ne coche pas la ligne. */
  buy?: ReactNode;
}

/** Liste de matériel d'un guide ; les coches restent sur l'appareil, d'une visite à l'autre. */
export function GuideChecklist({ storageKey, lines, wide = false }: { storageKey: string; lines: GuideChecklistLine[]; wide?: boolean }) {
  const t = useTranslations('guides');
  const stored = useSyncExternalStore(subscribeChecks, () => readChecks(storageKey), noChecks);
  const checked = new Set(stored);
  const toggle = (code: string) => writeChecks(storageKey, checked.has(code) ? stored.filter((entry) => entry !== code) : [...stored, code]);
  return (
    <div className="grid gap-2">
      <p className="m-0 text-ui text-ink-2">
        <span role="status">{t('checklistProgress', { done: lines.filter((line) => checked.has(line.code)).length, total: lines.length })}</span>
        {' · '}
        {t('checklistHint')}
      </p>
      <ul className={`guide-checklist${wide ? ' guide-checklist--wide' : ''}`}>
        {lines.map((line) => (
          <li key={line.code}>
            <label>
              <input type="checkbox" checked={checked.has(line.code)} onChange={() => toggle(line.code)} />
              <span>{line.label}</span>
              {line.note ? <span className="font-mono text-meta text-ink-2">{line.note}</span> : null}
            </label>
            {line.buy}
          </li>
        ))}
      </ul>
    </div>
  );
}
