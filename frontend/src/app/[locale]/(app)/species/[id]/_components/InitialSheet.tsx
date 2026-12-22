'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { SpeciesSheet } from './types';

/**
 * Fiche déjà lue par le serveur (gabarit web `layout.tsx`) : le HTML envoyé contient le texte de la
 * fiche, lisible sans JavaScript et par les moteurs. L'app mobile, exportée sans serveur, n'a pas
 * ce gabarit : la page charge alors ses données elle-même.
 */
export interface InitialSheet {
  id: string;
  locale: string;
  sheet: SpeciesSheet;
  /** Faux si une section n'a pas répondu à temps : la page relit la fiche une fois affichée. */
  complete: boolean;
}

const InitialSheetContext = createContext<InitialSheet | null>(null);

export function InitialSheetProvider({ value, children }: { value: InitialSheet | null; children: ReactNode }) {
  return <InitialSheetContext.Provider value={value}>{children}</InitialSheetContext.Provider>;
}

export function useInitialSheet(id: string, locale: string): InitialSheet | null {
  const value = useContext(InitialSheetContext);
  return value && value.id === id && value.locale === locale ? value : null;
}
