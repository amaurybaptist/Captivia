'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { communityProfilePath } from '@/lib/platform';
import { Card, cx } from '@/components/ui';
import { useCommunity } from './CommunityGate';
import { CommunityAvatar } from './primitives';

/** Règles en bref : trois repères numérotés, renvoi vers le texte complet. */
export function RulesDigest({ headingLevel = 2, className }: { headingLevel?: 2 | 3; className?: string }) {
  const t = useTranslations('community');
  const Heading = `h${headingLevel}` as const;
  return (
    <Card tone="sunken" padding="md" className={cx('grid gap-3', className)}>
      <Heading className="m-0 font-display text-h4 font-semibold text-ink">{t('aside.rulesTitle')}</Heading>
      <ol className="m-0 grid list-none gap-3 p-0">
        {(['one', 'two', 'three'] as const).map((key, index) => (
          <li key={key} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2 text-ui text-ink-2">
            <span aria-hidden="true" className="font-mono text-meta text-ink">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span>{t(`aside.rule.${key}`)}</span>
          </li>
        ))}
      </ol>
      <Link href="/communaute/regles" className="inline-flex min-h-11 items-center justify-self-start text-ui font-medium text-accent-text underline underline-offset-2">
        {t('aside.rulesLink')}
      </Link>
    </Card>
  );
}

/** Pages personnelles que la navigation ne montre pas (`CommunityNav`) : un seul bloc par écran. */
export function PersonalLinks({ links, className }: { links: { href: string; label: ReactNode }[]; className?: string }) {
  const t = useTranslations('community');
  return (
    <nav aria-label={t('aside.linksLabel')} className={className}>
      <ul className="m-0 grid list-none divide-y divide-line rounded-card border border-line bg-surface p-0">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-ui text-ink no-underline transition-colors hover:bg-sunken hover:text-accent-text"
            >
              {link.label}
              <ChevronRight size={16} aria-hidden="true" className="text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Colonne latérale du fil : profil et pages personnelles sur grand écran ; sur téléphone, où
 * l'onglet « Profil » les réunit, il ne reste sous le fil que les règles en bref.
 */
export default function CommunityAside({ className }: { className?: string }) {
  const t = useTranslations('community');
  const { me, isGuest } = useCommunity();
  const profile = me.profile;

  return (
    <aside className={cx('grid content-start gap-4', className)} aria-label={t('aside.label')}>
      {profile ? (
        <Card padding="md" className="hidden lg:block">
          <div className="flex items-center gap-3">
            <CommunityAvatar url={profile.avatarUrl} size={48} />
            <div className="grid min-w-0 gap-0.5">
              <p className="m-0 truncate font-display text-h4 font-semibold text-ink">@{profile.handle}</p>
              <Link href={communityProfilePath(profile.handle)} className="cv-hit justify-self-start text-ui text-accent-text underline underline-offset-2">
                {t('aside.seePublicProfile')}
              </Link>
            </div>
          </div>
        </Card>
      ) : null}
      <RulesDigest />
      {isGuest ? null : (
        <PersonalLinks
          className="hidden lg:block"
          links={[
            { href: '/communaute/blocages', label: t('aside.blocks') },
            { href: '/communaute/decisions', label: t('aside.decisions') },
          ]}
        />
      )}
    </aside>
  );
}
