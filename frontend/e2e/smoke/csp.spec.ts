import { expect, test } from '@playwright/test';

// Ce test provoque volontairement une violation CSP pour vérifier le refus de JavaScript
// dynamique ; il n'utilise donc pas la fixture qui interdit toute violation de console.
test('la CSP refuse le JavaScript dynamique et le WebAssembly', async ({ page }) => {
  const response = await page.goto('/');
  const csp = response?.headers()['content-security-policy'] ?? '';
  const scripts = csp.split(';').find((directive) => directive.trim().startsWith('script-src '))?.trim().split(/\s+/) ?? [];
  expect(scripts).toContain("'self'");
  expect(scripts).not.toContain("'wasm-unsafe-eval'");
  expect(scripts).not.toContain("'unsafe-eval'");

  const blocked = await page.evaluate(async () => {
    // Chromium lève l'interdiction pendant l'évaluation lancée par Playwright : on en sort d'abord.
    await new Promise((resolve) => setTimeout(resolve, 0));
    let dynamic = false;
    try {
      new Function('return 42')();
    } catch (error) {
      dynamic = error instanceof EvalError;
    }
    // Module WebAssembly vide valide : seule la CSP peut le refuser.
    const wasm = await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(
      () => false,
      () => true,
    );
    return { dynamic, wasm };
  });
  expect(blocked).toEqual({ dynamic: true, wasm: true });
});
