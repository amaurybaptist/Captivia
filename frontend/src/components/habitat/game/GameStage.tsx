'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Minus, Plus } from 'lucide-react';
import { Button, ErrorBoundary, buttonClasses } from '@/components/ui';
import { anchorOf, sceneOf, topicOfItem, type GameScene } from '@/lib/habitat/game/state';
import type { HabitatState, Topic } from '@/lib/habitat/game/types';
import type { Vec3 } from '@/lib/habitat/studio/types';
import { SceneLoading, webglAvailable } from '../studio/SceneLoading';
import { StudioPlan } from '../studio/StudioPlan';
import type { MarkerState, SceneMarker, SceneTag, SceneView } from '../studio/StudioScene';
import { formatDimensions } from '../studio/format';
import { useMotionAllowed } from '../studio/useMotionAllowed';
import { useGameText } from './useGameText';
import '../studio/studio.css';
import './game.css';

const StudioScene = dynamic(() => import('../studio/StudioScene'), { ssr: false, loading: SceneLoading });

export interface StageMark {
  topic: Topic;
  number: number;
  state: MarkerState;
  /** Mot qui dit le résultat, lu avec le nom : « 3. Le sol, trouvée ». */
  status?: string;
}

interface GameStageProps {
  habitat: HabitatState;
  /** Sujets que l'on peut toucher dans l'image, avec leur numéro dans la liste. */
  marks: StageMark[];
  onTouch: (topic: Topic) => void;
  /** Reçoit de quoi garder l'image d'avant à l'écran, le temps que la scène change. */
  onReady: (hold: (() => Promise<void>) | null) => void;
}

/** Relevés posés près de leur appareil ; la liste donne les mêmes valeurs à qui ne voit pas l'image. */
function tagsOf(scene: GameScene, habitat: HabitatState, reading: ReturnType<ReturnType<typeof useGameText>['reading']>): SceneTag[] {
  const w = scene.dimensions.width / 100;
  const h = scene.dimensions.height / 100;
  const z = scene.dimensions.depth / 100;
  const mirror = habitat.variant % 2 === 0 ? 1 : -1;
  const near = (topic: Topic, dy = 0.03): Vec3 => {
    const [x, y, pz] = anchorOf(scene, topic);
    return [x, y + dy, pz];
  };
  const all: [string, string | null, Vec3, SceneTag['tone']][] = [
    ['hot', reading.hot, [-w * 0.31 * mirror, h * 0.74, z * 0.2], 'warm'],
    ['cool', reading.cool, [w * 0.33 * mirror, h * 0.74, z * 0.2], 'cool'],
    ['air', reading.air, near('air'), 'warm'],
    ['water', reading.water, near('water'), 'water'],
    ['humidity', reading.humidity, near('humidity'), 'neutral'],
    ['ph', reading.ph, near('ph'), 'neutral'],
    ['salinity', reading.salinity, near('salinity'), 'neutral'],
    ['flow', reading.flow, near('flow'), 'water'],
    ['wheel', reading.wheel, near('wheel', 0.08), 'neutral'],
  ];
  return all.flatMap(([id, text, position, tone]) => (text ? [{ id, text, position, tone }] : []));
}

/** L'habitat à examiner : la scène de l'atelier, ou son plan coté sans WebGL. */
export function GameStage({ habitat, marks, onTouch, onReady }: GameStageProps) {
  const t = useTranslations('habitatGame');
  const studio = useTranslations('habitatStudio');
  const locale = useLocale();
  const text = useGameText();
  const motionAllowed = useMotionAllowed();
  const [failed, setFailed] = useState(() => !webglAvailable());
  const [plan, setPlan] = useState(false);
  const [view, setView] = useState<{ name: SceneView; key: number }>({ name: 'three-quarter', key: 0 });
  const [zoom, setZoom] = useState({ step: 0, key: 0 });
  const [veil, setVeil] = useState<string | null>(null);
  const capture = useRef<(() => Promise<Blob | null>) | null>(null);
  const keepCapture = useCallback((take: (() => Promise<Blob | null>) | null) => {
    capture.current = take;
  }, []);

  const scene = useMemo(() => sceneOf(habitat), [habitat]);
  const { species, dimensions, items, sizing } = scene;
  const sceneOn = !failed && !plan;
  const reading = useMemo(() => text.reading(habitat), [habitat, text]);
  const markers = useMemo<SceneMarker[]>(
    () => marks.map(({ topic, number, state, status }) => ({ itemId: `topic-${topic}`, number, state, label: [t(`topics.${topic}`), status].filter(Boolean).join(', '), position: anchorOf(scene, topic) })),
    [marks, scene, t],
  );
  const tags = useMemo(() => tagsOf(scene, habitat, reading), [habitat, reading, scene]);
  const topics = useMemo(() => marks.map((mark) => mark.topic), [marks]);

  const touch = (id: string | null) => {
    if (!id) return;
    const item = items.find((entry) => entry.id === id);
    const topic = item ? topicOfItem(item, topics) : topics.find((entry) => `topic-${entry}` === id);
    if (topic) onTouch(topic);
  };

  // La réparation se fait en fondu : l'image d'avant s'efface sur la scène corrigée.
  useEffect(() => {
    if (!sceneOn || !motionAllowed) {
      onReady(null);
      return;
    }
    onReady(async () => {
      const blob = await capture.current?.().catch(() => null);
      if (blob) setVeil(URL.createObjectURL(blob));
    });
    return () => onReady(null);
  }, [motionAllowed, onReady, sceneOn]);
  useEffect(() => {
    if (!veil) return;
    const timer = setTimeout(() => setVeil(null), 900);
    return () => {
      clearTimeout(timer);
      URL.revokeObjectURL(veil);
    };
  }, [veil]);

  const measures = { width: text.centimetres(dimensions.width), depth: text.centimetres(dimensions.depth), height: text.centimetres(dimensions.height) };
  const drawing: ReactNode = (
    <StudioPlan dimensions={dimensions} items={items} markers={markers} measures={measures} onSelect={touch} title={studio('plan.title', { species: text.name(species.id), size: formatDimensions(locale, dimensions) })} />
  );

  return (
    <div className="habitat-studio-stage">
      <figure className="habitat-studio-frame habitat-game-frame m-0" data-layout={species.layout}>
        {sceneOn ? (
          <ErrorBoundary fallback={<div className="habitat-game-plan">{drawing}</div>}>
            <StudioScene
              species={species}
              dimensions={dimensions}
              sizing={sizing}
              items={items}
              markers={markers}
              tags={tags}
              measures={measures}
              activeItemId={null}
              onSelect={touch}
              view={view}
              zoom={zoom}
              animate={motionAllowed}
              animals={habitat.company ?? 1}
              onCapture={keepCapture}
              onFailure={() => setFailed(true)}
              lid={habitat.lid}
              strongFlow={habitat.flow === 'strong'}
            />
          </ErrorBoundary>
        ) : (
          <div className="habitat-game-plan">{drawing}</div>
        )}
        {veil ? <div aria-hidden="true" className="habitat-game-veil" style={{ backgroundImage: `url(${veil})` }} /> : null}
      </figure>
      {failed ? (
        <p className="noprint m-0 text-meta text-ink-2">{t('planHint')}</p>
      ) : (
        <div className="habitat-game-tools noprint" role="group" aria-label={studio('scene.toolbar')}>
          {sceneOn ? (
            <>
              <Button size="sm" variant="secondary" className="px-2.5" aria-label={studio('scene.zoomIn')} title={studio('scene.zoomIn')} onClick={() => setZoom((z) => ({ step: 1, key: z.key + 1 }))}>
                <Plus size={16} aria-hidden="true" />
              </Button>
              <Button size="sm" variant="secondary" className="px-2.5" aria-label={studio('scene.zoomOut')} title={studio('scene.zoomOut')} onClick={() => setZoom((z) => ({ step: -1, key: z.key + 1 }))}>
                <Minus size={16} aria-hidden="true" />
              </Button>
              {(['front', 'top', 'three-quarter'] as const).map((name) => (
                <Button key={name} size="sm" variant="secondary" onClick={() => setView((previous) => ({ name, key: previous.key + 1 }))}>
                  {studio(`scene.views.${name}`)}
                </Button>
              ))}
            </>
          ) : null}
          <button
            type="button"
            className={buttonClasses({ size: 'sm', variant: 'secondary', className: 'aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-text' })}
            aria-pressed={plan}
            onClick={() => setPlan((value) => !value)}
          >
            {studio('scene.plan')}
          </button>
        </div>
      )}
    </div>
  );
}
