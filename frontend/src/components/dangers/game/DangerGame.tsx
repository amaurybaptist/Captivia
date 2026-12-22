'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Field, SectionHeader, Skeleton, SkeletonGroup, buttonClasses, cx } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { Link } from '@/i18n/navigation';
import { PLAYABLE_GROUPS, drawDeck, gameCards, gameLevels, isOver, isPlayable, markSeenCards, readDeck, readSeenCards, saveDeck, type DeckRound, type GameLevel } from '@/lib/dangers/game';
import { dangersPath, isDangerGroup, type DangerGroup } from '@/lib/dangers/groups';
import type { Place } from '@/lib/place';
import { LevelMark } from '../LevelMark';
import type { DangerTexts } from '../texts';
import { DangerWords, useDangerWords, useMakeDangerWords } from '../useDangerWords';
import { useMyDangerAnimals, type MyDangerAnimal } from '../useMyDangerAnimals';
import { DeckPlay } from './DeckPlay';
import { DeckSummary } from './DeckSummary';
import { EmergencyToggle } from './EmergencyToggle';
import '../dangers.css';

const noSubscription = () => () => undefined;
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);

/** Dernier animal choisi sur la page des dangers : le jeu repart du même. */
const lastGroup = (): DangerGroup | null => {
  try {
    const value = localStorage.getItem('captivia.dangers-group');
    return isDangerGroup(value) ? value : null;
  } catch {
    return null;
  }
};

/** Milieu du groupe choisi : la carte en prend la teinte. */
const PLACE_OF_GROUP: Partial<Record<DangerGroup, Place>> = { dog: 'dog', cat: 'cat', rabbit: 'garden', horse: 'garden', bird: 'aviary', reptile: 'desert', fish: 'water' };

function Setup({ saved, onStart, onResume }: { saved: DeckRound | null; onStart: (group: DangerGroup, animal: string | null) => void; onResume: () => void }) {
  const t = useTranslations('dangerGame');
  const dangers = useTranslations('dangers');
  const { and } = useDangerWords();
  const { list: animals } = useMyDangerAnimals();
  const [choice, setChoice] = useState<string | null>(null);
  const [remembered] = useState(lastGroup);

  const fallback = animals.find((animal) => isPlayable(animal.group)) ?? animals[0];
  const value = choice ?? (fallback ? `a:${fallback.id}` : remembered && isPlayable(remembered) ? remembered : 'dog');
  const mine: MyDangerAnimal | undefined = animals.find((animal) => `a:${animal.id}` === value);
  const group: DangerGroup = mine?.group ?? (isDangerGroup(value) ? value : 'dog');
  const playable = isPlayable(group);
  const levels = gameLevels(gameCards(group));

  return (
    <Card as="section" place={PLACE_OF_GROUP[group]} title={t('setupTitle')} titleId="deck-setup">
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (playable) onStart(group, mine?.name ?? null);
        }}
      >
        {saved ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <p className="m-0 min-w-0 text-body text-ink">
              <span className="font-medium">{t('saved')}</span>
              <br />
              <span className="text-ui text-ink-2">{[saved.animal ?? dangers(`groups.${saved.group}`), t('progress', { position: saved.answers.length + (saved.feedback ? 0 : 1), total: saved.ids.length })].join(' · ')}</span>
            </p>
            <Button type="button" onClick={onResume}>
              {t('resume')}
            </Button>
          </div>
        ) : null}
        <Field label={t('animal')}>
          <select value={value} onChange={(event) => setChoice(event.target.value)}>
            {animals.length ? (
              <optgroup label={dangers('myAnimals')}>
                {animals.map((animal) => (
                  <option key={animal.id} value={`a:${animal.id}`}>
                    {animal.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            <optgroup label={dangers('byGroup')}>
              {PLAYABLE_GROUPS.map((option) => (
                <option key={option} value={option}>
                  {dangers(`groups.${option}`)}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
        {playable ? (
          <>
            <div className="grid gap-2">
              <p className="m-0 max-w-prose text-body text-ink">{t(levels.length === 3 ? 'rules3' : 'rules2')}</p>
              <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0">
                {levels.map((level) => (
                  <li key={level} className="flex items-center gap-2 text-ui font-medium text-ink">
                    <LevelMark level={level} size={18} />
                    {t(`levels.${level}`)}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button type="submit" variant={saved ? 'secondary' : 'primary'} className="w-full sm:w-auto">
                {t('start')}
              </Button>
              {saved ? <p className="m-0 text-ui text-ink-2">{t('replaces')}</p> : null}
            </div>
          </>
        ) : (
          <div className="grid justify-items-start gap-3">
            <p className="m-0 max-w-prose text-body text-ink">{t('notEnough', { animal: and([group]) })}</p>
            <Link href={dangersPath(group)} className={buttonClasses({ variant: 'secondary', wrap: true })}>
              {t('openDangers')}
            </Link>
          </div>
        )}
      </form>
    </Card>
  );
}

function Game({ owner, texts }: { owner: string; texts: DangerTexts }) {
  const t = useTranslations('dangerGame');
  const { and } = useDangerWords();
  const [round, setRound] = useState<DeckRound | null>(() => readDeck(owner));
  // Une partie terminée retrouve son résultat au retour d'une fiche ; une partie en cours attend « Reprendre ».
  const [open, setOpen] = useState(() => {
    const saved = readDeck(owner);
    return saved !== null && isOver(saved);
  });

  useEffect(() => saveDeck(owner, round), [owner, round]);

  const start = useCallback(
    (group: DangerGroup, animal: string | null) => {
      const ids = drawDeck(group, `${Date.now()}:${Math.random()}`, readSeenCards(owner));
      setRound({ group, animal, ids, answers: [], feedback: false });
      setOpen(true);
    },
    [owner],
  );
  const answer = (level: GameLevel) => {
    if (!round || round.feedback) return;
    markSeenCards(owner, [round.ids[round.answers.length]]);
    setRound({ ...round, answers: [...round.answers, level], feedback: true });
  };

  const playing = open && round !== null;
  const over = playing && isOver(round);
  const who = useMemo(() => (round ? (round.animal ?? and([round.group])) : ''), [round, and]);

  return (
    <div className="cv-container grid grid-cols-[minmax(0,1fr)] gap-5 py-6 sm:py-8">
      <div className="noprint grid gap-3">
        <SectionHeader
          title={t('title')}
          description={playing ? undefined : t('intro')}
          actions={
            playing && !over ? (
              <Button variant="quiet" size="sm" onClick={() => setOpen(false)}>
                {t('leave')}
              </Button>
            ) : undefined
          }
        />
      </div>
      <div className="mx-auto grid w-full max-w-2xl gap-5">
        {over ? (
          <DeckSummary round={round} texts={texts} who={who}>
            <Button onClick={() => start(round.group, round.animal)}>{t('again')}</Button>
            <Button variant="quiet" onClick={() => { setOpen(false); setRound(null); }}>
              {t('changeAnimal')}
            </Button>
          </DeckSummary>
        ) : playing ? (
          <DeckPlay round={round} texts={texts} who={who} onAnswer={answer} onNext={() => setRound({ ...round, feedback: false })} />
        ) : (
          <Setup saved={round && !isOver(round) ? round : null} onStart={start} onResume={() => setOpen(true)} />
        )}
        {/* La barre « Carte suivante » ne doit pas couvrir le bas de page. */}
        <div className={cx('noprint', playing && round.feedback && 'pb-16 lg:pb-0')}>
          <EmergencyToggle texts={texts} />
        </div>
      </div>
    </div>
  );
}

function Session({ texts }: { texts: DangerTexts }) {
  const t = useTranslations('dangerGame');
  const { user, isLoading } = useAuth();
  const hydrated = useHydrated();
  if (!hydrated || isLoading)
    return (
      <div className="cv-container grid gap-5 py-6 sm:py-8">
        <SectionHeader title={t('title')} description={t('intro')} />
        <SkeletonGroup label={t('loading')}>
          <Skeleton className="h-64 w-full" />
        </SkeletonGroup>
      </div>
    );
  const owner = user ? String(user.id) : 'appareil';
  return <Game key={owner} owner={owner} texts={texts} />;
}

export default function DangerGame({ texts }: { texts: DangerTexts }) {
  return (
    <DangerWords value={useMakeDangerWords()}>
      <Session texts={texts} />
    </DangerWords>
  );
}
