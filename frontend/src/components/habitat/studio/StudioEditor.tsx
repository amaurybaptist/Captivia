'use client';

import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Redo2, RotateCw, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui';
import { DECOR_CATALOG } from '@/lib/habitat/studio/layout';
import type { HabitatLayout, SceneItem, Vec3 } from '@/lib/habitat/studio/types';

export interface StudioEditorProps {
  layout: HabitatLayout;
  selected: SceneItem | null;
  overlapping: [SceneItem, SceneItem][];
  canUndo: boolean;
  canRedo: boolean;
  modified: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onChange: (item: SceneItem) => void;
  onRemove: (id: string) => void;
  onAdd: (index: number) => void;
}

const STEP = 0.02;

/** Déplacer, tourner, agrandir et ajouter du décor. Tout est faisable au clavier, sans glisser. */
export function StudioEditor({ layout, selected, overlapping, canUndo, canRedo, modified, onUndo, onRedo, onReset, onChange, onRemove, onAdd }: StudioEditorProps) {
  const t = useTranslations('habitatStudio');
  const shift = (dx: number, dz: number) => selected && onChange({ ...selected, position: [selected.position[0] + dx, selected.position[1], selected.position[2] + dz] });
  const scale = (factor: number) => selected && onChange({ ...selected, size: selected.size.map((n) => Math.min(3, Math.max(0.01, n * factor))) as Vec3 });
  const tool = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <Button size="sm" variant="secondary" aria-label={label} title={label} onClick={onClick} className="px-2.5">
      {icon}
    </Button>
  );
  return (
    <div className="grid gap-4 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-ui text-ink-2">{t('editor.hint')}</p>
        <span className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!canUndo} onClick={onUndo} iconStart={<Undo2 size={16} />}>
            {t('editor.undo')}
          </Button>
          <Button size="sm" variant="secondary" disabled={!canRedo} onClick={onRedo} iconStart={<Redo2 size={16} />}>
            {t('editor.redo')}
          </Button>
          <Button size="sm" variant="quiet" disabled={!modified} onClick={onReset}>
            {t('editor.reset')}
          </Button>
        </span>
      </div>
      {selected && !selected.locked ? (
        <div role="group" aria-label={t('editor.selected', { name: t(`items.${selected.code}.name`) })} className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="mr-2 text-ui font-medium text-ink">{t(`items.${selected.code}.name`)}</span>
          {tool(t('editor.left'), <ArrowLeft size={16} aria-hidden="true" />, () => shift(-STEP, 0))}
          {tool(t('editor.right'), <ArrowRight size={16} aria-hidden="true" />, () => shift(STEP, 0))}
          {tool(t('editor.back'), <ArrowUp size={16} aria-hidden="true" />, () => shift(0, -STEP))}
          {tool(t('editor.front'), <ArrowDown size={16} aria-hidden="true" />, () => shift(0, STEP))}
          {tool(t('editor.rotate'), <RotateCw size={16} aria-hidden="true" />, () => onChange({ ...selected, rotation: (selected.rotation + Math.PI / 8) % (Math.PI * 2) }))}
          {tool(t('editor.bigger'), <ZoomIn size={16} aria-hidden="true" />, () => scale(1.12))}
          {tool(t('editor.smaller'), <ZoomOut size={16} aria-hidden="true" />, () => scale(0.89))}
          {tool(t('editor.remove'), <Trash2 size={16} aria-hidden="true" />, () => onRemove(selected.id))}
        </div>
      ) : selected ? (
        <p className="m-0 border-t border-line pt-4 text-ui text-ink-2">{t('editor.locked')}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <span className="mr-2 text-ui font-medium text-ink">{t('editor.add')}</span>
        {DECOR_CATALOG.map((entry, index) =>
          entry.layouts.includes(layout) ? (
            <Button key={`${entry.code}-${entry.kind}`} size="sm" variant="secondary" onClick={() => onAdd(index)}>
              {t(`items.${entry.code}.name`)}
            </Button>
          ) : null,
        )}
      </div>
      {overlapping.length > 0 ? (
        <p role="status" className="m-0 rounded-control bg-warn-soft px-3 py-2 text-ui text-ink">
          {t('editor.overlap', { first: t(`items.${overlapping[0][0].code}.name`), second: t(`items.${overlapping[0][1].code}.name`) })}
        </p>
      ) : null}
    </div>
  );
}
