import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, defineConfig, devices } from '@playwright/test';

/**
 * Smoke (`e2e/smoke`, bureau et mobile) : le frontend de production (build standalone,
 * e2e/support/serve.js) face à une API SIMULÉE (page.route + e2e/fixtures). Aucun backend ni base de
 * données : déterministe, bloquant en CI (job « e2e » de .github/workflows/ci.yml).
 *   NEXT_PUBLIC_API_URL=http://127.0.0.1:4010 npm run build
 *   npx playwright test
 * L'URL de l'API doit être celle du build : elle est inlinée dans le bundle et dans la CSP.
 */

const SMOKE_PORT = Number(process.env.E2E_SMOKE_PORT ?? 3100);
const SMOKE_URL = `http://localhost:${SMOKE_PORT}`;

/**
 * Chromium de secours : si la révision attendue par cette version de Playwright n'est pas
 * installée (environnement figé, sans `playwright install`), on retombe sur celle présente
 * dans PLAYWRIGHT_BROWSERS_PATH. Sans effet quand le navigateur attendu existe (cas de la CI).
 */
function fallbackChromium(): string | undefined {
  if (process.env.PW_CHROMIUM_PATH) return process.env.PW_CHROMIUM_PATH;
  try {
    if (existsSync(chromium.executablePath())) return undefined;
  } catch {
    // executablePath() peut lever si le navigateur n'est pas résolu : on cherche un repli.
  }
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root || !existsSync(root)) return undefined;
  const candidates = readdirSync(root)
    .filter((dir) => /^chromium_headless_shell-\d+$|^chromium-\d+$/.test(dir))
    .sort()
    .reverse()
    .flatMap((dir) => [
      path.join(root, dir, 'chrome-linux', 'headless_shell'),
      path.join(root, dir, 'chrome-linux', 'chrome'),
      path.join(root, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
      path.join(root, dir, 'chrome-linux64', 'chrome'),
    ]);
  return candidates.find((file) => existsSync(file));
}

const executablePath = fallbackChromium();
const launchOptions = executablePath ? { executablePath } : {};

// « localhost » est résolu en IPv4 (le serveur écoute sur 127.0.0.1) : pas d'aller-retour ::1 / 127.0.0.1.
const smokeLaunchOptions = {
  ...launchOptions,
  args: ['--host-resolver-rules=MAP localhost 127.0.0.1'],
};
const smokeUse = { baseURL: SMOKE_URL, locale: 'fr-FR', launchOptions: smokeLaunchOptions };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'smoke',
      testMatch: 'smoke/**/*.spec.ts',
      use: { ...devices['Desktop Chrome'], ...smokeUse },
    },
    {
      name: 'smoke-mobile',
      testMatch: 'smoke/**/*.spec.ts',
      use: { ...devices['Pixel 5'], ...smokeUse },
    },
  ],

  /* Frontend de production pour le smoke (le build est une étape préalable, cf. en-tête). */
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? undefined
    : [
        {
          command: 'node e2e/support/serve.js',
          url: SMOKE_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: { PORT: String(SMOKE_PORT) },
          stdout: 'pipe',
          stderr: 'pipe',
        },
      ],
});
