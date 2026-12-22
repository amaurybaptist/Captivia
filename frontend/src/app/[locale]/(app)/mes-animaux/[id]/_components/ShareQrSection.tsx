'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/contexts/AuthContext';
import { api, type Animal, type LostNoticeState, type PublicLinkState } from '@/lib/api';
import { isGuestUser } from '@/lib/guest';
import { GuestFeatureNote } from '@/components/guest/GuestFeatureNote';
import { LostNoticeCard } from '@/components/animal-share/LostNoticeCard';
import { PublicPageCard } from '@/components/animal-share/PublicPageCard';
import { Alert, Button, Card, Skeleton, SkeletonGroup, SkeletonText } from '@/components/ui';

interface Props {
  animal: Animal;
  token: string | null;
  locale: string;
}

/**
 * Partage d'un animal : l'avis de recherche (tout compte) et la page publique permanente avec son QR
 * code (Premium). L'avis passe devant quand il est en cours, et tant que la page permanente est verrouillée.
 */
export default function ShareQrSection({ animal, token, locale }: Props) {
  const t = useTranslations();
  const { user } = useAuth();
  const guest = isGuestUser(user);
  const [notice, setNotice] = useState<LostNoticeState | null>(null);
  const [link, setLink] = useState<PublicLinkState | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const animalId = animal.id;

  useEffect(() => {
    if (!token || guest) return;
    let cancelled = false;
    Promise.all([api.getLostNotice(animalId, token, locale), api.getAnimalPublicLink(animalId, token, locale)])
      .then(([noticeState, linkState]) => {
        if (cancelled) return;
        setNotice(noticeState);
        setLink(linkState);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [animalId, token, locale, guest, attempt]);

  // L'avis et la page permanente partagent le même lien : changer l'un relit l'autre.
  const onNoticeChange = useCallback(
    (next: LostNoticeState) => {
      setNotice(next);
      if (!token) return;
      api.getAnimalPublicLink(animalId, token, locale).then(setLink, () => undefined);
    },
    [animalId, token, locale],
  );
  const onLinkChange = useCallback(
    (next: PublicLinkState) => {
      setLink(next);
      if (!token) return;
      api.getLostNotice(animalId, token, locale).then(setNotice, () => undefined);
    },
    [animalId, token, locale],
  );

  if (guest) {
    return (
      <Card as="section" id="avis" title={t('lostNotice.title')} titleId="lost-notice-title" className="scroll-mt-20">
        <GuestFeatureNote>{t('lostNotice.guest', { name: animal.name })}</GuestFeatureNote>
      </Card>
    );
  }

  if (failed) {
    return (
      <Card as="section" id="partage" title={t('publicLink.title')} titleId="share-title" className="scroll-mt-20">
        <Alert
          severity="warning"
          title={t('publicLink.loadError')}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      </Card>
    );
  }

  if (!token || !notice || !link) {
    return (
      <Card as="section" id="partage" title={t('publicLink.title')} titleId="share-title" className="scroll-mt-20">
        <SkeletonGroup label={t('common.loading')} className="grid gap-4">
          <SkeletonText lines={3} />
          <Skeleton shape="block" height={44} />
        </SkeletonGroup>
      </Card>
    );
  }

  const lostCard = <LostNoticeCard key="avis" animal={animal} token={token} notice={notice} accountEmail={user?.email} onChange={onNoticeChange} />;
  const isPremium = user?.isPremium === true;
  const pageCard = <PublicPageCard key="page" animal={animal} token={token} link={link} isPremium={isPremium} onChange={onLinkChange} />;

  return <>{notice.active || !isPremium ? [lostCard, pageCard] : [pageCard, lostCard]}</>;
}
