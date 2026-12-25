'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cx } from '@/components/ui';
import { useCommunity } from './CommunityGate';
import { feedPath, forgetFeed } from './communityMemory';
import { useCommunityStatus } from './communityStatus';
import { BackLink } from './primitives';

export type CommunitySection = 'feed' | 'messages' | 'activity' | 'profile' | 'moderation';

/** Nombre en attente : chiffre visible, phrase complète pour les lecteurs d'écran. */
export function CountPill({ count, label, active = true }: { count: number; label: string; active?: boolean }) {
  if (count <= 0) return null;
  return (
    <span
      className={cx(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-meta leading-none',
        active ? 'bg-accent text-on-accent' : 'bg-sunken text-ink',
      )}
    >
      <span aria-hidden="true">{count > 99 ? '99+' : count}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Retour au fil quitté, avec ses filtres. */
export function FeedBackLink({ children }: { children: ReactNode }) {
  const { userId } = useCommunity();
  const [href] = useState(() => feedPath(userId));
  return <BackLink href={href}>{children}</BackLink>;
}

/**
 * Les pages du volet, en tête de chacune : fil, messages, activité, profil et, pour l'équipe, modération.
 * Un invité ne lit que le fil : rien à relier.
 */
export default function CommunityNav({ current }: { current: CommunitySection }) {
  const t = useTranslations('community.nav');
  const { isGuest } = useCommunity();
  const { unread, messages, isOperator, pending } = useCommunityStatus();
  // Une autre page du volet, et non une publication lue en passant : le fil se relira du début.
  useEffect(() => {
    if (current !== 'feed') forgetFeed();
  }, [current]);
  // Petit écran : les onglets défilent dans leur ligne ; celui de la page est toujours visible.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = list.current;
    const item = row?.querySelector('[aria-current]')?.parentElement;
    if (row && item) row.scrollLeft = Math.max(0, item.offsetLeft + item.offsetWidth - row.clientWidth);
  }, [current, isOperator, messages, unread, pending]);
  if (isGuest) return null;

  const items: { key: CommunitySection; href: string; count?: number; label?: string }[] = [
    { key: 'feed', href: '/communaute' },
    { key: 'messages', href: '/communaute/messages', count: messages, label: t('unreadMessages', { count: messages }) },
    { key: 'activity', href: '/communaute/activite', count: unread, label: t('unread', { count: unread }) },
    { key: 'profile', href: '/communaute/profil' },
    ...(isOperator ? [{ key: 'moderation' as const, href: '/communaute/moderation', count: pending, label: t('pending', { count: pending }) }] : []),
  ];

  return (
    <nav aria-label={t('label')} className="-mt-2 min-w-0 border-b border-line">
      {/* `relative` : les textes pour lecteurs d'écran restent dans la ligne qui défile. */}
      <ul ref={list} className="relative m-0 flex list-none gap-x-1 overflow-x-auto p-0">
        {items.map((item) => (
          <li key={item.key} className="shrink-0">
            <Link
              href={item.href}
              aria-current={item.key === current ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-11 items-center gap-1.5 border-b-2 px-2.5 text-ui font-medium no-underline transition-colors sm:px-3',
                item.key === current ? 'border-accent text-ink' : 'border-transparent text-ink-2 hover:text-ink',
              )}
            >
              {t(item.key)}
              {item.count ? <CountPill count={item.count} label={item.label ?? ''} /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
