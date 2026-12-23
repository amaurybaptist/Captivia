'use client';

import { useEffect, useRef, useState } from 'react';

/** Temps laissé pour rétablir : assez long pour lire la phrase et viser le bouton. */
const DELAY_MS = 8000;

/**
 * « Dépense supprimée. Rétablir » : la suppression est immédiate et se rattrape, sans question
 * posée à chaque fois. Le décompte s'arrête tant que le bouton est survolé ou a le focus. À placer dans une
 * zone `role="status"` déjà présente : un lecteur d'écran n'annonce pas une zone insérée avec son texte.
 */
export default function UndoToast({ message, actionLabel, onUndo, onClose }: { message: string; actionLabel: string; onUndo: () => void; onClose: () => void }) {
  const [held, setHeld] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    // L'élément supprimé emporte le focus : « Rétablir » le reprend, au lieu de renvoyer en haut de la page.
    if (!document.activeElement || document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => close.current(), DELAY_MS);
    return () => clearTimeout(timer);
  }, [held]);

  return (
    <div
      className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-[100] mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-control bg-ink py-1 pr-1 pl-4 text-ui text-paper shadow-overlay lg:bottom-6"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={(e) => setHeld(e.target.matches(':focus-visible'))}
      onBlur={() => setHeld(false)}
    >
      <span className="min-w-0">{message}</span>
      <button ref={button} type="button" onClick={onUndo} className="min-h-11 shrink-0 rounded-control px-3 font-semibold text-paper underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline-paper">
        {actionLabel}
      </button>
    </div>
  );
}
