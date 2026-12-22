import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import ExternalLink from '@/components/ui/ExternalLink';
import { SectionHeader } from '@/components/ui';
import { NumberedSection } from '@/content/legal/ui';
import { LEGAL, LEGAL_ROUTES, contactMailto } from '@/lib/legal';
import { seoPageMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

/** Dernière relecture de cette page (ISO) : à changer avec son contenu. */
const REVIEWED = '2026-12-22';

const WCAG_URL = 'https://www.w3.org/TR/WCAG22/';

const linkClass = 'font-medium text-accent-text underline decoration-1 underline-offset-[0.18em] transition-colors hover:text-ink';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({
    locale,
    path: LEGAL_ROUTES.accessibility,
    titleKey: 'accessibilityTitle',
    descriptionKey: 'accessibilityDescription',
  });
}

/**
 * Déclaration d'accessibilité : niveau visé, vérifications, limites connues. Aucune conformité
 * annoncée tant qu'aucun audit complet n'existe. Le contact n'apparaît que s'il est renseigné
 * (`LEGAL.contactEmail`) : une adresse à compléter n'aiderait personne.
 */
export default async function AccessibilityPage({ params }: Props) {
  const { locale } = await params;
  const [t, tl] = await Promise.all([
    getTranslations({ locale, namespace: 'accessibility' }),
    getTranslations({ locale, namespace: 'legal' }),
  ]);
  const mailto = contactMailto();
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${REVIEWED}T00:00:00Z`));
  const list = (items: string[]) => (
    <ul className="m-0 grid max-w-prose list-disc gap-2 pl-5 marker:text-ink-3">
      {items.map((key) => (
        <li key={key}>{t(key)}</li>
      ))}
    </ul>
  );

  return (
    <div className="cv-container py-8 sm:py-12">
      <div className="grid lg:grid-cols-12">
        <article className="min-w-0 break-words lg:col-span-8">
          <SectionHeader title={t('title')} description={t('lead')} />

          <div className="mt-10 grid gap-10 text-body leading-relaxed text-ink">
            <NumberedSection id="level" index={1} title={t('levelTitle')}>
              <p className="m-0 max-w-prose">
                {t.rich('levelBody', {
                  link: (chunks: ReactNode) => (
                    <ExternalLink href={WCAG_URL} className={linkClass}>
                      {chunks}
                    </ExternalLink>
                  ),
                })}
              </p>
            </NumberedSection>

            <NumberedSection id="checks" index={2} title={t('checksTitle')}>
              {list(['checksAutomated', 'checksKeyboard', 'checksColour', 'checksMotion'])}
            </NumberedSection>

            <NumberedSection id="limits" index={3} title={t('limitsTitle')}>
              {list(['limitsScene', 'limitsReaders', 'limitsPhotos', 'limitsLegal'])}
            </NumberedSection>

            {mailto ? (
              <NumberedSection id="contact" index={4} title={t('contactTitle')}>
                <p className="m-0 max-w-prose">
                  {t.rich('contactBody', {
                    email: LEGAL.contactEmail,
                    link: (chunks: ReactNode) => (
                      <a href={mailto} className={linkClass}>
                        {chunks}
                      </a>
                    ),
                  })}
                </p>
              </NumberedSection>
            ) : null}
          </div>

          <p className="m-0 mt-10 border-t border-line pt-4 text-ui text-ink-2">{tl('lastUpdated', { date: updated })}</p>
        </article>
      </div>
    </div>
  );
}
