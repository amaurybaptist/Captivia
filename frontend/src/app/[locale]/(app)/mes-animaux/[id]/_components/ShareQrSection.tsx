'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [failed, setFailed] = useState({ notice: false, link: false });
  const [attempt, setAttempt] = useState(0);
  const animalId = animal.id;

  // Un jeton renouvelé ne relit rien : la relecture effacerait une saisie ou une publication en cours.
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  const signedIn = token !== null;
  /** Avance à chaque écriture : une lecture partie avant ne remplace jamais ce qui vient d'être enregistré. */
  const writes = useRef(0);

  const readNotice = useCallback(async () => {
    const from = writes.current;
    const next = await api.getLostNotice(animalId, tokenRef.current as string);
    if (from === writes.current) setNotice(next);
  }, [animalId]);
  const readLink = useCallback(async () => {
    const from = writes.current;
    const next = await api.getAnimalPublicLink(animalId, tokenRef.current as string, locale);
    if (from === writes.current) setLink(next);
  }, [animalId, locale]);

  useEffect(() => {
    if (!signedIn || guest) return;
    // Séparées : l'avis reste utilisable quand seule la page permanente ne répond pas.
    readNotice().catch(() => setFailed((current) => ({ ...current, notice: true })));
    readLink().catch(() => setFailed((current) => ({ ...current, link: true })));
    return () => {
      writes.current += 1;
    };
  }, [readNotice, readLink, signedIn, guest, attempt]);

  // L'avis et la page permanente partagent le même lien : changer l'un relit l'autre.
  const onNoticeChange = useCallback(
    (next: LostNoticeState) => {
      writes.current += 1;
      setNotice(next);
      readLink().catch(() => setFailed((current) => ({ ...current, link: true })));
    },
    [readLink],
  );
  const onLinkChange = useCallback(
    (next: PublicLinkState) => {
      writes.current += 1;
      setLink(next);
      readNotice().catch(() => setFailed((current) => ({ ...current, notice: true })));
    },
    [readNotice],
  );

  if (guest) {
    return (
      <Card as="section" id="avis" title={t('lostNotice.title')} titleId="lost-notice-title" className="scroll-mt-20">
        <GuestFeatureNote>{t('lostNotice.guest', { name: animal.name })}</GuestFeatureNote>
      </Card>
    );
  }

  const pending = (key: 'notice' | 'link') => {
    const lost = key === 'notice';
    return (
      <Card
        key={lost ? 'avis' : 'page'}
        as="section"
        id={lost ? 'avis' : 'partage'}
        title={t(lost ? 'lostNotice.title' : 'publicLink.title')}
        titleId={lost ? 'lost-notice-title' : 'share-title'}
        className="scroll-mt-20"
      >
        {failed[key] ? (
          <Alert
            stacked
            severity="warning"
            title={t(lost ? 'lostNotice.loadError' : 'publicLink.loadError')}
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFailed({ notice: false, link: false });
                  setAttempt((n) => n + 1);
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        ) : (
          <SkeletonGroup label={t('common.loading')} className="grid gap-4">
            <SkeletonText lines={3} />
            <Skeleton shape="block" height={44} />
          </SkeletonGroup>
        )}
      </Card>
    );
  };

  const isPremium = user?.isPremium === true;
  const lostCard =
    token && notice ? <LostNoticeCard key="avis" animal={animal} token={token} notice={notice} accountEmail={user?.email} onChange={onNoticeChange} /> : pending('notice');
  const pageCard = token && link ? <PublicPageCard key="page" animal={animal} token={token} link={link} isPremium={isPremium} onChange={onLinkChange} /> : pending('link');

  return <>{!notice || notice.active || notice.lapsed || !isPremium ? [lostCard, pageCard] : [pageCard, lostCard]}</>;
}
