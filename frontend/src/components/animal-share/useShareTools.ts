'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { copyText, qrFileName, saveQrPng, shareLink, type ShareOutcome } from '@/lib/share';

/** Copier, partager, enregistrer le QR code : une confirmation courte, lue par les lecteurs d'écran. */
export function useShareTools(animalName: string) {
  const t = useTranslations('publicLink');
  const [status, setStatus] = useState<{ text: string; failed: boolean } | null>(null);

  useEffect(() => {
    if (!status || status.failed) return;
    const timer = setTimeout(() => setStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  const report = useCallback(
    (outcome: ShareOutcome, failure: string) => {
      if (outcome === 'copied') setStatus({ text: t('copied'), failed: false });
      else if (outcome === 'failed') setStatus({ text: failure, failed: true });
      else setStatus(null);
    },
    [t],
  );

  const copy = useCallback(async (url: string) => report((await copyText(url)) ? 'copied' : 'failed', t('copyFailed')), [report, t]);
  const share = useCallback(
    async (content: { title: string; text: string; url: string }) => report(await shareLink(content), t('shareFailed')),
    [report, t],
  );
  const saveQr = useCallback(
    async (url: string) => report(await saveQrPng({ url, fileName: qrFileName(animalName), title: animalName }), t('saveFailed')),
    [animalName, report, t],
  );

  return { status, copy, share, saveQr };
}
