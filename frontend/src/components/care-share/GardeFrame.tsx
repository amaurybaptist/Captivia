import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { LanguageSelector } from '@/components/LanguageSelector';
import { ThemeToggle } from '@/components/ThemePreference';
import { Link } from '@/i18n/navigation';
import { BrandMark } from '@/components/ui/BrandMark';
import { LEGAL_ROUTES } from '@/lib/legal';

/**
 * Cadre de la page de garde : on y arrive par un lien, sans connaître Captivia. Ni navigation ni
 * connexion, rien qui fasse quitter la page : la marque, le thème, la langue, et la confidentialité.
 */
export function GardeFrame({ children }: { children: ReactNode }) {
  const t = useTranslations();
  return (
    <>
      <a href="#main-content" className="skip-link">
        {t('home.skipToContent')}
      </a>
      <header className="site-header noprint">
        <div className="cv-container site-header__bar">
          <span className="site-brand">
            <BrandMark className="site-brand__mark" />
            <span className="site-brand__name">{t('common.appName')}</span>
          </span>
          <div className="site-header__tools">
            <ThemeToggle />
            <LanguageSelector />
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="w-full flex-1">
        {children}
      </main>
      <footer className="border-t border-line bg-paper pb-[env(safe-area-inset-bottom,0px)] text-ui">
        <div className="cv-container flex flex-wrap items-center justify-between gap-x-6 py-2">
          <p className="m-0 text-ink-2">{t('careGuest.footer')}</p>
          <Link href={LEGAL_ROUTES.privacy} className="inline-flex min-h-11 items-center text-ink underline-offset-[0.2em] hover:underline">
            {t('footer.privacy')}
          </Link>
        </div>
      </footer>
    </>
  );
}
