'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError } from '@/lib/api';
import { IS_MOBILE_BUILD } from '@/lib/platform';
import { TERMS_VERSION } from '@/lib/terms';
import { NewTabPageLink } from '@/components/NewTabPageLink';
import { NoticeBand, noticeActionClasses } from './NoticeBand';

const link = (href: string) => {
  const TermsLink = (chunks: React.ReactNode) => (
    <NewTabPageLink href={href} className="font-medium text-accent-text underline underline-offset-2">
      {chunks}
    </NewTabPageLink>
  );
  return TermsLink;
};

/**
 * W2-03 — les conditions ont changé depuis la dernière acceptation. Rien n'est bloqué : la personne lit
 * et accepte quand elle veut.
 */
export function TermsNotice({ onAccepted, onLater }: { onAccepted: () => void; onLater: () => void }) {
  const t = useTranslations('terms');
  const { token, saveUser } = useAuth();
  const [state, setState] = useState<'idle' | 'saving' | 'error' | 'outdatedPage'>('idle');

  const accept = async () => {
    if (!token) return;
    setState('saving');
    try {
      const profile = await api.acceptTerms(token, TERMS_VERSION);
      saveUser(profile);
      onAccepted();
    } catch (err) {
      // L'API connaît une version plus récente que cette page : on n'accepte pas un texte non affiché.
      setState(err instanceof ApiError && err.code === 'TERMS_VERSION_MISMATCH' ? 'outdatedPage' : 'error');
    }
  };

  return (
    <NoticeBand
      tone="info"
      actions={
        <>
          {state === 'outdatedPage' ? (
            // L'app embarque ses textes : la recharger afficherait les mêmes.
            IS_MOBILE_BUILD ? null : (
              <button type="button" onClick={() => window.location.reload()} className={noticeActionClasses()}>
                {t('reload')}
              </button>
            )
          ) : (
            <button type="button" onClick={accept} disabled={state === 'saving'} className={noticeActionClasses()}>
              {t('accept')}
            </button>
          )}
          <button type="button" onClick={onLater} className={noticeActionClasses(true)}>
            {t('later')}
          </button>
        </>
      }
    >
      {state === 'outdatedPage'
        ? t(IS_MOBILE_BUILD ? 'outdatedApp' : 'outdatedPage')
        : state === 'error'
          ? t('error')
          : t.rich('text', { terms: link('/cgu'), privacy: link('/confidentialite') })}
    </NoticeBand>
  );
}

export default TermsNotice;
