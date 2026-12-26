import type { ImgHTMLAttributes } from 'react';

/** Le symbole vectoriel est un petit fichier local partagé et mis en cache, sans recopier ses tracés dans chaque page. */
export function BrandMark({ size = 28, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> & { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG local, déjà optimisé, également embarqué par l'app native
    <img
      width={size}
      height={size}
      src={size > 32 ? '/brand/captivia-mark.svg' : '/brand/captivia-mark-small.svg'}
      alt=""
      aria-hidden="true"
      {...props}
    />
  );
}
