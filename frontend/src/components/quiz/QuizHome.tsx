'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Field, buttonClasses } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import { GUEST_UPGRADE_PATH, isGuestUser } from '@/lib/guest';
import { currentRankedRun, startRankedRun, type RankedRun } from '@/lib/quiz/ranked';
import { readBest, readRound, readSettings, saveSettings } from '@/lib/quiz/storage';
import { COMPANIONS, DIFFICULTIES, PACES, THEMES, type Difficulty, type QuizLocale, type QuizSettings, type ThemeChoice } from '@/lib/quiz/types';
import ChoiceGroup from './ChoiceGroup';
import Leaderboard from './Leaderboard';
import OtherGames from './OtherGames';

const DEFAULTS: QuizSettings = { game: 'questions', theme: 'all', difficulty: 'easy', pace: 'free' };

interface QuizHomeProps {
  owner: string;
  locale: QuizLocale;
  starting: boolean;
  startFailed: boolean;
  /** Niveau de la dernière partie classée. */
  rankedLevel: Difficulty;
  onStart: (settings: QuizSettings) => void;
  onResume: () => void;
  onRanked: (run: RankedRun | null) => void;
}

function FreeSetup({ owner, starting, startFailed, onStart, onResume }: Omit<QuizHomeProps, 'locale' | 'onRanked' | 'rankedLevel'>) {
  const t = useTranslations('quiz');
  const [settings, setSettings] = useState<QuizSettings>(() => readSettings(owner) ?? DEFAULTS);
  const [saved] = useState(() => {
    const round = readRound(owner);
    return round?.phase === 'finished' ? null : round;
  });
  const { game, theme, difficulty, pace } = settings;
  const best = readBest(owner, settings);
  const set = (change: Partial<QuizSettings>) => setSettings((current) => ({ ...current, ...change }));
  const levels = DIFFICULTIES.map((value) => ({ value, label: t(`levels.${value}`) }));

  return (
    <Card as="section" title={t('freeTitle')} titleId="quiz-free">
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          saveSettings(owner, settings);
          onStart(settings);
        }}
      >
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <p className="m-0 min-w-0 text-body text-ink">
              <span className="font-medium">{t('savedRound')}</span>
              <br />
              <span className="text-ui text-ink-2">
                {[
                  saved.settings.game === 'photos' ? t('games.photos') : t(`themes.${saved.settings.theme}`),
                  t(`levels.${saved.settings.difficulty}`),
                  t('answered', { count: saved.answers.length }),
                ].join(' · ')}
              </span>
            </p>
            <Button type="button" onClick={onResume}>
              {t('resume')}
            </Button>
          </div>
        ) : null}
        <ChoiceGroup
          legend={t('gameLabel')}
          hint={t(`gameHints.${game}`)}
          value={game}
          options={(['questions', 'photos'] as const).map((value) => ({ value, label: t(`games.${value}`) }))}
          onChange={(value) => set({ game: value })}
        />
        {game === 'questions' ? (
          <Field label={t('themeLabel')} id="quiz-theme" hint={theme === COMPANIONS ? t('companion.hint') : undefined}>
            <select value={theme} onChange={(event) => set({ theme: event.target.value as ThemeChoice })}>
              {(['all', COMPANIONS, ...THEMES] as const).map((value) => (
                <option key={value} value={value}>
                  {t(`themes.${value}`)}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <ChoiceGroup legend={t('levelLabel')} value={difficulty} options={levels} onChange={(value) => set({ difficulty: value })} />
        <ChoiceGroup
          legend={t('paceLabel')}
          hint={t(pace === 'free' ? 'paceFreeHint' : 'paceTimedHint')}
          value={pace}
          options={PACES.map((value) => ({ value, label: value === 'free' ? t('paceFree') : t('seconds', { seconds: value }) }))}
          onChange={(value) => set({ pace: value })}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" variant={saved ? 'secondary' : 'primary'} loading={starting} className="w-full sm:w-auto">
            {t('start')}
          </Button>
          <p className="m-0 text-ui text-ink-2">{saved ? t('startReplaces') : best !== null ? t('best', { score: best }) : null}</p>
        </div>
        {startFailed ? (
          <p role="alert" className="m-0 text-ui text-danger">
            {t('loadFailed')}
          </p>
        ) : null}
      </form>
    </Card>
  );
}

/** Ce que l'API refuse, dit en clair ; tout autre échec propose de réessayer. */
const startError = (error: unknown): string => {
  if (error instanceof ApiError && error.code === 'QUIZ_DAILY_LIMIT') return 'rankedDailyLimit';
  if (error instanceof ApiError && error.status === 0) return 'rankedOffline';
  return 'rankedStartFailed';
};

function RankedSetup({ locale, rankedLevel, onRanked }: Pick<QuizHomeProps, 'locale' | 'onRanked' | 'rankedLevel'>) {
  const t = useTranslations('quiz');
  const { user, token } = useAuth();
  const [difficulty, setDifficulty] = useState(rankedLevel);
  const [current, setCurrent] = useState<RankedRun | null>(null);
  /** Tant que l'état est inconnu, commencer pourrait abandonner sans le dire une partie ouverte. */
  const [known, setKnown] = useState<'loading' | 'ready' | 'failed'>('loading');
  const levelChosen = useRef(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guest = isGuestUser(user);
  const account = user && token && !guest ? token : null;

  const show = useCallback((run: RankedRun | null) => {
    setKnown('ready');
    setCurrent(run);
    if (run && !levelChosen.current) setDifficulty(run.difficulty);
  }, []);
  useEffect(() => {
    if (!account) return;
    let active = true;
    currentRankedRun(locale, account).then(
      ({ run }) => active && show(run),
      () => active && setKnown((state) => (state === 'ready' ? state : 'failed')),
    );
    return () => {
      active = false;
    };
  }, [account, locale, show]);

  const start = async () => {
    if (!account) return;
    setStarting(true);
    setError(null);
    try {
      onRanked(await startRankedRun(difficulty, locale, account));
    } catch (reason) {
      setError(startError(reason));
      setStarting(false);
      // La partie a pu être créée sans que la réponse revienne : la relire la propose à la reprise.
      currentRankedRun(locale, account).then(({ run }) => show(run), () => setKnown('failed'));
    }
  };

  let action: ReactNode;
  if (account)
    action = (
      <div className="grid gap-3">
        {current ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => onRanked(null)}>{t('resume')}</Button>
            <p className="m-0 text-ui text-ink-2">
              {t(`levels.${current.difficulty}`)} · {t('answered', { count: current.answers.length })}
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button variant="secondary" onClick={start} loading={starting || known === 'loading'}>
            {t('startRanked')}
          </Button>
          {current || known === 'failed' ? <p className="m-0 text-ui text-ink-2">{t(current ? 'startReplaces' : 'mayReplace')}</p> : null}
        </div>
        {error ? (
          <p role="alert" className="m-0 text-ui text-danger">
            {t(error)}
          </p>
        ) : null}
      </div>
    );
  else
    action = (
      <div className="grid justify-items-start gap-2">
        <p className="m-0 text-body text-ink">{t('rankedNeedsAccount')}</p>
        <div className="flex flex-wrap gap-3">
          <Link href={guest ? GUEST_UPGRADE_PATH : '/register'} className={buttonClasses({ variant: 'secondary' })}>
            {t('createAccount')}
          </Link>
          {guest ? null : (
            <Link href="/login" className={buttonClasses({ variant: 'quiet' })}>
              {t('login')}
            </Link>
          )}
        </div>
      </div>
    );

  return (
    <Card as="section" title={t('rankedTitle')} titleId="quiz-ranked">
      <div className="grid gap-5">
        <p className="m-0 text-body text-ink-2">{t('rankedIntro')}</p>
        <ChoiceGroup
          legend={t('levelLabel')}
          value={difficulty}
          options={DIFFICULTIES.map((value) => ({ value, label: t(`levels.${value}`) }))}
          onChange={(value) => {
            levelChosen.current = true;
            setDifficulty(value);
          }}
        />
        {action}
        <section aria-labelledby="quiz-ranking" className="grid gap-3 border-t border-line pt-5">
          <h3 id="quiz-ranking" className="m-0 font-display text-h4 font-semibold text-ink">
            {t('rankingTitle')}
          </h3>
          <Leaderboard difficulty={difficulty} token={account} />
          <p className="m-0 text-ui text-ink-2">{t('rankingPrivacy')}</p>
        </section>
      </div>
    </Card>
  );
}

export default function QuizHome({ locale, onRanked, rankedLevel, ...free }: QuizHomeProps) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {/* Au pouce, les autres jeux viennent avant le classement, qui est long. */}
      <div className="grid content-start gap-8">
        <FreeSetup {...free} />
        <OtherGames />
      </div>
      <RankedSetup locale={locale} rankedLevel={rankedLevel} onRanked={onRanked} />
    </div>
  );
}
