'use client';

import { lazy, Suspense, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu, Search } from 'lucide-react';

const QuickNavigationDialog = lazy(() => import('./QuickNavigationDialog'));

interface QuickNavigationProps {
  communityOpen: boolean;
  communityMember?: boolean;
  showMenu?: boolean;
  createAccountHref?: string;
  onLogout?: () => void;
  onOpen?: () => void;
}

/** Les commandes restent visibles ; le contenu et le moteur de recherche ne sont chargés qu'à l'ouverture. */
export function QuickNavigation({ communityOpen, communityMember = false, showMenu = true, createAccountHref, onLogout, onOpen }: QuickNavigationProps) {
  const t = useTranslations();
  const [mode, setMode] = useState<'menu' | 'search' | null>(null);
  const [hasOpened, setHasOpened] = useState(false);
  const open = (next: 'menu' | 'search') => {
    onOpen?.();
    setHasOpened(true);
    setMode(next);
  };
  return (
    <div className="quick-navigation">
      {showMenu && (
        <button type="button" className="theme-toggle" aria-label={t('home.openMenu')} title={t('home.openMenu')}
          aria-haspopup="dialog" aria-expanded={mode === 'menu'} onClick={() => open('menu')}>
          <Menu size={20} aria-hidden="true" />
        </button>
      )}
      <button type="button" className="theme-toggle" aria-label={t('nav.quick.search')} title={t('nav.quick.search')}
        aria-haspopup="dialog" aria-expanded={mode === 'search'} onClick={() => open('search')}>
        <Search size={20} aria-hidden="true" />
      </button>
      {hasOpened && <Suspense fallback={<span className="sr-only" role="status">{t('common.loading')}</span>}>
        <QuickNavigationDialog mode={mode} onClose={() => setMode(null)} communityOpen={communityOpen}
          communityMember={communityMember} createAccountHref={createAccountHref} onLogout={onLogout} />
      </Suspense>}
    </div>
  );
}
