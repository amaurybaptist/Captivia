import { fireEvent, render, screen } from '@testing-library/react';

const seen: unknown[] = [];
jest.mock('@/i18n/navigation', () => ({
  __esModule: true,
  Link: ({ prefetch, children, ...rest }: { prefetch?: boolean | null; href: string; children: React.ReactNode }) => {
    seen.push(prefetch);
    return <a {...rest}>{children}</a>;
  },
}));

import { IntentLink } from '../IntentLink';

describe('IntentLink', () => {
  beforeEach(() => void (seen.length = 0));

  it('ne précharge rien à l’affichage', () => {
    render(<IntentLink href="/habitat">Atelier</IntentLink>);
    expect(seen).toEqual([false]);
  });

  it.each([
    ['souris', fireEvent.pointerEnter],
    ['doigt', fireEvent.touchStart],
    ['clavier', fireEvent.focus],
  ])('précharge à l’approche : %s', (_name, approach) => {
    render(<IntentLink href="/habitat">Atelier</IntentLink>);
    approach(screen.getByRole('link', { name: 'Atelier' }));
    expect(seen.at(-1)).toBeNull();
  });
});
