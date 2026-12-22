'use client';

import { useTranslations } from 'next-intl';
import { Skeleton, SkeletonGroup } from '@/components/ui';

export default function QuestionSkeleton() {
  const t = useTranslations('quiz');
  return (
    <SkeletonGroup label={t('loading')}>
      <span className="grid gap-5">
        <Skeleton width="40%" />
        <Skeleton height="4rem" shape="block" />
        <span className="grid gap-2 sm:grid-cols-2">
          {[0, 1, 2, 3].map((option) => (
            <Skeleton key={option} height="3.25rem" shape="block" />
          ))}
        </span>
      </span>
    </SkeletonGroup>
  );
}
