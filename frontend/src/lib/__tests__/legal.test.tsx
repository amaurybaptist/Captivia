import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';

const ROOT = join(__dirname, '../../..');
const NAMES = [...new Set(readFileSync(join(ROOT, 'src/lib/legal.ts'), 'utf8').match(/NEXT_PUBLIC_LEGAL_[A-Z]+(?:_[A-Z]+)*/g))];
const FILLED = {
  ...Object.fromEntries(NAMES.map((name) => [name, 'Valeur'])),
  NEXT_PUBLIC_LEGAL_CONTACT_EMAIL: 'contact@example.com',
  NEXT_PUBLIC_LEGAL_REVIEWED: 'true',
};

function legalWith(env: Record<string, string>): typeof import('../legal') {
  const before = { ...process.env };
  Object.assign(process.env, env);
  let mod!: typeof import('../legal');
  jest.isolateModules(() => {
    mod = jest.requireActual('../legal');
  });
  process.env = before;
  return mod;
}

function check(env: Record<string, string>) {
  return spawnSync(process.execPath, [join(ROOT, 'scripts/check-legal.mjs')], { env: env as NodeJS.ProcessEnv, encoding: 'utf8' });
}

describe('identité de l’éditeur', () => {
  it('sans variable, chaque valeur est en attente et aucun contact n’est proposé', () => {
    const legal = legalWith({});
    expect(legal.isLegalPending(legal.LEGAL.companyName)).toBe(true);
    expect(legal.contactMailto()).toBeNull();
    expect(legal.hasPendingLegalInfo()).toBe(true);
    expect(legal.LEGAL_REVIEWED).toBe(false);
  });

  it('une adresse de contact mal écrite ne devient pas un lien', () => {
    expect(legalWith({ NEXT_PUBLIC_LEGAL_CONTACT_EMAIL: 'contact' }).contactMailto()).toBeNull();
  });

  it('tout renseigné, sauf la TVA qui est facultative', () => {
    const legal = legalWith({ ...FILLED, NEXT_PUBLIC_LEGAL_VAT_NUMBER: ' ' });
    expect(legal.hasPendingLegalInfo()).toBe(false);
    expect(legal.contactMailto()).toBe('mailto:contact@example.com');
    expect(legal.LEGAL_REVIEWED).toBe(true);
  });

  it('legal:check connaît les mêmes variables que le site', () => {
    const empty = check({});
    expect(empty.status).toBe(1);
    for (const name of NAMES) expect(empty.stdout + empty.stderr).toContain(name);
    expect(check(FILLED).status).toBe(0);
  });
});

describe('Field', () => {
  it('dit qu’une information manque sans montrer de marqueur interne', async () => {
    const { Field } = await import('@/content/legal/Field');
    const { LEGAL } = await import('../legal');
    render(<Field value={LEGAL.siren} />);
    expect(screen.getByText('pendingValue')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(LEGAL.siren);
  });
});
