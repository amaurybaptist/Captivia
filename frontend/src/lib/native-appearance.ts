/**
 * Barres du système accordées au thème choisi dans l'app, qui peut différer de celui du téléphone.
 *  - `StatusBar` (Android et iOS) : icônes claires sur thème sombre, sombres sur thème clair ;
 *  - `Appearance` (Android, projet natif : `AppearancePlugin.java`) : fond derrière la WebView, barre
 *    de navigation, premier fond du prochain lancement, et fin de l'écran de lancement.
 *
 * Le thème est lu sur `<html data-theme>`, posé par `theme-init.js` puis par `ThemePreference`.
 */
import { registerPlugin } from '@capacitor/core';
import { getPlatform, isNative } from './platform';
import type { Theme } from './theme';

interface AppearanceApi {
  apply(options: { 'dark': boolean; theme: Theme }): Promise<void>;
}

// Jamais renvoyé par une fonction async (voir `platform.ts`).
const Appearance = registerPlugin<AppearanceApi>('Appearance');

async function applyAppearance(theme: Theme): Promise<void> {
  const onDark = theme === 'dark';
  const { StatusBar, Style } = await import('@capacitor/status-bar');
  await Promise.allSettled([
    // `Style.Dark` désigne un fond sombre, donc des icônes claires.
    StatusBar.setStyle({ style: onDark ? Style.Dark : Style.Light }),
    getPlatform() === 'android' ? Appearance.apply({ 'dark': onDark, theme }) : undefined,
  ]);
}

/** Applique le thème courant puis suit ses changements. Renvoie la fonction d'arrêt. */
export function followAppearance(root: HTMLElement = document.documentElement): () => void {
  if (!isNative()) return () => undefined;
  let current: Theme | null = null;
  const update = () => {
    const saved = root.dataset.theme;
    const theme: Theme = saved === 'natural' || saved === 'dark' ? saved : 'light';
    if (theme === current) return;
    current = theme;
    void applyAppearance(theme).catch(() => undefined);
  };
  update();
  const observer = new MutationObserver(update);
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}
