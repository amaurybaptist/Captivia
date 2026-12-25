'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Card, SectionHeader } from '@/components/ui';
import { CommunityPage } from '@/components/community/CommunityGate';
import { BackLink, useCommunityAvailability } from '@/components/community/primitives';
import { COMMUNITY_RULES_TEXT_VERSION, formatRulesVersion } from '@/lib/community';

const RULES = ['kind', 'animals', 'health', 'trade', 'privacy', 'spam', 'honest'] as const;
const PROCESS = ['report', 'messages', 'decision', 'appeal'] as const;

/**
 * Règles de la communauté, versionnées (`COMMUNITY_RULES_TEXT_VERSION`) : lisibles sans compte, avant
 * l'activation du profil. Une nouvelle version doit être acceptée pour continuer à publier.
 */
export default function CommunityRulesPage() {
  const t = useTranslations('community');
  const locale = useLocale();
  // Volet fermé : les règles se lisent déjà, mais il n'y a pas encore de fil où revenir.
  const closed = useCommunityAvailability() !== 'available';
  return (
    <CommunityPage narrow>
      <BackLink href="/communaute">{t(closed ? 'rules.backToCommunity' : 'post.backToFeed')}</BackLink>
      <SectionHeader
        title={t('rules.title')}
        marginNote={formatRulesVersion(COMMUNITY_RULES_TEXT_VERSION, locale)}
        marginLabel={t('rules.versionLabel')}
        description={t('rules.lead')}
      />
      <ol className="m-0 grid list-none gap-5 p-0">
        {RULES.map((key, index) => (
          <li key={key} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
            <span aria-hidden="true" className="pt-1 font-mono text-meta text-ink-2">
              {String(index + 1).padStart(2, '0')}
            </span>
            <div className="grid gap-1">
              <h2 className="m-0 font-display text-h4 font-semibold text-ink">{t(`rules.items.${key}.title`)}</h2>
              <p className="m-0 max-w-prose text-body text-ink-2">{t(`rules.items.${key}.body`)}</p>
            </div>
          </li>
        ))}
      </ol>
      <section className="grid gap-2" aria-labelledby="ordre">
        <h2 id="ordre" className="m-0 font-display text-h3 font-semibold text-ink">
          {t('rules.orderTitle')}
        </h2>
        <p className="m-0 max-w-prose text-body text-ink-2">{t('rules.orderBody')}</p>
        <p className="m-0 max-w-prose text-body text-ink-2">{t('rules.orderSuggestions')}</p>
      </section>
      <Card as="section" tone="sunken" title={t('rules.processTitle')} titleId="moderation">
        <ol className="m-0 grid list-none gap-3 p-0 text-body text-ink-2">
          {PROCESS.map((key, index) => (
            <li key={key} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
              <span aria-hidden="true" className="pt-1 font-mono text-meta">
                {String(index + 1).padStart(2, '0')}
              </span>
              <span className="max-w-prose">{t(`rules.process.${key}`)}</span>
            </li>
          ))}
        </ol>
      </Card>
    </CommunityPage>
  );
}
