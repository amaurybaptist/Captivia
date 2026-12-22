'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** Largeur réelle d'un élément : le repère SVG la suit, les textes gardent leur vraie taille. */
export function useElementWidth<T extends HTMLElement>(initial = 320) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/**
 * Lecture d'un graphique point par point : souris (survol), doigt (glisser à l'horizontale, la page
 * défile toujours à la verticale) et clavier (flèches, Début, Fin, Échap). Les abscisses `xs` sont en
 * pixels, croissantes.
 */
export function useInspector(xs: number[]) {
  const [index, setIndex] = useState<number | null>(null);
  const active = index !== null && index < xs.length ? index : null;

  const nearest = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const x = event.clientX - event.currentTarget.getBoundingClientRect().left;
      let best = 0;
      xs.forEach((candidate, i) => {
        if (Math.abs(candidate - x) < Math.abs(xs[best] - x)) best = i;
      });
      setIndex(best);
    },
    [xs],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const last = xs.length - 1;
    const current = active ?? last;
    const moves: Record<string, number | null> = {
      ArrowLeft: Math.max(0, current - 1),
      ArrowDown: Math.max(0, current - 1),
      ArrowRight: Math.min(last, current + 1),
      ArrowUp: Math.min(last, current + 1),
      Home: 0,
      End: last,
      Escape: null,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    setIndex(moves[event.key]);
  };

  return {
    active,
    /** À poser sur la zone de lecture, avec un `role="slider"` et ses `aria-value*`. */
    handlers: {
      onPointerDown: nearest,
      onPointerMove: nearest,
      onPointerLeave: (event: PointerEvent<HTMLElement>) => {
        // Au doigt, la valeur lue reste affichée après le geste.
        if (event.pointerType === 'mouse') setIndex(null);
      },
      onKeyDown,
      onFocus: () => setIndex((i) => i ?? xs.length - 1),
      onBlur: () => setIndex(null),
    },
  };
}
