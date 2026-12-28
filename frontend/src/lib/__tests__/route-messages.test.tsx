import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';

jest.unmock('next-intl');
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  usePathname: () => '/',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, token: null, isLoading: false, logout: jest.fn() }),
}));

import { NextIntlClientProvider } from 'next-intl';
import { MarketingFrame } from '@/components/frames/MarketingFrame';
import { NotFoundContent } from '@/components/NotFoundContent';
import { mergeMessages } from '@/components/i18n/MessagesScope';
import * as scopes from '../route-messages';
import { clientMessageUses } from '@/test-support/client-messages';

/** La 404 n'envoie qu'une partie des textes au navigateur : aucun de ceux qu'elle affiche ne doit manquer. */
describe('textes de la page 404', () => {
  it.each(['fr', 'en', 'es', 'de', 'it', 'pt'])('%s : cadre et contenu complets', (locale) => {
    const all = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', `${locale}.json`), 'utf8'));
    const missing: string[] = [];
    render(
      <NextIntlClientProvider locale={locale} messages={scopes.pickMessages(all, scopes.FRAME_MESSAGES)} timeZone="Europe/Paris" onError={(error) => missing.push(error.message)}>
        <MarketingFrame>
          <NotFoundContent />
        </MarketingFrame>
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(all.errors.notFoundTitle);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(missing).toEqual([]);
  });
});

const FR = JSON.parse(readFileSync(path.join(process.cwd(), 'messages', 'fr.json'), 'utf8'));
const { FRAME_MESSAGES: FRAME } = scopes;
const PUBLIC = '(marketing)/animal-public';
const DELETION = '(marketing)/suppression-compte';

/** Groupe de routes → fichiers d'entrée (dossiers ou fichiers de `app/[locale]`) et textes reçus. */
const GROUPS: [string, { entries: string[]; except?: string[]; names: string[] }][] = [
  ['cadre', { entries: ['layout.tsx', 'error.tsx', 'not-found.tsx'], names: FRAME }],
  ['pages publiques', { entries: ['(marketing)'], except: [PUBLIC, DELETION], names: [...FRAME, ...scopes.MARKETING_MESSAGES] }],
  ['animal public', { entries: [PUBLIC], names: [...FRAME, ...scopes.MARKETING_MESSAGES, ...scopes.ANIMAL_PUBLIC_MESSAGES] }],
  ['suppression de compte', { entries: [DELETION], names: [...FRAME, ...scopes.MARKETING_MESSAGES, ...scopes.ACCOUNT_DELETION_MESSAGES] }],
  ['compte', { entries: ['(auth)'], names: [...FRAME, ...scopes.AUTH_MESSAGES] }],
  ['garde', { entries: ['(garde)'], except: ['(garde)/vaccination'], names: [...FRAME, ...scopes.GARDE_MESSAGES] }],
  ['vaccination', { entries: ['(garde)/vaccination'], names: [...FRAME, ...scopes.GARDE_MESSAGES, ...scopes.VACCINATION_MESSAGES] }],
  ['application', { entries: ['(app)'], except: Object.keys(scopes.APP_SECTION_MESSAGES).map((section) => `(app)/${section}`), names: [...FRAME, ...scopes.appMessageNames(FR)] }],
  ...Object.entries(scopes.APP_SECTION_MESSAGES).map(([section, own]): (typeof GROUPS)[number] => [
    `application, ${section}`,
    {
      entries: [`(app)/${section}`],
      except: Object.keys(scopes.APP_SECTION_MESSAGES).filter((child) => child.startsWith(section + '/')).map((child) => `(app)/${child}`),
      names: [...FRAME, ...scopes.appMessageNames(FR), ...Object.entries(scopes.APP_SECTION_MESSAGES).filter(([parent]) => section.startsWith(parent + '/')).flatMap(([, inherited]) => inherited), ...own],
    },
  ]),
];

/** Chaque texte lu par un composant client doit avoir été envoyé par le layout de son groupe. */
describe('textes envoyés au navigateur', () => {
  it.each(GROUPS)('%s : aucun texte ne manque', (_name, { entries, except, names }) => {
    const uses = clientMessageUses(entries, { except, messages: FR, skip: ['components/native/NativeParts.tsx'] });
    expect(uses.length).toBeGreaterThan(0);
    const missing = uses.filter(({ key }) => !names.some((name) => key === name || key.startsWith(`${name}.`)));
    expect(missing).toEqual([]);
  });

  it('toutes les listes nomment des textes existants', () => {
    const { FRAME_MESSAGES, MARKETING_MESSAGES, ANIMAL_PUBLIC_MESSAGES, ACCOUNT_DELETION_MESSAGES, AUTH_MESSAGES, GARDE_MESSAGES, VACCINATION_MESSAGES } = scopes;
    for (const name of [FRAME_MESSAGES, MARKETING_MESSAGES, ANIMAL_PUBLIC_MESSAGES, ACCOUNT_DELETION_MESSAGES, AUTH_MESSAGES, GARDE_MESSAGES, VACCINATION_MESSAGES, scopes.appMessageNames(FR), Object.values(scopes.APP_SECTION_MESSAGES)].flat(2)) {
      expect({ name, found: name.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], FR) !== undefined }).toEqual({ name, found: true });
    }
  });

  it.each(Object.keys(scopes.APP_SECTION_MESSAGES))('%s : son layout envoie ses textes', (section) => {
    const layout = readFileSync(path.join(process.cwd(), 'src/app/[locale]/(app)', section, 'layout.tsx'), 'utf8');
    expect(layout).toContain(`APP_SECTION_MESSAGES['${section}']`);
  });

  it('réunit deux parties d’un même espace, sans perdre celle du parent', () => {
    expect(mergeMessages({ landing: { search: 'a' } }, { landing: { photos: 'b' }, auth: 'c' })).toEqual({
      landing: { search: 'a', photos: 'b' },
      auth: 'c',
    });
  });
});
