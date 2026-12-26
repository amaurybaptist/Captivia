import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrandMark } from '@/components/ui/BrandMark';
import design from '@/components/ui/brand-mark.json';

it('uses the owner-selected multicolour symbol in the app, with matching web SVG', () => {
  const { container } = render(<BrandMark size={64} />);
  const svg = container.querySelector('svg')!;
  expect(svg.getAttribute('viewBox')).toBe(design.viewBox);
  expect(svg).toHaveAttribute('aria-hidden', 'true');
  expect(svg.querySelectorAll('path')).toHaveLength(design.shapes.length);
  const published = readFileSync(join(process.cwd(), 'public/brand/captivia-mark.svg'), 'utf8');
  for (const shape of design.shapes) {
    expect(published).toContain(`<path d="${shape.d}" fill="${shape.fill}"/>`);
  }
});

it('keeps the readable symbol but drops small-scale decorations from the header', () => {
  const { container } = render(<BrandMark />);
  expect(container.querySelectorAll('path')).toHaveLength(design.shapes.filter((shape) => !shape.detail).length);
});
