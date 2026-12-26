import type { SVGProps } from 'react';
import design from './brand-mark.json';

/** Symbole choisi par le propriétaire : patte, œil de reptile et feuille. */
export function BrandMark({ size = 28, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={design.viewBox}
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {design.shapes.filter((shape) => size > 32 || !shape.detail).map((shape, index) => (
        <path key={index} d={shape.d} fill={shape.fill} />
      ))}
    </svg>
  );
}
