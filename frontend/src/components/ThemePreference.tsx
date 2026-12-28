'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Leaf, Moon, Sun } from 'lucide-react';
import { tokenStorage } from '@/lib/platform';
import { nextTheme, parseThemeChoice, resolveTheme, THEME_COLORS, THEME_LABELS, type Theme, type ThemeChoice } from '@/lib/theme';
const THEME_KEY = 'captivia.theme';

function applyTheme(choice: ThemeChoice) {
  const theme = resolveTheme(choice, window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.content = THEME_COLORS[theme];
  });
  window.dispatchEvent(new Event('captivia-theme-change'));
}

function saveTheme(choice: ThemeChoice) {
  tokenStorage.setItem(THEME_KEY, choice);
  applyTheme(choice);
}

const subscribeTheme = (callback: () => void) => {
  window.addEventListener('captivia-theme-change', callback);
  return () => window.removeEventListener('captivia-theme-change', callback);
};
const getThemeSnapshot = (): Theme => {
  const theme = document.documentElement.dataset.theme;
  return theme === 'natural' || theme === 'dark' ? theme : 'light';
};
const getServerThemeSnapshot = (): Theme => 'light';

function useThemeChoice() {
  const [choice, setChoice] = useState<ThemeChoice>('system');
  useEffect(() => {
    let activeChoice: ThemeChoice = 'system';
    let mounted = true;
    const syncSavedChoice = () => {
      if (!mounted) return;
      const saved = tokenStorage.getItem(THEME_KEY);
      activeChoice = parseThemeChoice(saved);
      setChoice(activeChoice);
      applyTheme(activeChoice);
    };
    void tokenStorage.hydrate([THEME_KEY], syncSavedChoice).then(syncSavedChoice);
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const updateForSystem = () => { if (activeChoice === 'system') applyTheme('system'); };
    const updateChoice = () => {
      const saved = tokenStorage.getItem(THEME_KEY);
      activeChoice = parseThemeChoice(saved);
      setChoice(activeChoice);
    };
    const updateFromAnotherTab = (event: StorageEvent) => {
      if (event.key !== THEME_KEY && event.key !== null) return;
      const saved = event.newValue;
      activeChoice = parseThemeChoice(saved);
      setChoice(activeChoice);
      applyTheme(activeChoice);
    };
    media.addEventListener('change', updateForSystem);
    window.addEventListener('captivia-theme-change', updateChoice);
    window.addEventListener('storage', updateFromAnotherTab);
    return () => {
      mounted = false;
      media.removeEventListener('change', updateForSystem);
      window.removeEventListener('captivia-theme-change', updateChoice);
      window.removeEventListener('storage', updateFromAnotherTab);
    };
  }, []);
  const select = (value: ThemeChoice) => {
    setChoice(value);
    saveTheme(value);
  };
  return { choice, select };
}

/** Commande compacte : trois palettes, sans perdre le choix automatique des paramètres. */
export function ThemeToggle() {
  const t = useTranslations();
  const { select } = useThemeChoice();
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);
  const next = nextTheme(theme);
  const label = t('settings.themeToggle', { current: t(THEME_LABELS[theme]), next: t(THEME_LABELS[next]) });
  const Icon = theme === 'dark' ? Moon : theme === 'natural' ? Leaf : Sun;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => select(next)}
      className="theme-toggle"
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

export function ThemePreference() {
  const t = useTranslations();
  const { choice, select } = useThemeChoice();

  return (
    <fieldset className="grid gap-3 border-0 p-0">
      <legend className="font-medium text-ink">{t('settings.themeTitle')}</legend>
      <p className="m-0 text-ui text-ink-2">{t('settings.themeDescription')}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('settings.themeTitle')}>
        {(['system', 'light', 'natural', 'dark'] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={choice === value}
            onClick={() => select(value)}
            className="min-h-11 rounded-control border border-line-field bg-surface px-4 text-ui text-ink transition-colors hover:border-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-pressed:border-accent aria-pressed:bg-accent-soft"
          >
            {t(THEME_LABELS[value])}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
