'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useChangeLanguage } from '@/lib/use-change-language';
import { locales, type Locale } from '../../i18n/routing';

export const languageNames: Record<Locale, string> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  it: 'Italiano',
  pt: 'Português',
};

export function LanguageSelector() {
  const t = useTranslations('common');
  const locale = useLocale() as Locale;
  const { changeLanguage, saving } = useChangeLanguage();

  return (
    <select
      value={locale}
      onChange={(e) => void changeLanguage(e.target.value as Locale)}
      disabled={saving}
      className="cv-language-select max-[359px]:max-w-[5.9rem] max-[359px]:pl-2 max-[359px]:pr-6"
      aria-label={t('language')}
    >
      {locales.map((loc) => (
        <option key={loc} value={loc}>
          {languageNames[loc]}
        </option>
      ))}
    </select>
  );
}
