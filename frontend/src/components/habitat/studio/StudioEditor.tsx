'use client';

import { useTranslations } from 'next-intl';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, Redo2, RotateCw, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui';
import { availableDecor } from '@/lib/habitat/studio/layout';
import type { Dimensions, HabitatSpecies, SceneItem, Vec3 } from '@/lib/habitat/studio/types';

export interface StudioEditorProps {
  species: HabitatSpecies;
  dimensions: Dimensions;
  items: SceneItem[];
  selected: SceneItem | null;
  overlapping: [SceneItem, SceneItem][];
  canUndo: boolean;
  canRedo: boolean;
  modified: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onClear: () => void;
  onSelect: (id: string | null) => void;
  onChange: (item: SceneItem) => void;
  onRemove: (id: string) => void;
  onAdd: (index: number) => void;
}

/** Toutes les actions sont aussi accessibles sans WebGL, au clavier et au toucher. */
export function StudioEditor({ species, dimensions, items, selected, overlapping, canUndo, canRedo, modified, onUndo, onRedo, onReset, onClear, onSelect, onChange, onRemove, onAdd }: StudioEditorProps) {
  const t = useTranslations('habitatStudio');
  const step = Math.max(0.01, Math.min(0.25, Math.max(dimensions.width, dimensions.depth) / 2500));
  const shift = (dx: number, dy: number, dz: number) => selected && onChange({ ...selected, position: [selected.position[0] + dx, selected.position[1] + dy, selected.position[2] + dz] });
  const scale = (factor: number) => selected && onChange({ ...selected, size: selected.size.map((n) => Math.min(5, Math.max(0.01, n * factor))) as Vec3 });
  const tool = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <Button size="sm" variant="secondary" aria-label={label} title={label} onClick={onClick} className="min-h-11 min-w-11 px-2.5">
      {icon}
      <span>{label}</span>
    </Button>
  );
  const label = (item: SceneItem) => t.has(`editor.models.${item.kind}`) && !item.locked ? t(`editor.models.${item.kind}`) : t(`items.${item.code}.name`);
  const decor = availableDecor(species);
  return (
    <section id="habitat-editor" aria-label={t('editor.start')} className="grid gap-4 rounded-card border border-line bg-surface p-4">
      <div className="grid gap-2">
        <h2 className="m-0 font-display text-h4">{t('editor.start')}</h2>
        <p className="m-0 text-ui text-ink-2">{t('editor.hint')}</p>
        <p className="m-0 text-meta text-ink-2">{t('editor.visualOnly')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={!canUndo} onClick={onUndo} iconStart={<Undo2 size={16} />}>{t('editor.undo')}</Button>
          <Button size="sm" variant="secondary" disabled={!canRedo} onClick={onRedo} iconStart={<Redo2 size={16} />}>{t('editor.redo')}</Button>
          <Button size="sm" variant="quiet" disabled={!modified} onClick={onReset}>{t('editor.reset')}</Button>
          <Button size="sm" variant="secondary" disabled={!items.some((item) => !item.locked)} onClick={onClear}>{t('editor.blank')}</Button>
        </div>
      </div>
      <label className="grid gap-1 border-t border-line pt-4 text-ui font-medium text-ink">
        {t('editor.choose')}
        <select className="min-h-11 w-full rounded-control border border-line bg-surface px-2 text-ink" value={selected?.id ?? ''} onChange={(event) => onSelect(event.target.value || null)}>
          <option value="">{t('editor.none')}</option>
          {items.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {label(item)}{item.locked ? ' 🔒' : ''}</option>)}
        </select>
      </label>
      {selected && !selected.locked ? (
        <div role="group" aria-label={t('editor.selected', { name: label(selected) })} className="flex flex-wrap items-center gap-2">
          {tool(t('editor.left'), <ArrowLeft size={16} aria-hidden="true" />, () => shift(-step, 0, 0))}
          {tool(t('editor.right'), <ArrowRight size={16} aria-hidden="true" />, () => shift(step, 0, 0))}
          {tool(t('editor.back'), <ArrowUp size={16} aria-hidden="true" />, () => shift(0, 0, -step))}
          {tool(t('editor.front'), <ArrowDown size={16} aria-hidden="true" />, () => shift(0, 0, step))}
          {tool(t('editor.higher'), <ChevronUp size={16} aria-hidden="true" />, () => shift(0, step, 0))}
          {tool(t('editor.lower'), <ChevronDown size={16} aria-hidden="true" />, () => shift(0, -step, 0))}
          {tool(t('editor.rotate'), <RotateCw size={16} aria-hidden="true" />, () => onChange({ ...selected, rotation: (selected.rotation + Math.PI / 8) % (Math.PI * 2) }))}
          {tool(t('editor.bigger'), <ZoomIn size={16} aria-hidden="true" />, () => scale(1.12))}
          {tool(t('editor.smaller'), <ZoomOut size={16} aria-hidden="true" />, () => scale(0.89))}
          {tool(t('editor.remove'), <Trash2 size={16} aria-hidden="true" />, () => onRemove(selected.id))}
        </div>
      ) : selected ? (
        <p className="m-0 text-ui text-ink-2">{t('editor.locked')}</p>
      ) : null}
      <div className="grid gap-2 border-t border-line pt-4">
        <h3 className="m-0 text-ui font-medium text-ink">{t('editor.add')}</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {decor.map((entry) => <Button key={entry.index} size="sm" variant="secondary" wrap onClick={() => onAdd(entry.index)} className="min-h-11">
            {entry.code === 'bird_bath' || entry.code === 'chew_toys' || entry.code === 'hides' ? t(`items.${entry.code}.name`) : t(`editor.models.${entry.kind}`)}
          </Button>)}
        </div>
      </div>
      {overlapping.length > 0 ? (
        <p role="status" className="m-0 rounded-control bg-warn-soft px-3 py-2 text-ui text-ink">
          {t('editor.overlap', { first: t(`items.${overlapping[0][0].code}.name`), second: t(`items.${overlapping[0][1].code}.name`) })}
        </p>
      ) : null}
    </section>
  );
}
