import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemePreference, ThemeToggle } from '../ThemePreference';

function mockColorScheme(dark: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: jest.fn().mockReturnValue({
      matches: dark,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }),
  });
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

describe('theme preference', () => {
  it('defaults to the system theme and follows its dark preference', async () => {
    mockColorScheme(true);
    render(<ThemePreference />);

    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'dark'));
    expect(screen.getByRole('button', { name: 'settings.themeSystem' })).toHaveAttribute('aria-pressed', 'true');
    expect(localStorage.getItem('captivia.theme')).toBeNull();
  });

  it('persists all three explicit theme choices', async () => {
    mockColorScheme(false);
    render(<ThemePreference />);
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));

    fireEvent.click(screen.getByRole('button', { name: 'settings.themeNatural' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'natural');
    expect(localStorage.getItem('captivia.theme')).toBe('natural');
    fireEvent.click(screen.getByRole('button', { name: 'settings.themeDark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('captivia.theme')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'settings.themeLight' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem('captivia.theme')).toBe('light');
  });

  it('the compact header toggle switches and persists the effective theme', async () => {
    mockColorScheme(false);
    render(<ThemeToggle />);
    const toggle = screen.getByRole('button', { name: 'settings.themeToggle' });
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));
    for (const theme of ['natural', 'dark', 'light']) {
      fireEvent.click(toggle);
      expect(document.documentElement).toHaveAttribute('data-theme', theme);
      expect(localStorage.getItem('captivia.theme')).toBe(theme);
    }
    expect(toggle).not.toHaveAttribute('aria-pressed');
  });

  it('updates the current theme when another tab changes the saved preference', async () => {
    mockColorScheme(false);
    render(<ThemePreference />);
    await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));
    localStorage.setItem('captivia.theme', 'natural');
    fireEvent(window, new StorageEvent('storage', { key: 'captivia.theme', newValue: 'natural' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'natural');
    expect(screen.getByRole('button', { name: 'settings.themeNatural' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('the external prepaint bootstrap honors storage or the system before hydration', () => {
    mockColorScheme(true);
    const source = readFileSync(path.join(process.cwd(), 'public/theme-init.js'), 'utf8');
    window.eval(source);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    for (const theme of ['natural', 'light', 'dark']) {
      localStorage.setItem('captivia.theme', theme);
      window.eval(source);
      expect(document.documentElement).toHaveAttribute('data-theme', theme);
    }
  });
});

it('the two header controls and settings share the same preference', async () => {
  mockColorScheme(false);
  render(<><ThemeToggle /><ThemeToggle /><ThemePreference /></>);
  await waitFor(() => expect(document.documentElement).toHaveAttribute('data-theme', 'light'));
  fireEvent.click(screen.getAllByRole('button', { name: 'settings.themeToggle' })[0]);
  expect(screen.getByRole('button', { name: 'settings.themeNatural' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getAllByRole('button', { name: 'settings.themeToggle' })[1]);
  expect(screen.getByRole('button', { name: 'settings.themeDark' })).toHaveAttribute('aria-pressed', 'true');
});
