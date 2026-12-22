/** @jest-environment node */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

/** Le contrôle de budget de la CI, lancé sur un faux build : il doit échouer quand une page grossit. */
const SCRIPT = path.join(process.cwd(), 'scripts/check-page-budgets.mjs');

describe('budget de poids par page', () => {
  let root: string;
  let dir: string;

  const write = (file: string, content: string | Buffer) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  };

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), 'budget-'));
    dir = path.join(root, '.next');
    // Octets aléatoires : la compression n'y change presque rien, les tailles sont prévisibles.
    write('static/chunks/a.js', randomBytes(20 * 1024));
    write('static/media/f.woff2', randomBytes(10 * 1024));
    write('server/app/fr/cgu.html', randomBytes(4 * 1024));
    write('diagnostics/route-bundle-stats.json', JSON.stringify([{ route: '/[locale]/cgu', firstLoadChunkPaths: ['.next/static/chunks/a.js'] }]));
    write('server/next-font-manifest.json', JSON.stringify({ app: { '[project]/src/app/[locale]/(marketing)/cgu/page': ['static/media/f.woff2'] } }));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const check = (budgets: object) => {
    const file = path.join(root, 'budgets.json');
    writeFileSync(file, JSON.stringify(budgets));
    return spawnSync(process.execPath, [SCRIPT, '--dir', dir, '--budgets', file], { encoding: 'utf8' });
  };

  it('passe sous les plafonds', () => {
    const run = check({ '/[locale]/cgu': { js: 22, html: 5, fonts: 11 } });
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });

  it.each([
    ['js', { js: 19, html: 5, fonts: 11 }],
    ['html', { js: 22, html: 3, fonts: 11 }],
    ['fonts', { js: 22, html: 5, fonts: 9 }],
  ])('échoue quand %s dépasse', (kind, limits) => {
    const run = check({ '/[locale]/cgu': limits });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(`/[locale]/cgu : ${kind}`);
  });

  it('échoue quand une page suivie n’est plus produite', () => {
    const run = check({ '/[locale]/disparue': { js: 100 } });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('page absente du build');
  });
});
