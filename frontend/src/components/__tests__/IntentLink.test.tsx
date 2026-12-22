import { fireEvent, render, screen } from '@testing-library/react';

const seen: unknown[] = [];
jest.mock('next-intl/navigation', () => ({
  createNavigation: () => ({
    Link: ({ prefetch, children, ...rest }: { prefetch?: boolean | null; href: string; children: React.ReactNode }) => {
      seen.push(prefetch);
      return <a {...rest}>{children}</a>;
    },
  }),
}));

import { IntentLink } from '../IntentLink';

describe('IntentLink', () => {
  beforeEach(() => void (seen.length = 0));

  it('ne précharge rien à l’affichage', () => {
    render(<IntentLink href="/habitat">Atelier</IntentLink>);
    expect(seen).toEqual([false]);
  });

  it('laisse passer un préchargement demandé et les gestes de l’appelant', () => {
    const onFocus = jest.fn();
    render(
      <IntentLink href="/habitat" prefetch onFocus={onFocus}>
        Atelier
      </IntentLink>,
    );
    fireEvent.focus(screen.getByRole('link', { name: 'Atelier' }));
    expect(onFocus).toHaveBeenCalled();
    expect(seen.at(-1)).toBe(true);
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
