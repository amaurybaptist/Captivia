'use client';

import { useId, useState } from 'react';
import { Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { EmergencyCall } from '../EmergencyCall';
import type { DangerTexts } from '../texts';

/** Le numéro d'urgence à un geste, sans repousser le jeu hors de l'écran. */
export function EmergencyToggle({ texts }: { texts: DangerTexts }) {
  const t = useTranslations('dangerGame');
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="grid gap-3">
      <Button variant="quiet" size="sm" className="justify-self-start" aria-expanded={open} aria-controls={id} iconStart={<Phone size={16} strokeWidth={1.75} aria-hidden="true" />} onClick={() => setOpen((value) => !value)}>
        {t(open ? 'urgencyClose' : 'urgency')}
      </Button>
      <div id={id} className="empty:hidden">{open ? <EmergencyCall texts={texts} /> : null}</div>
    </div>
  );
}
