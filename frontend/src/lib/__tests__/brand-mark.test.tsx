import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrandMark } from '@/components/ui/BrandMark';
import design from '@/components/ui/brand-mark.json';

it.each([64, 28])('uses the owner-selected cached vector at %s px', (size) => {
  const { container } = render(<BrandMark size={size} />);
  const img = container.querySelector('img')!;
  const source = size > 32 ? '/brand/captivia-mark.svg' : '/brand/captivia-mark-small.svg';
  expect(img).toHaveAttribute('src', source);
  expect(img).toHaveAttribute('aria-hidden', 'true');
  expect(img).toHaveAttribute('alt', '');
  expect(img).toHaveAttribute('width', String(size));
  const published = readFileSync(join(process.cwd(), 'public', source), 'utf8');
  expect(published).toContain(`viewBox="${design.viewBox}"`);
  for (const shape of design.shapes) {
    const path = `<path d="${shape.d}" fill="${shape.fill}"/>`;
    if (size > 32 || !shape.detail) expect(published).toContain(path);
    else expect(published).not.toContain(path);
  }
});
