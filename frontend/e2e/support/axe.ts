import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

/** Sous-ensemble utile du résultat de `axe.run`. */
export interface AxeViolation {
  id: string;
  impact?: 'minor' | 'moderate' | 'serious' | 'critical' | null;
  help: string;
  nodes: { target: unknown[]; html: string }[];
}

let cachedSource: string | undefined;

function axeSource(): string {
  cachedSource ??= readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  return cachedSource;
}

/**
 * Lance axe-core sur la page courante et renvoie les violations.
 * L'injection passe par `page.evaluate` (CDP) : la CSP de l'application, qui interdit les
 * scripts inline, ne s'applique pas — on teste donc l'application avec sa vraie CSP.
 */
export async function runAxe(page: Page): Promise<AxeViolation[]> {
  await page.evaluate(axeSource());
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: Document, opts: object) => Promise<{ violations: AxeViolation[] }> } }).axe;
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => ({ target: n.target, html: n.html.slice(0, 200) })),
    }));
  });
}
