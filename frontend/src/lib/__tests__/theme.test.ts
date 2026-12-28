import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextTheme, parseThemeChoice, resolveTheme, THEME_COLORS, type Theme } from '../theme';

const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
const readPalette = (selector: string) => {
  const block = css.split(selector + ' {')[1].split('}')[0];
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, key, value]) => [key, value.toLowerCase()]));
};
const light = readPalette(':root');
const palette = (theme: Theme) => theme === 'light' ? light : { ...light, ...readPalette(`:root[data-theme='${theme}']`) };
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(fg: string, bg: string) {
  const a = luminance(fg), b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('les trois palettes', () => {
  it('préserve les couleurs de fond historiques du naturel et du sombre', () => {
    expect(palette('natural')).toMatchObject({
      paper: '#f6f3ec', surface: '#fffdf8', sunken: '#efebe2', 'ink-3': '#80877f',
      line: '#e2dccf', 'line-strong': '#cdc5b4', 'line-field': '#8c8576',
      'on-accent': '#fffdf8', 'on-danger': '#fffdf8',
    });
    expect(palette('dark')).toMatchObject({ paper: '#121714', surface: '#1a211d', sunken: '#222a25' });
    expect(palette('light')).toMatchObject({ paper: '#ffffff', surface: '#ffffff', sunken: '#f4f6f5' });
  });

  it.each(['light', 'natural', 'dark'] as const)('%s : contrastes texte AA et bordures de champ', (theme) => {
    const colors = palette(theme);
    expect(colors.paper).toBe(THEME_COLORS[theme]);
    for (const bg of ['paper', 'surface', 'sunken']) {
      for (const fg of ['ink', 'ink-2', 'accent-text', 'ok', 'warn', 'danger', 'info']) {
        expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const bg of ['paper', 'surface']) {
      expect(contrast(colors['line-field'], colors[bg])).toBeGreaterThanOrEqual(3);
      expect(contrast(colors['ink-3'], colors[bg])).toBeGreaterThanOrEqual(3);
    }
    for (const [fg, bg] of [['on-accent', 'accent'], ['on-danger', 'danger'], ['ok', 'ok-soft'], ['warn', 'warn-soft'], ['danger', 'danger-soft'], ['info', 'info-soft']]) {
      expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['dog', 'cat', 'desert', 'water', 'garden', 'aviary'])('%s : teinte lumineuse et contrastes dans les trois palettes', (place) => {
    const selector = `[data-place='${place}']`;
    const baseTint = readPalette(selector);
    expect(baseTint.tint).toBe('#ffffff');
    for (const theme of ['light', 'natural', 'dark'] as const) {
      const colors = {
        ...palette(theme),
        ...readPalette('[data-place]'),
        ...baseTint,
        ...(theme === 'light' ? {} : readPalette(`:root[data-theme='${theme}'] ${selector}`)),
        ...(theme === 'dark' ? readPalette(":root[data-theme='dark'] [data-place]") : {}),
      };
      for (const fg of ['ink', 'ink-2', 'accent-text', 'ok', 'warn', 'danger', 'info']) {
        expect(contrast(colors[fg], colors.tint)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('le choix clair interdit le mode sombre automatique du navigateur', () => {
    expect(css).toMatch(/:root\[data-theme='light'\]\s*\{\s*color-scheme:\s*only light;/);
  });

  it('le système ne remplace jamais un choix explicite et le cycle revient au clair', () => {
    expect(resolveTheme(parseThemeChoice(null), true)).toBe('dark');
    expect(resolveTheme(parseThemeChoice('system'), false)).toBe('light');
    for (const theme of ['light', 'natural', 'dark'] as const) {
      expect(resolveTheme(parseThemeChoice(theme), true)).toBe(theme);
      expect(resolveTheme(parseThemeChoice(theme), false)).toBe(theme);
    }
    expect(nextTheme('light')).toBe('natural');
    expect(nextTheme('natural')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
  });
});
