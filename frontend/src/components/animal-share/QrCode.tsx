'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QR_QUIET_ZONE, qrMatrix } from '@/lib/share';
import { cx } from '@/components/ui';

export interface QrCodeProps {
  url: string;
  /** Ce que le QR code ouvre, lu par les lecteurs d'écran. */
  label: string;
  className?: string;
  /** Affiché si le QR code ne peut pas être calculé (module non chargé hors connexion). */
  fallback?: ReactNode;
}

/** QR code vectoriel, toujours noir sur blanc : en sombre comme à l'impression, un lecteur doit le lire. */
export function QrCode({ url, label, className, fallback = null }: QrCodeProps) {
  const [matrix, setMatrix] = useState<{ url: string; size: number; path: string } | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    qrMatrix(url)
      .then((result) => {
        if (!cancelled) setMatrix({ url, ...result });
      })
      .catch(() => {
        if (!cancelled) setFailedUrl(url);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (failedUrl === url) return <>{fallback}</>;

  const ready = matrix?.url === url ? matrix : null;
  const side = (ready?.size ?? 1) + QR_QUIET_ZONE * 2;
  return (
    <svg
      viewBox={`0 0 ${side} ${side}`}
      role="img"
      aria-label={label}
      aria-busy={ready ? undefined : true}
      shapeRendering="crispEdges"
      className={cx('block aspect-square', className)}
    >
      <rect width={side} height={side} fill="#fff" />
      {ready ? <path d={ready.path} transform={`translate(${QR_QUIET_ZONE} ${QR_QUIET_ZONE})`} fill="#000" /> : null}
    </svg>
  );
}
