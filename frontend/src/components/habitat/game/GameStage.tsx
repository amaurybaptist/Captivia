'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Minus, Plus } from 'lucide-react';
import { Button, ErrorBoundary, buttonClasses } from '@/components/ui';
import { anchorOf, sceneOf, topicOfItem, type GameScene } from '@/lib/habitat/game/state';
import type { HabitatState, Topic } from '@/lib/habitat/game/types';
import { SceneLoading } from '../studio/SceneLoading';
import { StudioPlan } from '../studio/StudioPlan';
import type { MarkerState, SceneMarker, SceneTag, SceneView } from '../studio/StudioScene';
import { formatDimensions } from '../studio/format';
import { useMotionAllowed } from '../studio/useMotionAllowed';
import { useGameText } from './useGameText';
import '../studio/studio.css';
import './game.css';

/** La scène n'a pas pu se charger ou s'est arrêtée : toute la partie passe au plan. */
function Fallen({ onFailure, children }: { onFailure: () => void; children: ReactNode }) {
  useEffect(() => onFailure(), [onFailure]);
  return children;
}

const StudioScene = dynamic(() => import('../studio/StudioScene'), { ssr: false, loading: SceneLoading });

export interface StageMark {
  topic: Topic;
  number: number;
  state: MarkerState;
  /** Mot qui dit le résultat, lu avec le nom : « 3. Le sol, trouvée ». */
  status?: string;
}

interface GameStageProps {
  /** Faux sans WebGL : le plan coté remplace la scène. */
  supported: boolean;
  plan: boolean;
  onPlan: (plan: boolean) => void;
  onFailure: () => void;
  habitat: HabitatState;
  /** Sujets que l'on peut toucher dans l'image, avec leur numéro dans la liste. */
  marks: StageMark[];
  onTouch: (topic: Topic) => void;
  /** Reçoit de quoi garder l'image d'avant à l'écran, le temps que la scène change. */
  onReady: (hold: (() => Promise<void>) | null) => void;
}

type Reading = ReturnType<ReturnType<typeof useGameText>['reading']>;

/** Le relevé d'un sujet s'écrit dans son repère : un numéro ne peut pas passer pour celui du voisin. */
function readingOf(topic: Topic, reading: Reading): Pick<SceneMarker, 'reading' | 'tone'> {
  switch (topic) {
    case 'heat':
      return { reading: reading.hot ?? undefined, tone: 'warm' };
    case 'air':
      return { reading: reading.air ?? undefined, tone: 'warm' };
    case 'water':
      return { reading: reading.water ?? undefined, tone: 'water' };
    case 'humidity':
    case 'ph':
    case 'salinity':
    case 'wheel':
      return { reading: reading[topic] ?? undefined, tone: 'neutral' };
    default:
      return {};
  }
}

/** Le côté frais a son propre relevé, en face du point chaud, sous le même numéro. */
function coolTag(scene: GameScene, habitat: HabitatState, reading: Reading, number: number): SceneTag[] {
  const { width, depth, height } = scene.dimensions;
  const mirror = habitat.variant % 2 === 0 ? 1 : -1;
  return reading.cool ? [{ id: 'cool', text: `${number} | ${reading.cool}`, position: [(width / 100) * 0.33 * mirror, (height / 100) * 0.74, (depth / 100) * 0.2], tone: 'cool' }] : [];
}

/** L'habitat à examiner : la scène de l'atelier, ou son plan coté sans WebGL. */
export function GameStage({ supported, plan, onPlan, onFailure, habitat, marks, onTouch, onReady }: GameStageProps) {
  const t = useTranslations('habitatGame');
  const studio = useTranslations('habitatStudio');
  const locale = useLocale();
  const text = useGameText();
  const motionAllowed = useMotionAllowed();
  const [view, setView] = useState<{ name: SceneView; key: number }>({ name: 'three-quarter', key: 0 });
  const [zoom, setZoom] = useState({ step: 0, key: 0 });
  const [veil, setVeil] = useState<string | null>(null);
  const capture = useRef<(() => Promise<Blob | null>) | null>(null);
  const keepCapture = useCallback((take: (() => Promise<Blob | null>) | null) => {
    capture.current = take;
  }, []);

  const scene = useMemo(() => sceneOf(habitat), [habitat]);
  const { species, dimensions, items, sizing } = scene;
  const sceneOn = supported && !plan;
  const reading = useMemo(() => text.reading(habitat), [habitat, text]);
  const markers = useMemo<SceneMarker[]>(
    () => marks.map(({ topic, number, state, status }) => ({ itemId: `topic-${topic}`, number, state, label: [t(`topics.${topic}`), status].filter(Boolean).join(', '), position: anchorOf(scene, topic), ...readingOf(topic, reading) })),
    [marks, reading, scene, t],
  );
  const topics = useMemo(() => marks.map((mark) => mark.topic), [marks]);
  const heat = marks.find((mark) => mark.topic === 'heat')?.number;
  const tags = useMemo(() => (heat ? coolTag(scene, habitat, reading, heat) : []), [habitat, heat, reading, scene]);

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
  const [pixels, setPixels] = useState<number | undefined>();
  const frame = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!frame.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setPixels(Math.round(entry.contentRect.width) - 32));
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const drawing: ReactNode = (
    <StudioPlan pixels={pixels} dimensions={dimensions} items={items} markers={markers} measures={measures} onSelect={touch} title={studio('plan.title', { species: text.name(species.id), size: formatDimensions(locale, dimensions) })} />
  );

  return (
    <div className="habitat-studio-stage">
      <figure ref={frame} className="habitat-studio-frame habitat-game-frame m-0" data-layout={species.layout}>
        {sceneOn ? (
          <ErrorBoundary fallback={<Fallen onFailure={onFailure}><div className="habitat-game-plan">{drawing}</div></Fallen>}>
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
              onFailure={onFailure}
              lid={habitat.lid}
              strongFlow={habitat.flow === 'strong'}
            />
          </ErrorBoundary>
        ) : (
          <div className="habitat-game-plan">{drawing}</div>
        )}
        {veil ? <div aria-hidden="true" className="habitat-game-veil" style={{ backgroundImage: `url(${veil})` }} /> : null}
      </figure>
      <p role="status" className="noprint m-0 text-meta text-ink-2">
        {supported ? null : t('planHint')}
      </p>
      {!supported ? null : (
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
            onClick={() => onPlan(!plan)}
          >
            {studio('scene.plan')}
          </button>
        </div>
      )}
    </div>
  );
}
