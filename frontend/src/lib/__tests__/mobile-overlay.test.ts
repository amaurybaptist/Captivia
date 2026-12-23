/** @jest-environment node */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// Sans cela, la collision ne se voit qu'au build mobile, que les tests ne lancent pas.
it('tout fichier de l’app mobile qui existe aussi sur le web est écarté le temps du build', () => {
  const script = readFileSync(path.join(process.cwd(), 'scripts/build-mobile.mjs'), 'utf8');
  const excluded = [...(script.match(/const EXCLUDED = \[([\s\S]*?)\n\];/)?.[1] ?? '').matchAll(/^\s*'([^']+)'/gm)].map((m) => m[1]);
  const overlay = readdirSync(path.join(process.cwd(), 'mobile/app'), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.tsx'));
  expect(overlay.length).toBeGreaterThan(5);
  const collisions = overlay
    .map((file) => `src/app/${file}`)
    .filter((file) => existsSync(path.join(process.cwd(), file)) && !excluded.some((entry) => file === entry || file.startsWith(`${entry}/`)));
  expect(collisions).toEqual([]);
});
