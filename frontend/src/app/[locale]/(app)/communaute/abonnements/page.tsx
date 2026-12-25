'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { SectionHeader } from '@/components/ui';
import CommunityGate, { CommunityNotice, CommunityPage, useCommunity } from '@/components/community/CommunityGate';
import { Discover, MemberList, NothingYet, TopicList } from '@/components/community/People';
import Segments from '@/components/community/Segments';
import { BackLink } from '@/components/community/primitives';
import { communityApi } from '@/lib/community';

const VIEWS = ['following', 'topics', 'followers'] as const;
type View = (typeof VIEWS)[number];
const SLUGS: Record<View, string> = { following: 'membres', topics: 'themes', followers: 'abonnes' };
const viewFromSlug = (slug: string | null): View => VIEWS.find((view) => SLUGS[view] === slug) ?? 'following';

function FollowingView() {
  const t = useTranslations('community');
  const { token, isGuest, me } = useCommunity();
  const slug = useSearchParams().get('vue');
  const [opened, setOpened] = useState({ slug, view: viewFromSlug(slug) });
  if (opened.slug !== slug) setOpened({ slug, view: viewFromSlug(slug) });
  const { view } = opened;
  const open = (next: View) => {
    setOpened({ slug, view: next });
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${next === 'following' ? '' : `?vue=${SLUGS[next]}`}`);
  };

  if (isGuest) return <CommunityNotice errorKey="guest" severity="info" />;
  if (!me.profile) return <CommunityNotice errorKey="profileRequired" severity="info" />;
  return (
    <>
      <Segments label={t('people.viewLabel')} options={VIEWS.map((value) => ({ value, label: t(`people.view.${value}`) }))} value={view} onChange={open} />
      {view === 'following' ? (
        <MemberList
          listKey="following"
          fetchPage={(cursor) => communityApi.following(token, cursor)}
          label={t('people.view.following')}
          empty={
            <>
              <NothingYet title={t('people.noFollowingTitle')} body={t('people.noFollowingBody')} />
              <Discover />
            </>
          }
        />
      ) : view === 'topics' ? (
        <TopicList
          listKey="my-topics"
          load={() => communityApi.myTopics(token)}
          label={t('people.view.topics')}
          empty={
            <>
              <NothingYet title={t('people.noTopicsTitle')} body={t('people.noTopicsBody')} />
              <Discover />
            </>
          }
        />
      ) : (
        <>
          <MemberList
            listKey="followers"
            fetchPage={(cursor) => communityApi.followers(token, cursor)}
            label={t('people.view.followers')}
            empty={<NothingYet title={t('people.noFollowersTitle')} body={t('people.noFollowersBody')} />}
            onRemove={(handle) => communityApi.removeFollower(token, handle)}
          />
          <p className="m-0 text-meta text-ink-2">{t('people.followersNote')}</p>
        </>
      )}
    </>
  );
}

/** Membres et thèmes que je suis, et mes abonnés. Ces listes ne sont montrées à personne d'autre. */
export default function CommunityFollowingPage() {
  const t = useTranslations('community');
  return (
    <CommunityGate>
      <CommunityPage narrow>
        <BackLink href="/communaute/profil">{t('profile.back')}</BackLink>
        <SectionHeader title={t('people.title')} description={t('people.lead')} />
        <Suspense fallback={null}>
          <FollowingView />
        </Suspense>
      </CommunityPage>
    </CommunityGate>
  );
}
