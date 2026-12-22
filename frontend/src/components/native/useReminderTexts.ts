'use client';

import { useTranslations } from 'next-intl';
import type { ReminderTexts } from '@/lib/local-reminders';

/** Textes des notifications locales (W6-06). L'intitulé du soin vient de l'API, comme pour le push. */
export function useReminderTexts(): ReminderTexts {
  const t = useTranslations('nativeReminders');
  return {
    format: ({ title, animalName }) => ({ title, body: animalName ?? t('personal') }),
    renewal: { title: t('renewalTitle'), body: t('renewalBody') },
    channelName: t('channelName'),
    channelDescription: t('channelDescription'),
  };
}
