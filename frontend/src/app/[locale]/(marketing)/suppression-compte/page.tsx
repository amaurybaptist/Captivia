'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { SectionHeader, buttonClasses } from '@/components/ui';
import { NumberedSection } from '@/content/legal/ui';
import { LEGAL, contactMailto } from '@/lib/legal';

/**
 * Page publique (sans authentification) expliquant comment supprimer son compte.
 * Exigée par Google Play (URL de suppression de compte dans la fiche Data safety).
 */
export default function SuppressionComptePage() {
  const t = useTranslations('account');
  const tAuth = useTranslations('auth');
  const subject = t('emailSubject');
  const base = contactMailto();
  const mailto = base ? `${base}?subject=${encodeURIComponent(subject)}` : null;
  const linkClass = 'font-medium text-accent-text underline decoration-1 underline-offset-[0.18em] transition-colors hover:text-ink';

  return (
    <div className="cv-container py-8 sm:py-12">
      <div className="grid lg:grid-cols-12">
        <article className="min-w-0 break-words lg:col-span-8">
          <SectionHeader title={t('publicTitle')} description={t('publicIntro')} />

          <div className="mt-10 grid gap-10 text-body leading-relaxed text-ink">
            <NumberedSection id="delete-in-app" index={1} title={t('inAppTitle')}>
              <ol className="m-0 grid list-none gap-0 border-t border-line p-0">
                {[1, 2, 3, 4].map((n) => (
                  <li key={n} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2 border-b border-line py-2">
                    <span className="font-mono text-meta leading-7 text-ink-2">{n}.</span>
                    <span>{t(`inAppStep${n}`)}</span>
                  </li>
                ))}
              </ol>
              <p className="m-0 mt-2">
                <Link href="/parametres/compte" className={buttonClasses({ variant: 'secondary' })}>
                  {t('sectionTitle')}
                </Link>
              </p>
            </NumberedSection>

            <NumberedSection id="delete-without-access" index={2} title={t('emailTitle')}>
              <p className="m-0 max-w-prose">{t('recoverBody')}</p>
              <p className="m-0 mt-2">
                <Link href="/forgot-password" className={buttonClasses({ variant: 'secondary' })}>
                  {tAuth('forgotPassword')}
                </Link>
              </p>
              {/* Tant que l'adresse de contact n'est pas connue, on n'annonce pas un e-mail impossible. */}
              {mailto ? (
                <>
                  <p className="m-0 max-w-prose">{t('emailBody', { email: LEGAL.contactEmail, subject })}</p>
                  <p className="m-0">
                    <a href={mailto} className={linkClass}>
                      {LEGAL.contactEmail}
                    </a>
                  </p>
                </>
              ) : null}
            </NumberedSection>

            <NumberedSection id="delete-what" index={3} title={t('whatTitle')}>
              <ul className="m-0 grid max-w-prose list-disc gap-2 pl-5 marker:text-ink-3">
                <li>{t('whatItem1')}</li>
                <li>{t('whatItem2')}</li>
                <li>{t('whatItem3')}</li>
                <li>{t('whatItem4')}</li>
              </ul>
            </NumberedSection>

            <NumberedSection id="delete-subscription" index={4} title={t('subscriptionInfoTitle')}>
              <p className="m-0 max-w-prose">{t('subscriptionInfoBody')}</p>
            </NumberedSection>

            <NumberedSection id="delete-guest" index={5} title={t('guestInfoTitle')}>
              <p className="m-0 max-w-prose">{t('guestInfoBody')}</p>
            </NumberedSection>

            <NumberedSection id="delete-backups" index={6} title={t('backupTitle')}>
              <p className="m-0 max-w-prose">{t('backupBody')}</p>
            </NumberedSection>

            <NumberedSection id="delete-export" index={7} title={t('exportInfoTitle')}>
              <p className="m-0 max-w-prose">{t('exportInfoBody')}</p>
            </NumberedSection>
          </div>
        </article>
      </div>
    </div>
  );
}
