import { expect, type Page } from '@playwright/test';
import { androidBridgeScript, type BridgeOptions, type NativeCall } from '../support/android-bridge';
import { fixture } from '../support/test';

type NativeWindow = { __nativeCalls: NativeCall[]; __fireNative: (plugin: string, event: string, data: unknown) => number };

function jwt(): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode({ sub: fixture<{ id: string }>('user').id, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

/** Session gardée par le téléphone (Preferences). */
export const session = () => ({ token: jwt(), refreshToken: 'refresh', user: JSON.stringify(fixture('user')) });

export const startAndroid = (page: Page, options?: BridgeOptions) => page.addInitScript({ content: androidBridgeScript(options) });

export const nativeCalls = (page: Page, name: string) =>
  page.evaluate(
    (call) => (window as unknown as NativeWindow).__nativeCalls.filter((c) => `${c.pluginId}.${c.methodName}` === call),
    name,
  );

export const waitForListener = (page: Page, plugin: string, event: string) =>
  expect
    .poll(async () => (await nativeCalls(page, `${plugin}.addListener`)).some((call) => call.options.eventName === event))
    .toBe(true);

export async function fire(page: Page, plugin: string, event: string, data: unknown): Promise<void> {
  const heard = await page.evaluate(
    ([p, e, d]) => (window as unknown as NativeWindow).__fireNative(p as string, e as string, d),
    [plugin, event, data] as const,
  );
  expect(heard).toBeGreaterThan(0);
}
