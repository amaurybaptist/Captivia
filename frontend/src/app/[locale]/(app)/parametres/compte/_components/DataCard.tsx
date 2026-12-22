'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { exportMyData } from '@/lib/account-api';
import { isGuestUser } from '@/lib/guest';
import { saveOrShareFile } from '@/lib/save-file';
import { Button, Card } from '@/components/ui';
import { DeleteAccountModal } from './DeleteAccountModal';

/** Mes données (RGPD) : export et suppression. */
export function DataCard({ onExported, onDeleted }: { onExported: (outcome: 'downloaded' | 'shared') => void; onDeleted: () => void }) {
  const t = useTranslations('account');
  const { user, token } = useAuth();
  const guest = isGuestUser(user);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const handleExport = async () => {
    if (!token) return;
    setExportFailed(false);
    setExporting(true);
    try {
      const { blob, filename } = await exportMyData(token);
      const outcome = await saveOrShareFile(blob, filename);
      if (outcome !== 'cancelled') onExported(outcome);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Card as="section" title={t('sectionTitle')} titleId="my-data-title">
      <div className="grid justify-items-start gap-3">
        <h3 className="m-0 text-body font-semibold text-ink">{t('exportTitle')}</h3>
        <p className="m-0 text-ui text-ink-2">{t('exportDescription')}</p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button variant="secondary" onClick={handleExport} loading={exporting} disabled={!token}>
            {exporting ? t('exportLoading') : t('exportButton')}
          </Button>
          <span className="font-mono text-meta text-ink-2">JSON</span>
        </div>
        {exportFailed ? (
          <p role="alert" className="m-0 text-ui font-medium text-danger">
            {t('exportError')}
          </p>
        ) : null}
      </div>

      <div className="mt-6 grid justify-items-start gap-3 border-t border-line pt-5">
        <h3 className="m-0 text-body font-semibold text-ink">{t(guest ? 'deleteTitleGuest' : 'deleteTitle')}</h3>
        <p className="m-0 text-ui text-ink-2">{t(guest ? 'deleteDescriptionGuest' : 'deleteDescription')}</p>
        {/* L'aplat brique attend la confirmation : ici, rien n'est encore supprimé. */}
        <Button variant="secondary" onClick={() => setConfirming(true)}>
          {t(guest ? 'deleteButtonGuest' : 'deleteButton')}
        </Button>
      </div>

      {confirming ? <DeleteAccountModal onClose={() => setConfirming(false)} onDeleted={onDeleted} /> : null}
    </Card>
  );
}

export default DataCard;
