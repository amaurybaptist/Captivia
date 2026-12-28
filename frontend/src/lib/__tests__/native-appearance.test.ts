import { androidBridgeScript, type NativeCall } from '../../../e2e/support/android-bridge';

const win = window as unknown as { __nativeCalls: NativeCall[] };
const flush = () => new Promise((resolve) => setTimeout(resolve, 30));
const seen = () =>
  win.__nativeCalls
    .filter((call) => ['StatusBar', 'Appearance'].includes(call.pluginId))
    .map((call) => `${call.pluginId}.${call.methodName} ${JSON.stringify(call.options)}`)
    .sort();

/** Vrai pont Capacitor Android, réponses simulées : voir e2e/support/android-bridge.ts. */
describe('followAppearance', () => {
  beforeEach(() => {
    jest.resetModules();
    window.eval(androidBridgeScript());
  });

  it('accorde les barres au thème de la page, puis à chaque changement', async () => {
    const { followAppearance } = await import('../native-appearance');
    const root = document.documentElement;
    root.dataset.theme = 'dark';
    const stop = followAppearance();
    await flush();
    expect(seen()).toEqual(['Appearance.apply {"dark":true,"theme":"dark"}', 'StatusBar.setStyle {"style":"DARK"}']);

    win.__nativeCalls.length = 0;
    root.dataset.theme = 'light';
    await flush();
    expect(seen()).toEqual(['Appearance.apply {"dark":false,"theme":"light"}', 'StatusBar.setStyle {"style":"LIGHT"}']);

    win.__nativeCalls.length = 0;
    root.dataset.theme = 'natural';
    await flush();
    expect(seen()).toEqual(['Appearance.apply {"dark":false,"theme":"natural"}', 'StatusBar.setStyle {"style":"LIGHT"}']);

    win.__nativeCalls.length = 0;
    root.dataset.theme = 'natural';
    await flush();
    stop();
    root.dataset.theme = 'dark';
    await flush();
    expect(seen()).toEqual([]);
  });
});
