'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Printer, Share2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Link, useRouter } from '@/i18n/navigation';
import { api, type PublicAnimalProfile } from '@/lib/api';
import { buildCarnetHtml } from '@/lib/carnet-share';
import { saveOrShareFile } from '@/lib/save-file';
import { animalDetailPath, animalPosterPath, useIsNative } from '@/lib/platform';
import { loginHref } from '@/lib/return-path';
import { Alert, Button, EmptyState, SectionHeader, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { LabelSheet, PosterSheet } from './PosterSheets';
import { POSTER_CSS } from './poster-styles';

interface Content {
  name: string;
  url: string | null;
  /** Ce que la page publique montre en ce moment ; absent si aucun avis n'est en cours. */
  profile: PublicAnimalProfile | null;
  /** Avis gardé en brouillon après 90 jours sans réponse. */
  lapsed: boolean;
  /** La page permanente (Premium) est en ligne : son QR code peut être porté toute l'année. */
  permanent: boolean;
}

/** Affiche « perdu » et étiquette de médaille, à imprimer (ou à partager depuis l'app). */
export default function PosterView({ id }: { id: string }) {
  const t = useTranslations('poster');
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { user, token, isLoading } = useAuth();
  const label = useSearchParams().get('modele') === 'etiquette';
  const native = useIsNative();
  const [content, setContent] = useState<Content | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [strips, setStrips] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  const isPremium = user?.isPremium === true;

  useEffect(() => {
    if (!isLoading && !token) router.push(loginHref());
  }, [isLoading, token, router]);

  useEffect(() => {
    if (isLoading || !token || !id) return;
    let cancelled = false;
    void (async () => {
      try {
        const [animal, notice, link] = await Promise.all([
          api.getAnimal(id, token) as Promise<{ name: string }>,
          api.getLostNotice(id, token),
          api.getAnimalPublicLink(id, token, locale),
        ]);
        // L'affiche reprend la page publique elle-même : rien de plus que ce que le propriétaire a publié.
        const profile = notice.active && notice.slug ? await api.getPublicAnimal(notice.slug) : null;
        if (!cancelled) setContent({ name: animal.name, url: notice.url ?? link.url, profile, lapsed: notice.lapsed, permanent: link.enabled && isPremium });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, token, isLoading, isPremium, locale, attempt]);

  const share = async () => {
    const sheet = sheetRef.current;
    if (!sheet || !content) return;
    const title = t('title', { name: content.name });
    setSharing(true);
    setShareError(false);
    try {
      const html = buildCarnetHtml({ lang: locale, title, css: POSTER_CSS, bodyHtml: `<div class="poster-page">${sheet.outerHTML}</div>` });
      await saveOrShareFile(new Blob([html], { type: 'text/html;charset=utf-8' }), label ? 'etiquette.html' : 'affiche.html', title);
    } catch {
      setShareError(true);
    } finally {
      setSharing(false);
    }
  };

  const back = (
    <Link href={animalDetailPath(id)} className={buttonClasses({ variant: 'quiet', className: '-ml-4 justify-self-start' })}>
      {t('back')}
    </Link>
  );

  if (failed) {
    return (
      <div className="cv-container grid gap-6 py-6 sm:py-8">
        <EmptyState
          size="page"
          headingLevel={1}
          title={tAll('animalPublic.errorTitle')}
          benefit={t('loadError')}
          action={
            <Button
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              {tAll('common.retry')}
            </Button>
          }
        />
        {back}
      </div>
    );
  }

  if (!content) {
    return (
      <div className="cv-container py-6 sm:py-8">
        <SkeletonGroup label={t('loading')} className="mx-auto grid max-w-3xl gap-6">
          <Skeleton width="60%" height={40} />
          <Skeleton shape="block" height={44} />
          <Skeleton shape="block" className="aspect-[210/297] w-full" />
        </SkeletonGroup>
      </div>
    );
  }

  const { url, profile } = content;
  const lost = profile?.lost;
  const sheet: ReactNode = label
    ? content.permanent && url && <LabelSheet ref={sheetRef} name={content.name} url={url} />
    : profile && lost && url && <PosterSheet ref={sheetRef} profile={profile} lost={lost} url={url} strips={strips} />;

  return (
    <div className="poster-frame cv-container grid gap-6 py-6 pb-32 sm:py-8 lg:pb-8">
      <style>{POSTER_CSS}</style>
      <div className="noprint mx-auto grid w-full max-w-3xl gap-5">
        {back}
        <SectionHeader title={<span className="wrap-anywhere">{t('title', { name: content.name })}</span>} />
        <nav aria-label={t('modeLegend')} className="grid gap-2 min-[26rem]:flex">
          {(['affiche', 'etiquette'] as const).map((model) => {
            const current = (model === 'etiquette') === label;
            return (
              <Link
                key={model}
                href={animalPosterPath(id, model)}
                replace
                aria-current={current ? 'page' : undefined}
                className={cx(
                  'inline-flex min-h-11 items-center justify-center rounded-control border px-4 text-ui no-underline transition-colors duration-150',
                  current ? 'border-accent bg-accent-soft font-semibold text-accent-text' : 'border-line-field bg-surface font-medium text-ink hover:bg-sunken',
                )}
              >
                {t(model === 'etiquette' ? 'modeLabel' : 'modePoster')}
              </Link>
            );
          })}
        </nav>
        {sheet ? (
          <div className="grid gap-3">
            {!label && lost?.contact?.kind === 'phone' ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-ink">
                <input type="checkbox" className="size-5 shrink-0" checked={strips} onChange={(e) => setStrips(e.target.checked)} />
                {t('strips')}
              </label>
            ) : null}
            {!label && !profile?.photo ? <Alert severity="warning" title={tAll('lostNotice.photoMissing')} /> : null}
            {label ? <p className="m-0 max-w-prose text-ui text-ink-2">{t('labelHint')}</p> : null}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {native ? (
                <Button onClick={() => void share()} loading={sharing} iconStart={<Share2 size={18} strokeWidth={1.75} />}>
                  {t('share')}
                </Button>
              ) : (
                <Button onClick={() => window.print()} iconStart={<Printer size={18} strokeWidth={1.75} />}>
                  {t('print')}
                </Button>
              )}
              <p className="m-0 text-ui text-ink-2">{t(native ? 'shareHint' : 'printHint')}</p>
            </div>
            {shareError ? (
              <p role="alert" className="m-0 text-ui font-medium text-danger">
                {t('shareError')}
              </p>
            ) : null}
          </div>
        ) : (
          <EmptyState
            headingLevel={2}
            title={t(label ? 'needPageTitle' : content.lapsed ? 'offlineTitle' : 'needNoticeTitle')}
            benefit={t(label ? 'needPageBody' : content.lapsed ? 'offlineBody' : 'needNoticeBody')}
            action={
              <Link href={`${animalDetailPath(id)}#${label ? 'partage' : 'avis'}`} className={buttonClasses()}>
                {t('back')}
              </Link>
            }
          />
        )}
      </div>
      {sheet ? (
        <div className="poster-frame mx-auto w-full max-w-3xl border border-line-strong">
          <div className="poster-page">{sheet}</div>
        </div>
      ) : null}
    </div>
  );
}
