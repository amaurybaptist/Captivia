'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ACCOUNT_SWITCHED_EVENT, useAuth } from '@/contexts/AuthContext';
import { takeFlash, type Flash } from '@/lib/flash';
import { NoticeBand, noticeActionClasses } from '@/components/account/NoticeBand';
import { TermsNotice } from '@/components/account/TermsNotice';
import { RESEND_MESSAGES, useResendVerification } from '@/components/account/useResendVerification';

const TERMS_LATER_KEY = 'captivia.termsLaterAt';
/** « Plus tard » : l'information revient au bout d'une semaine. */
const TERMS_LATER_MS = 7 * 24 * 60 * 60 * 1000;

/** Pages qui montrent déjà l'état de l'adresse et le bouton de renvoi. */
const HANDLES_VERIFICATION = ['/verifier-email', '/confirmer-adresse', '/parametres/compte'];

function termsPostponed(now = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(TERMS_LATER_KEY));
    return at > 0 && now - at < TERMS_LATER_MS;
  } catch {
    return false;
  }
}

/** Message laissé par l'écran précédent (`lib/flash.ts`), lu à l'arrivée et retiré à la page suivante. */
function useFlash() {
  const pathname = usePathname();
  const locale = useLocale();
  const [shown, setShown] = useState<{ flash: Flash; page: string } | null>(null);
  const page = `${locale}${pathname}`;
  useEffect(() => {
    const next = takeFlash(pathname);
    // Quitter une page longue peut laisser le défilement en bas : le message est en haut.
    if (next && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- stockage de l'onglet, lu à chaque page
    setShown((current) => (next ? { flash: next, page } : current?.page === page ? current : null));
  }, [page, pathname]);
  return {
    flash: shown?.flash ?? null,
    show: (flash: Flash) => setShown({ flash, page }),
    clear: () => setShown(null),
  };
}

/** W2-04 — « confirmez votre adresse » ; rien si le profil ne le dit pas explicitement (anciens caches). */
function VerificationNotice({ onDismiss }: { onDismiss: () => void }) {
  const t = useTranslations('emailVerification');
  const { state, resend } = useResendVerification();
  const message = RESEND_MESSAGES[state];
  return (
    <NoticeBand
      tone="warn"
      actions={
        <>
          {state !== 'sent' && (
            <button type="button" onClick={resend} disabled={state === 'sending'} className={noticeActionClasses()}>
              {state === 'sending' ? t('bannerSending') : t('bannerResend')}
            </button>
          )}
          <button type="button" onClick={onDismiss} className={noticeActionClasses(true)}>
            {t('bannerDismiss')}
          </button>
        </>
      }
    >
      {message ? t(message) : t('bannerText')}
    </NoticeBand>
  );
}

/**
 * Bandeau du compte, en haut de chaque page : un seul à la fois, du plus immédiat au moins pressé.
 * Résultat d'une action, conditions mises à jour, adresse à confirmer. Le nom du fichier est gardé :
 * les trois habillages (app, compte, site) le montent déjà.
 */
export function EmailVerificationBanner() {
  const t = useTranslations();
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { flash, show, clear } = useFlash();
  const [dismissed, setDismissed] = useState(false);
  const [termsLater, setTermsLater] = useState(true);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- stockage du navigateur, absent au rendu serveur
    setTermsLater(termsPostponed());
  }, []);

  useEffect(() => {
    // Autre compte ouvert dans un autre onglet : la fiche affichée n'est peut-être pas la sienne.
    const onSwitch = () => router.push('/mes-animaux');
    window.addEventListener(ACCOUNT_SWITCHED_EVENT, onSwitch);
    return () => window.removeEventListener(ACCOUNT_SWITCHED_EVENT, onSwitch);
  }, [router]);

  if (flash) {
    return (
      <NoticeBand
        tone={flash.tone === 'info' ? 'info' : 'ok'}
        actions={
          <button type="button" onClick={clear} className={noticeActionClasses(true)}>
            {t('emailVerification.bannerDismiss')}
          </button>
        }
      >
        {t(flash.key, flash.values)}
      </NoticeBand>
    );
  }

  // Invité : ni conditions acceptées, ni adresse à confirmer.
  if (!user || user.isGuest) return null;

  if (user.termsOutdated === true && !termsLater) {
    const later = () => {
      try {
        localStorage.setItem(TERMS_LATER_KEY, String(Date.now()));
      } catch {
        // Stockage indisponible : l'information reviendra au prochain chargement.
      }
      setTermsLater(true);
    };
    return <TermsNotice onAccepted={() => show({ key: 'terms.accepted' })} onLater={later} />;
  }

  if (user.emailVerified !== false || dismissed) return null;
  if (HANDLES_VERIFICATION.some((page) => pathname?.startsWith(page))) return null;
  return <VerificationNotice onDismiss={() => setDismissed(true)} />;
}
