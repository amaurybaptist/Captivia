import { expect, test } from '@playwright/test';

// Ce test provoque volontairement une violation CSP pour vérifier le refus de JavaScript
// dynamique ; il n'utilise donc pas la fixture qui interdit toute violation de console.
test('la CSP autorise WebAssembly pour la 3D et refuse le JavaScript dynamique', async ({ page }) => {
  const response = await page.goto('/');
  const csp = response?.headers()['content-security-policy'] ?? '';
  const scripts = csp.split(';').find((directive) => directive.trim().startsWith('script-src '))?.trim().split(/\s+/) ?? [];
  expect(scripts).not.toContain("'wasm-unsafe-eval'");
  expect(scripts).not.toContain("'unsafe-eval'");

  const result = await page.evaluate(async () => {
    // Module WebAssembly vide valide : même compilation que le décodeur Meshopt.
    await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    let dynamicJavaScriptBlocked = false;
    try {
      new Function('return 42')();
    } catch (error) {
      dynamicJavaScriptBlocked = error instanceof EvalError;
    }
    return { dynamicJavaScriptBlocked };
  });
  expect(result.dynamicJavaScriptBlocked).toBe(true);
});
