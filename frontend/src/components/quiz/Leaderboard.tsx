'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, SkeletonGroup, SkeletonText, cx } from '@/components/ui';
import { loadLeaderboard, loadMyRank, playerName, type Leaderboard as Board, type MyRank } from '@/lib/quiz/ranked';
import type { Difficulty } from '@/lib/quiz/types';

interface LeaderboardProps {
  difficulty: Difficulty;
  /** Jeton d'un compte (jamais d'un invité) : situe le joueur dans le classement. */
  token: string | null;
}

type Result = { key: string; board: Board | null; me: MyRank | null };

/** Meilleure partie de chaque joueur sur douze mois. Les joueurs n'apparaissent que sous un nom d'animal et un code. */
export default function Leaderboard({ difficulty, token }: LeaderboardProps) {
  const t = useTranslations('quiz');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const key = `${difficulty}:${token ? 'compte' : 'public'}:${attempt}`;

  useEffect(() => {
    let active = true;
    Promise.all([loadLeaderboard(difficulty), token ? loadMyRank(difficulty, token).catch(() => null) : null]).then(
      ([board, me]) => active && setResult({ key, board, me }),
      () => active && setResult({ key, board: null, me: null }),
    );
    return () => {
      active = false;
    };
  }, [difficulty, key, token]);

  const shown = result?.key === key ? result : null;
  if (!shown)
    return (
      <SkeletonGroup label={t('loadingRanking')}>
        <SkeletonText lines={4} />
      </SkeletonGroup>
    );
  const { board, me } = shown;
  if (!board)
    return (
      <div role="alert" className="grid justify-items-start gap-2">
        <p className="m-0 text-ui text-ink">{t('rankingFailed')}</p>
        <Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
          {t('retry')}
        </Button>
      </div>
    );
  if (!board.entries.length) return <p className="m-0 text-body text-ink-2">{t('rankingEmpty')}</p>;

  const name = (code: string) => playerName(code, (animal) => t(`players.${animal}`));
  const listed = me !== null && board.entries.some(({ code }) => code === me.code);
  const rows = [...board.entries, ...(me?.best && !listed ? [{ ...me.best, code: me.code }] : [])];
  return (
    <div className="grid gap-2">
      <table className="w-full border-collapse text-ui">
        <caption className="sr-only">{t('rankingCaption', { level: t(`levels.${difficulty}`) })}</caption>
        <thead>
          <tr className="border-b border-line-strong text-left text-ink-2">
            <th scope="col" className="w-12 py-2 pr-2 font-medium">
              {t('rank')}
            </th>
            <th scope="col" className="py-2 pr-2 font-medium">
              {t('player')}
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              {t('scoreHeading')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ rank, code, score, total }) => {
            const mine = code === me?.code;
            return (
              <tr key={code} aria-current={mine || undefined} className={cx('border-b border-line', mine && 'bg-accent-soft font-medium')}>
                <td className="py-2 pr-2 pl-1 font-mono">{rank}</td>
                <td className="py-2 pr-2 text-ink">
                  {name(code)}
                  {mine ? ` (${t('you')})` : null}
                </td>
                <td className="py-2 pr-1 text-right font-mono">
                  {score}/{total}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="m-0 text-ui text-ink-2">{t('rankingPlayers', { count: board.totalPlayers })}</p>
    </div>
  );
}
