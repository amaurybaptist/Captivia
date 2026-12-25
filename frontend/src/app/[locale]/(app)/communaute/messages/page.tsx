'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { SectionHeader } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, EligibilityNotice, useCommunity } from '@/components/community/CommunityGate';
import CommunityNav, { CountPill } from '@/components/community/CommunityNav';
import ConversationList from '@/components/community/ConversationList';
import ConversationView from '@/components/community/ConversationView';
import Segments from '@/components/community/Segments';
import { useCommunityStatus } from '@/components/community/communityStatus';
import { BackLink } from '@/components/community/primitives';
import type { MessageBox } from '@/lib/community';

const BOXES: readonly MessageBox[] = ['inbox', 'requests'];
/** Demandes dans l'adresse : `?boite=demandes`. */
const REQUESTS_SLUG = 'demandes';

function MessagesView() {
  const t = useTranslations('community');
  const { me, isGuest } = useCommunity();
  const { requests } = useCommunityStatus();
  const params = useSearchParams();
  // App mobile (export statique) : la conversation s'ouvre ici, `?handle=<pseudo>` (src/lib/platform.ts).
  const handle = params.get('handle');
  const slug = params.get('boite');
  const [opened, setOpened] = useState({ slug, box: (slug === REQUESTS_SLUG ? 'requests' : 'inbox') as MessageBox });
  if (opened.slug !== slug) setOpened({ slug, box: slug === REQUESTS_SLUG ? 'requests' : 'inbox' });

  if (handle && me.profile) {
    return (
      <CommunityPage narrow>
        <BackLink href="/communaute/messages">{t('messages.back')}</BackLink>
        <ConversationView key={handle} handle={handle} />
      </CommunityPage>
    );
  }
  const open = (box: MessageBox) => {
    setOpened({ slug, box });
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${box === 'requests' ? `?boite=${REQUESTS_SLUG}` : ''}`);
  };
  return (
    <CommunityPage narrow>
      <SectionHeader title={t('messages.title')} description={t('messages.lead')} />
      <CommunityNav current="messages" />
      {isGuest ? (
        <CommunityNotice errorKey="guest" severity="info" />
      ) : !me.profile ? (
        <EligibilityNotice />
      ) : (
        <>
          <Segments label={t('messages.boxLabel')} options={BOXES.map((value) => ({
              value,
              label: (
                <>
                  {t(`messages.box.${value}`)}
                  {value === 'requests' ? <CountPill count={requests} label={t('messages.requestsWaiting', { count: requests })} /> : null}
                </>
              ),
            }))} value={opened.box} onChange={open} />
          <ConversationList key={opened.box} box={opened.box} />
          <p className="m-0 text-meta text-ink-2">
            {t('messages.privacyAll')}{' '}
            <Link href="/communaute/profil#messages" className="text-accent-text underline underline-offset-2">
              {t('messages.settings')}
            </Link>
          </p>
        </>
      )}
    </CommunityPage>
  );
}

/** Messages privés : mes conversations et les demandes à accepter. */
export default function CommunityMessagesPage() {
  return (
    <CommunityGate>
      <Suspense fallback={null}>
        <MessagesView />
      </Suspense>
    </CommunityGate>
  );
}
