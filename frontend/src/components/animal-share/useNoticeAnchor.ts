'use client';

import { useEffect, useRef } from 'react';

/** Carte « Avis de recherche » d'une fiche (lien de l'e-mail « Toujours sans nouvelles ? »). */
const NOTICE_HASH = '#avis';
/** La même carte, formulaire déjà ouvert. */
const REPORT_HASH = '#signaler';

/** Le haut de la fiche se remplit après la carte : au-delà, la page ne bouge plus d'elle-même. */
const SETTLE_MS = 3000;

/**
 * Ouvre le formulaire de disparition depuis n'importe où dans la fiche (menu, raccourci). La carte est
 * tout en bas d'une longue page : une personne inquiète ne doit pas avoir à la chercher.
 */
export function requestLostNotice(): void {
  if (window.location.hash === REPORT_HASH) window.dispatchEvent(new Event('hashchange'));
  else window.location.hash = REPORT_HASH;
}

/** Amène la carte à l'écran et l'y garde pendant que la fiche se charge, sauf si la personne défile. */
function bringIntoView(element: HTMLElement): () => void {
  const align = () => element.scrollIntoView({ block: 'start' });
  align();
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  const observer = new ResizeObserver(align);
  observer.observe(document.body);
  const gestures = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    gestures.forEach((name) => window.removeEventListener(name, stop));
  };
  const timer = setTimeout(stop, SETTLE_MS);
  gestures.forEach((name) => window.addEventListener(name, stop, { passive: true }));
  return stop;
}

/** La section est chargée après la page : le navigateur a déjà renoncé à suivre l'ancre, elle la suit. */
export function useNoticeAnchor(onReport: () => void): void {
  const report = useRef(onReport);
  useEffect(() => {
    report.current = onReport;
  });

  useEffect(() => {
    let stop: (() => void) | undefined;
    const follow = () => {
      const { hash } = window.location;
      if (hash !== NOTICE_HASH && hash !== REPORT_HASH) return;
      const card = document.getElementById(NOTICE_HASH.slice(1));
      if (!card) return;
      stop?.();
      stop = bringIntoView(card);
      if (hash !== REPORT_HASH) return;
      // Recharger la page ne doit pas rouvrir le formulaire.
      window.history.replaceState(window.history.state, '', NOTICE_HASH);
      report.current();
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => {
      stop?.();
      window.removeEventListener('hashchange', follow);
    };
  }, []);
}
