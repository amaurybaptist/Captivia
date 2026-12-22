import type { Page } from '@playwright/test';
import { androidBridgeScript, type BridgeOptions, type NativeCall } from '../support/android-bridge';
import { expect, fixture, test } from '../support/test';

const jwt = () => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode({ exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
};
const session = () => ({ token: jwt(), refreshToken: 'refresh', user: JSON.stringify(fixture('user')) });

const startAndroid = (page: Page, options?: BridgeOptions) => page.addInitScript({ content: androidBridgeScript(options) });
const nativeCalls = (page: Page, name: string) =>
  page.evaluate(
    (call) => (window as unknown as { __nativeCalls: NativeCall[] }).__nativeCalls.filter((c) => `${c.pluginId}.${c.methodName}` === call),
    name,
  );

test('premier lancement : l’essai sans compte est proposé, sans attente', async ({ page }) => {
  await startAndroid(page);
  await page.goto('/');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('session gardée par le téléphone : l’app s’ouvre sur les animaux', async ({ page, api }) => {
  api.animals.push({ id: 'a1', name: 'Mochi', speciesId: 1 });
  await startAndroid(page, { preferences: session() });
  await page.goto('/fr/mes-animaux/');
  await expect(page.getByText('Mochi').first()).toBeVisible();
  expect(await nativeCalls(page, 'Preferences.get')).not.toHaveLength(0);
});

test('pont natif muet : l’app démarre quand même', async ({ page }) => {
  await startAndroid(page, { replies: { 'Preferences.get': { silent: true } } });
  await page.goto('/');
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 6_000 });
});
