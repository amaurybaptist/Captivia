/** Les trois palettes de l'application et le choix automatique des réglages. */
export type Theme = 'light' | 'natural' | 'dark';
export type ThemeChoice = Theme | 'system';

export const THEME_COLORS: Record<Theme, string> = {
  light: '#ffffff',
  natural: '#f6f3ec',
  'dark': '#121714',
};
export const THEME_LABELS = {
  light: 'settings.themeLight',
  natural: 'settings.themeNatural',
  'dark': 'settings.themeDark',
  system: 'settings.themeSystem',
} as const;

export function parseThemeChoice(value: string | null | undefined): ThemeChoice {
  return value === 'light' || value === 'natural' || value === 'dark' ? value : 'system';
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'light' ? 'natural' : theme === 'natural' ? 'dark' : 'light';
}
