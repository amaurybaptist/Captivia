'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import { Alert, Button, Card, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { GuestEntry } from '@/components/guest/GuestEntry';
import { SettingsHeader } from '../_components/SettingsHeader';

/** Grades, du premier au dernier (seuils côté API : GradeService). */
const GRADES = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const;

interface GradeData {
  points: number;
  grade: string;
  nextGrade: string | null;
  pointsInCurrent: number;
  pointsNeededForNext: number;
  progressPercent: number;
}

/**
 * Sceau de grade au trait : deux cercles et cinq losanges, pleins jusqu'au rang atteint.
 * Remplace les médailles en dégradé (pas de doré ni de dégradé, DESIGN.md § 8).
 */
function GradeSeal({ level, size = 88, className }: { level: number; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} className={className} fill="none" aria-hidden="true" data-level={level}>
      <circle cx="24" cy="24" r="22" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="18" stroke="currentColor" strokeWidth="0.75" strokeDasharray="1.5 2" />
      {GRADES.map((_, i) => {
        const x = 24 + (i - 2) * 6.4;
        const filled = i < level;
        return (
          <path
            key={i}
            d={`M${x} 20.6 ${x + 2.6} 24 ${x} 27.4 ${x - 2.6} 24Z`}
            fill={filled ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
}

const RULES = ['routine', 'window', 'undo', 'others'] as const;

/** Le grade : où en est la personne, et ce qui rapporte des points. Les soins, eux, se cochent sur « Aujourd'hui ». */
export default function GradePage() {
  const t = useTranslations();
  const locale = useLocale();
  const { user, token, isLoading: authLoading } = useAuth();
  const [grade, setGrade] = useState<GradeData | null>(null);
  const [failed, setFailed] = useState(false);
  const session = user ? token : null;

  const load = useCallback(async () => {
    if (!session) return;
    setFailed(false);
    try {
      setGrade((await api.getGrade(session)) as GradeData);
    } catch {
      setFailed(true);
    }
  }, [session]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture initiale
    void load();
  }, [load]);

  if (!authLoading && !user) return <GuestEntry />;

  const gradeName = (key: string) => ((GRADES as readonly string[]).includes(key) ? t(`grade.${key}`) : key);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });

  return (
    <div className="cv-container grid gap-6 py-6 sm:py-8">
      <SettingsHeader
        title={t('grade.title')}
        description={t('grade.lead')}
        marginNote={grade ? t('grade.pointsCount', { count: grade.points }) : undefined}
        marginLabel={t('grade.points')}
      />
      {failed ? (
        <Alert
          severity="warning"
          title={t('grade.loadFailed')}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={() => void load()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !grade ? (
        <SkeletonGroup label={t('common.loading')} className="grid gap-6 md:grid-cols-12">
          <Skeleton shape="block" height={340} className="md:col-span-7" />
          <Skeleton shape="block" height={240} className="md:col-span-5" />
        </SkeletonGroup>
      ) : (
        <div className="grid items-start gap-6 *:min-w-0 md:grid-cols-12">
          <GradeStatus grade={grade} gradeName={gradeName} number={number} />
          <Card as="section" title={t('grade.rulesTitle')} titleId="grade-rules" className="md:col-span-5">
            <ul className="m-0 grid list-none gap-3 p-0 text-ui text-ink-2">
              {RULES.map((rule) => (
                <li key={rule} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
                  {t(`grade.rules.${rule}`)}
                </li>
              ))}
            </ul>
            <Link href="/mes-animaux" className={buttonClasses({ variant: 'secondary', className: 'mt-5' })}>
              {t('grade.openToday')}
            </Link>
          </Card>
        </div>
      )}
    </div>
  );
}

function GradeStatus({ grade, gradeName, number }: { grade: GradeData; gradeName: (key: string) => string; number: Intl.NumberFormat }) {
  const t = useTranslations();
  const level = Math.max(0, GRADES.indexOf(grade.grade as (typeof GRADES)[number])) + 1;
  const target = grade.points - grade.pointsInCurrent + grade.pointsNeededForNext;
  const remaining = Math.max(0, target - grade.points);
  const percent = Math.max(0, Math.min(100, grade.progressPercent ?? 0));
  return (
    <Card as="section" title={t('grade.yourStatus')} titleId="grade-status" className="md:col-span-7">
      <div className="flex items-center gap-5">
        <GradeSeal level={level} className="shrink-0 text-accent-text" />
        <div className="grid min-w-0 gap-1">
          <p className="m-0 font-display text-h2 text-ink">{gradeName(grade.grade)}</p>
          <p className="m-0 font-mono text-body text-ink-2">
            {t('grade.pointsCount', { count: grade.points })}
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-2 border-t border-line pt-5">
        {grade.nextGrade ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-ui">
              <span className="text-ink">{t('grade.towards', { grade: gradeName(grade.nextGrade) })}</span>
              <span className="font-mono text-ink-2">
                {number.format(grade.points)} / {number.format(target)}
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-sunken"
              role="progressbar"
              aria-valuenow={grade.points}
              aria-valuemin={0}
              aria-valuemax={target}
              aria-label={t('grade.progressBarLabel')}
            >
              <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${percent}%` }} />
            </div>
            <p className="m-0 text-meta text-ink-2">
              {t('grade.remaining', { count: remaining, grade: gradeName(grade.nextGrade) })}
            </p>
          </>
        ) : (
          <p className="m-0 text-ui text-ink">{t('grade.maxGrade')}</p>
        )}
      </div>

      <ol className="m-0 mt-6 grid list-none grid-cols-5 gap-1 border-t border-line p-0 pt-5" aria-label={t('grade.scaleLabel')}>
        {GRADES.map((key, index) => {
          const state = index + 1 < level ? 'done' : index + 1 === level ? 'current' : 'todo';
          return (
            <li
              key={key}
              aria-current={state === 'current' ? 'step' : undefined}
              className="grid gap-2"
            >
              <span aria-hidden="true" className={cx('h-1 rounded-full', state === 'todo' ? 'bg-line-strong' : 'bg-accent')} />
              <span className={cx('text-meta', state === 'current' ? 'font-semibold text-ink' : 'text-ink-2')}>
                {gradeName(key)}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
