'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import CommunityGate, { CommunityPage, EligibilityNotice, useCommunity } from '@/components/community/CommunityGate';
import ConversationView from '@/components/community/ConversationView';
import { BackLink } from '@/components/community/primitives';

function Page({ handle }: { handle: string }) {
  const t = useTranslations('community');
  const { me } = useCommunity();
  return (
    <CommunityPage narrow>
      <BackLink href="/communaute/messages">{t('messages.back')}</BackLink>
      {me.profile ? <ConversationView key={handle} handle={handle} /> : <EligibilityNotice />}
    </CommunityPage>
  );
}

/** Conversation privée avec un membre. App mobile : `/communaute/messages?handle=<pseudo>`. */
export default function CommunityConversationPage({ params }: { params: Promise<{ locale: string; handle: string }> }) {
  const { handle } = use(params);
  let decoded = handle;
  try {
    decoded = decodeURIComponent(handle);
  } catch {
    // pseudo mal encodé : utilisé tel quel (l'API répondra 404)
  }
  return (
    <CommunityGate>
      <Page handle={decoded} />
    </CommunityGate>
  );
}
