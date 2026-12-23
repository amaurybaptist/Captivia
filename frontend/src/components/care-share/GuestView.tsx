'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { checkSharedCare, leaveSharedNote, sharedPhoto, tokenFromHash, viewSharedCare, type CareShareView, type SharedAnimal, type SharedCare } from '@/lib/care-share';
import { ApiError, OfflineError, isBackendUnavailable } from '@/lib/api';
import { placeOf } from '@/lib/place';
import { speciesPath } from '@/lib/platform';
import { useDocumentTitle } from '@/lib/use-document-title';
import { deviceTimeZone, formatDay, formatTime, sameClock, shiftDay } from '@/lib/zoned-time';
import { speciesLabel } from '@/components/animal-share/format';
import { Alert, Button, Card, EmptyState, Field, Figure, SectionHeader, Skeleton, SkeletonGroup, buttonClasses, cx, silhouetteKindOf } from '@/components/ui';
import { CallEntry, LONG_DAY, formatMoment, useNameList } from './common';

/** Dernière version reçue, pour cet onglet seulement : rien ne reste sur l'appareil après la session. */
const CACHE_KEY = 'captivia:garde';
/** Fin du jeton : de quoi ne pas montrer la copie d'un autre lien, sans le réécrire en entier. */
const cacheId = (token: string) => token.slice(-12);

function readCache(token: string): { at: string; view: CareShareView } | null {
  try {
    const held = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? 'null') as { id?: string; at: string; view: CareShareView } | null;
    return held?.id === cacheId(token) ? held : null;
  } catch {
    return null;
  }
}

function writeCache(token: string, view: CareShareView | null) {
  try {
    if (view) sessionStorage.setItem(CACHE_KEY, JSON.stringify({ id: cacheId(token), at: new Date().toISOString(), view }));
    else sessionStorage.removeItem(CACHE_KEY);
  } catch {
    // Stockage bloqué : la page marche, sans copie de secours.
  }
}

/** `closed` : le lien ne donne plus rien ; `failed` : rien à montrer pour l'instant. */
type Problem = 'missing' | 'unknown' | 'ended' | 'offline' | 'busy' | 'error';

const problemOf = (err: unknown): Problem => {
  if (err instanceof OfflineError || isBackendUnavailable(err)) return 'offline';
  if (err instanceof ApiError) {
    if (err.status === 410) return 'ended';
    // 400 : jeton abîmé. Même réponse qu'un lien inconnu.
    if (err.status === 404 || err.status === 400) return 'unknown';
    if (err.status === 429) return 'busy';
  }
  return 'error';
};

const isClosed = (problem: Problem) => problem === 'unknown' || problem === 'ended';

/** Page de la personne qui garde : sans compte, ouverte depuis le lien reçu. */
export function GuestView() {
  const t = useTranslations('careGuest');
  const locale = useLocale();
  // `undefined` : fragment pas encore lu (le HTML servi ne le connaît pas).
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [view, setView] = useState<CareShareView | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** Heure de la version affichée, quand la relecture a échoué. */
  const [staleSince, setStaleSince] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [careError, setCareError] = useState<{ id: string; text: string } | null>(null);
  const [notice, setNotice] = useState('');
  const pending = useRef(new Map<string, boolean>());
  const request = useRef(0);
  const readAt = useRef<string | null>(null);

  useDocumentTitle(t('title'));

  useEffect(() => {
    const read = () => setToken(tokenFromHash(window.location.hash));
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    const current = ++request.current;
    try {
      const next = await viewSharedCare(token, locale);
      if (current !== request.current) return;
      // Un geste encore en route garde l'état choisi à l'écran.
      const cares = next.cares.map((care) => {
        const done = pending.current.get(care.id);
        return done === undefined ? care : { ...care, status: done ? ('done' as const) : ('pending' as const), mine: true };
      });
      readAt.current = new Date().toISOString();
      setView({ ...next, cares });
      setProblem(null);
      setStaleSince(null);
      writeCache(token, next);
    } catch (err) {
      if (current !== request.current) return;
      const failure = problemOf(err);
      if (isClosed(failure)) {
        writeCache(token, null);
        setView(null);
        setProblem(failure);
        return;
      }
      const held = readCache(token);
      setProblem(failure);
      setView((shown) => shown ?? held?.view ?? null);
      setStaleSince(readAt.current ?? held?.at ?? null);
    }
  }, [token, locale]);

  useEffect(() => {
    if (token === undefined) return;
    request.current++;
    readAt.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- un autre lien repart de zéro
    setView(null);
    setProblem(token ? null : 'missing');
    void load();
  }, [token, load]);

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', onReturn);
    const onOffline = () => {
      setProblem('offline');
      setStaleSince(readAt.current);
    };
    window.addEventListener('offline', onOffline);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', onReturn);
      window.removeEventListener('offline', onOffline);
    };
  }, [load]);

  const patch = (id: string, change: Partial<SharedCare>) =>
    setView((shown) => (shown ? { ...shown, cares: shown.cares.map((care) => (care.id === id ? { ...care, ...change } : care)) } : shown));

  const toggle = async (care: SharedCare, done: boolean) => {
    if (!token || pending.current.has(care.id)) return;
    pending.current.set(care.id, done);
    setCareError(null);
    setNotice('');
    patch(care.id, { status: done ? 'done' : 'pending', mine: done });
    try {
      const gesture = await checkSharedCare(token, care.id, done);
      pending.current.delete(care.id);
      patch(care.id, gesture);
      setAnnounce(t(done ? 'announce.done' : 'announce.undone', { title: care.title }));
    } catch (err) {
      pending.current.delete(care.id);
      patch(care.id, { status: care.status, mine: care.mine });
      const failure = problemOf(err);
      const code = err instanceof ApiError ? err.code : undefined;
      if (isClosed(failure)) {
        writeCache(token, null);
        setView(null);
        setProblem(failure);
      } else if (code === 'CARE_SHARE_CARE_CHANGED' || code === 'CARE_SHARE_NOT_STARTED' || code === 'CARE_SHARE_READ_ONLY') {
        setNotice(t(code === 'CARE_SHARE_CARE_CHANGED' ? 'errors.changed' : code === 'CARE_SHARE_NOT_STARTED' ? 'errors.notStarted' : 'errors.readOnly'));
        void load();
      } else {
        setCareError({ id: care.id, text: t(failure === 'offline' ? 'errors.checkOffline' : failure === 'busy' ? 'errors.busy' : 'errors.check') });
      }
    }
  };

  const closed = (kind: Problem) => (
    <EmptyState
      size="page"
      headingLevel={1}
      title={t(`states.${kind}.title`)}
      benefit={t(`states.${kind}.body`)}
      action={
        kind === 'offline' || kind === 'busy' || kind === 'error' ? (
          <Button
            onClick={() => {
              setProblem(null);
              void load();
            }}
          >
            {t('retry')}
          </Button>
        ) : undefined
      }
    />
  );

  if (!view) {
    if (problem) return <div className="cv-container max-w-2xl py-8">{closed(problem)}</div>;
    return (
      <div className="cv-container max-w-2xl py-6">
        <SkeletonGroup label={t('loading')} className="grid gap-5">
          <Skeleton width="70%" height={40} />
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={320} />
        </SkeletonGroup>
      </div>
    );
  }

  return (
    <SharedCareScreen
      view={view}
      stale={problem ? { since: staleSince, offline: problem === 'offline', retry: () => void load() } : null}
      notice={notice}
      careError={careError}
      onToggle={toggle}
      token={token as string}
      onNote={(note) => setView((shown) => (shown ? { ...shown, notes: [note, ...shown.notes] } : shown))}
      onClosed={(failure) => {
        setView(null);
        setProblem(failure);
      }}
      announce={announce}
    />
  );
}

interface ScreenProps {
  view: CareShareView;
  stale: { since: string | null; offline: boolean; retry: () => void } | null;
  notice: string;
  careError: { id: string; text: string } | null;
  onToggle: (care: SharedCare, done: boolean) => void;
  token: string;
  onNote: (note: CareShareView['notes'][number]) => void;
  onClosed: (problem: Problem) => void;
  announce: string;
}

const CARD_TITLE = 'm-0 font-display text-h3 font-semibold text-ink';

function SharedCareScreen({ view, stale, notice, careError, onToggle, token, onNote, onClosed, announce }: ScreenProps) {
  const t = useTranslations('careGuest');
  const locale = useLocale();
  const list = useNameList();
  const { today, timeZone, animals } = view;
  const yesterday = shiftDay(today, -1);
  const tomorrow = shiftDay(today, 1);
  const upcoming = view.phase === 'upcoming';
  const checkable = view.canCheck && !upcoming;
  const offline = stale?.offline ?? false;

  // Ce qui était resté d'hier reste à l'écran une fois coché : la case ne s'échappe pas sous le doigt.
  const [late, setLate] = useState<string[]>([]);
  const newlyLate = view.cares.filter((care) => care.day === yesterday && care.status === 'pending' && !late.includes(care.id)).map((care) => care.id);
  if (newlyLate.length > 0) setLate([...late, ...newlyLate]);
  const missed = view.cares.filter((care) => care.day === yesterday && (late.includes(care.id) || care.status === 'pending'));
  const todays = view.cares.filter((care) => care.day === today);
  const next = view.cares.filter((care) => care.day === tomorrow);
  const left = todays.filter((care) => care.status === 'pending' && care.type !== 'vet_appointment').length;

  const owner = view.contactName;
  const names = animals.map((animal) => animal.name);
  const otherClock = (() => {
    const device = deviceTimeZone();
    return device !== null && !sameClock(device, timeZone);
  })();
  const city = timeZone.split('/').pop()!.replace(/_/g, ' ');
  const allergic = animals.filter((animal) => animal.allergies?.trim());

  const groups = (cares: SharedCare[], day: 'yesterday' | 'today') => (
    <div className="grid gap-4">
      {animals
        .filter((animal) => cares.some((care) => care.animalId === animal.id))
        .map((animal) => (
          <div key={animal.id} data-place={placeOf(silhouetteKindOf(animal.species?.group, undefined, animal.species?.category))} className="rounded-card bg-tint px-4 pt-3 pb-1">
            <h3 className="m-0 font-display text-h4 font-semibold wrap-anywhere text-ink">{animal.name}</h3>
            <ul className="m-0 grid list-none p-0">
              {cares
                .filter((care) => care.animalId === animal.id)
                .map((care) => (
                  <CareLine
                    key={care.id}
                    care={care}
                    animal={animal.name}
                    timeZone={timeZone}
                    checkable={checkable}
                    disabled={offline}
                    yesterday={day === 'yesterday'}
                    error={careError?.id === care.id ? careError.text : null}
                    onToggle={onToggle}
                  />
                ))}
            </ul>
          </div>
        ))}
    </div>
  );

  return (
    <div className="cv-container grid max-w-2xl grid-cols-1 gap-5 py-5 sm:py-8">
      <SectionHeader
        title={animals.length > 0 ? t('heading', { names: list(names) }) : t('headingEmpty')}
        description={t(owner ? (upcoming ? 'periodUpcomingFor' : 'periodFor') : upcoming ? 'periodUpcoming' : 'period', {
          name: owner ?? '',
          start: formatDay(view.startsOn, locale, LONG_DAY),
          end: formatDay(view.endsOn, locale, LONG_DAY),
        })}
        marginNote={view.label}
        marginLabel={t('labelLabel')}
      />
      {otherClock ? <p className="m-0 text-ui text-ink-2">{t('timeZone', { city })}</p> : null}

      {stale ? (
        <Alert
          severity="warning"
          title={t(stale.offline ? 'stale.offline' : 'stale.failed')}
          action={
            <Button variant="secondary" size="sm" className="min-h-11" onClick={stale.retry}>
              {t('retry')}
            </Button>
          }
        >
          {stale.since ? <p className="m-0">{t('stale.since', { time: formatMoment(stale.since, locale, timeZone) })}</p> : null}
        </Alert>
      ) : null}

      {view.contactPhone || view.vetPhone || view.vetName ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {view.contactPhone ? <CallEntry label={owner ? t('call', { name: owner }) : t('callOwner')} name={null} phone={view.contactPhone} /> : null}
          <CallEntry label={t(view.vetPhone ? 'callVet' : 'vet')} name={view.vetName} phone={view.vetPhone} />
        </div>
      ) : null}

      {allergic.length > 0 ? (
        <Alert severity="warning" title={t('allergies')}>
          <ul className="m-0 grid list-none gap-1 p-0">
            {allergic.map((animal) => (
              <li key={animal.id} className="wrap-anywhere">
                <strong>{animal.name}</strong>
                {' : '}
                <span className="whitespace-pre-line">{animal.allergies}</span>
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {view.instructions ? <Instructions text={view.instructions} /> : null}

      <p className="sr-only" role="status">
        {announce}
      </p>
      {notice ? <Alert severity="info" title={notice} /> : null}
      {upcoming ? <Alert severity="info" title={t('notStarted', { day: formatDay(view.startsOn, locale, LONG_DAY) })} /> : null}
      {!view.canCheck ? <p className="m-0 text-ui text-ink-2">{t('readOnly')}</p> : null}

      {missed.length > 0 ? (
        <Card as="section" aria-labelledby="yesterday-title" className="shadow-[inset_3px_0_0_var(--warn)]">
          <h2 id="yesterday-title" className={cx(CARD_TITLE, 'mb-3')}>
            {t('yesterday')}
          </h2>
          {groups(missed, 'yesterday')}
        </Card>
      ) : null}

      {!upcoming ? (
        <Card as="section" aria-labelledby="today-title">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id="today-title" className={CARD_TITLE}>
              {t('today')}
            </h2>
            <p className="m-0 font-mono text-meta text-ink-2">{formatDay(today, locale, LONG_DAY)}</p>
          </div>
          {todays.length === 0 ? (
            <p className="m-0 text-body text-ink">{t('nothingToday')}</p>
          ) : (
            <>
              {checkable ? <p className="m-0 mb-3 text-ui text-ink-2">{left === 0 ? t('allDone') : t('left', { count: left })}</p> : null}
              {groups(todays, 'today')}
            </>
          )}
        </Card>
      ) : null}

      {next.length > 0 ? (
        <section aria-labelledby="tomorrow-title">
          <h2 id="tomorrow-title" className={cx(CARD_TITLE, 'mb-2')}>
            {t('tomorrow')}
          </h2>
          <ul className="m-0 grid list-none border-t border-line p-0">
            {next.map((care) => (
              <li key={care.id} className="flex gap-3 border-b border-line py-2 text-ui text-ink">
                <span className="shrink-0 font-mono">{formatTime(care.date, locale, timeZone)}</span>
                <span className="min-w-0 wrap-anywhere">
                  {care.title}
                  <span className="text-ink-2"> · {animals.find(({ id }) => id === care.animalId)?.name}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {animals.length > 0 ? (
        <section aria-labelledby="animals-title">
          <h2 id="animals-title" className={cx(CARD_TITLE, 'mb-2')}>
            {t('animals', { count: animals.length })}
          </h2>
          <ul className="m-0 grid list-none gap-3 p-0">
            {animals.map((animal) => (
              <AnimalLine key={animal.id} animal={animal} token={token} />
            ))}
          </ul>
        </section>
      ) : null}

      <Notes view={view} token={token} onNote={onNote} onClosed={onClosed} />

      <section aria-labelledby="doubt-title" className="grid justify-items-start gap-2 border-t border-line pt-5">
        <h2 id="doubt-title" className="m-0 font-display text-h4 font-semibold text-ink">
          {t('doubt.title')}
        </h2>
        <p className="m-0 text-ui text-ink-2">{t('doubt.body')}</p>
        <Link href="/dangers" className={buttonClasses({ variant: 'secondary', wrap: true })}>
          {t('doubt.action')}
        </Link>
      </section>

      <p className="m-0 text-meta text-ink-2">
        {t(owner ? 'sharedWith' : 'sharedWithOwner', { name: owner ?? '' })}{' '}
        <Link href="/confidentialite" className="text-ink-2 underline underline-offset-[0.18em] hover:text-ink">
          {t('privacy')}
        </Link>
      </p>
    </div>
  );
}

function CareLine({
  care,
  animal,
  timeZone,
  checkable,
  disabled,
  yesterday,
  error,
  onToggle,
}: {
  care: SharedCare;
  animal: string;
  timeZone: string;
  checkable: boolean;
  disabled: boolean;
  yesterday: boolean;
  error: string | null;
  onToggle: ScreenProps['onToggle'];
}) {
  const t = useTranslations('careGuest');
  const locale = useLocale();
  const done = care.status === 'done';
  const visit = care.type === 'vet_appointment';
  const skipped = care.status === 'skipped';
  // Ce que la personne propriétaire a noté elle-même se lit, sans se défaire d'ici.
  const box = checkable && !visit && !skipped && (care.type === 'routine' || care.type === 'medication');
  const held = done && !care.mine;
  const state = skipped ? t('state.skipped') : held ? t('state.doneAlready') : done ? t('state.done') : visit ? t('state.visit') : yesterday || care.late ? t('state.late') : null;
  const text = (
    <span className="min-w-0 flex-1 py-2">
      <span className={cx('block leading-6 font-medium wrap-anywhere text-ink', done && 'text-ink-2')}>{care.title}</span>
      <span className="block text-ui text-ink-2">
        <span className="font-mono">{formatTime(care.date, locale, timeZone)}</span>
        {state ? (
          <span className={cx('font-medium', done ? 'text-ok' : !visit && !skipped ? 'text-warn' : 'text-ink-2')}>
            {' · '}
            {state}
          </span>
        ) : null}
      </span>
      {care.detail ? <span className="block text-ui whitespace-pre-line wrap-anywhere text-ink-2">{care.detail}</span> : null}
    </span>
  );

  return (
    <li className="border-t border-line first:border-t-0">
      {box ? (
        <label className={cx('flex min-h-14 items-start gap-3 rounded-control', !held && !disabled && 'cursor-pointer')}>
          <span className="relative mt-3 inline-flex size-8 shrink-0">
            <input
              type="checkbox"
              checked={done}
              disabled={held || disabled}
              onChange={(event) => onToggle(care, event.target.checked)}
              aria-label={`${care.title}, ${animal}, ${formatTime(care.date, locale, timeZone)}`}
              className="peer size-8 appearance-none rounded-full border-2 border-line-field bg-surface transition-colors checked:border-accent checked:bg-accent disabled:opacity-60"
            />
            <svg viewBox="0 0 28 28" aria-hidden="true" className="pointer-events-none absolute inset-0 text-on-accent opacity-0 peer-checked:opacity-100">
              <path d="m7.5 14.5 4.5 4.5 8.5-9.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {text}
        </label>
      ) : (
        <div className="flex min-h-14 items-start">{text}</div>
      )}
      {error ? (
        <p role="alert" className="m-0 pb-2 text-ui font-medium text-danger">
          {error}
        </p>
      ) : null}
    </li>
  );
}

/** Au-delà, les consignes se replient pour laisser les soins à portée de pouce. */
const LONG_TEXT = 220;

function Instructions({ text }: { text: string }) {
  const t = useTranslations('careGuest');
  const long = text.length > LONG_TEXT || text.split('\n').length > 5;
  const [open, setOpen] = useState(false);
  return (
    <Card as="section" aria-labelledby="instructions-title">
      <h2 id="instructions-title" className={cx(CARD_TITLE, 'mb-2')}>
        {t('instructions')}
      </h2>
      <p id="instructions-text" className={cx('m-0 text-body whitespace-pre-line wrap-anywhere text-ink', long && !open && 'line-clamp-5')}>
        {text}
      </p>
      {long ? (
        <Button variant="quiet" size="sm" className="-ml-3 mt-1 max-w-none! min-h-11" aria-expanded={open} aria-controls="instructions-text" onClick={() => setOpen((value) => !value)}>
          {t(open ? 'showLess' : 'showAll')}
        </Button>
      ) : null}
    </Card>
  );
}

function AnimalLine({ animal, token }: { animal: SharedAnimal; token: string }) {
  const t = useTranslations('careGuest');
  const tAll = useTranslations();
  const locale = useLocale();
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!animal.hasPhoto) return;
    let stale = false;
    sharedPhoto(token, animal.id)
      .then((result) => {
        if (!stale) setPhoto(result.photo);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [animal.id, animal.hasPhoto, token]);

  const species = speciesLabel(animal.species, locale, tAll);
  const kind = silhouetteKindOf(animal.species?.group, undefined, animal.species?.category);

  return (
    <li data-place={placeOf(kind)} className="flex items-center gap-3 rounded-card bg-tint p-3">
      {photo ? (
        <Figure src={photo} alt={t('photoAlt', { name: animal.name })} userPhoto ratio="1/1" fallbackKind={kind} sizes="64px" className="size-16 shrink-0" />
      ) : (
        <Figure ratio="1/1" fallbackKind={kind} className="size-16 shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className="m-0 font-display text-h4 font-semibold wrap-anywhere text-ink">{animal.name}</p>
        {species ? <p className="m-0 text-ui text-ink-2">{species}</p> : null}
        <Link href={speciesPath(animal.speciesId)} aria-label={t('speciesLinkFor', { name: animal.name })} className="inline-flex min-h-11 items-center text-ui text-accent-text underline underline-offset-2">
          {t('speciesLink')}
        </Link>
      </div>
    </li>
  );
}

function Notes({ view, token, onNote, onClosed }: { view: CareShareView; token: string; onNote: ScreenProps['onNote']; onClosed: ScreenProps['onClosed'] }) {
  const t = useTranslations('careGuest');
  const locale = useLocale();
  const [text, setText] = useState('');
  const [animalId, setAnimalId] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; failed: boolean } | null>(null);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const note = text.trim();
    if (!note) {
      setStatus({ text: t('note.empty'), failed: true });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      onNote(await leaveSharedNote(token, note, animalId || null));
      setText('');
      setStatus({ text: t('note.sent'), failed: false });
    } catch (err) {
      const failure = problemOf(err);
      if (isClosed(failure)) onClosed(failure);
      else {
        const tooMany = err instanceof ApiError && err.code === 'CARE_SHARE_NOTES';
        setStatus({ text: t(tooMany ? 'errors.notesLimit' : failure === 'offline' ? 'errors.noteOffline' : failure === 'busy' ? 'errors.busy' : 'errors.note'), failed: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const name = (id: string | null) => view.animals.find((animal) => animal.id === id)?.name;

  return (
    <Card as="section" aria-labelledby="note-title">
      <h2 id="note-title" className={cx(CARD_TITLE, 'mb-3')}>
        {view.contactName ? t('note.titleFor', { name: view.contactName }) : t('note.title')}
      </h2>
      <form onSubmit={(event) => void send(event)} className="grid gap-3" noValidate>
        <Field label={t('note.label')} hint={t('note.hint')}>
          <textarea rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        {view.animals.length > 1 ? (
          <Field label={t('note.about')}>
            <select value={animalId} onChange={(event) => setAnimalId(event.target.value)}>
              <option value="">{t('note.everyone')}</option>
              {view.animals.map((animal) => (
                <option key={animal.id} value={animal.id}>
                  {animal.name}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <Button type="submit" loading={busy} className="justify-self-start">
          {t('note.send')}
        </Button>
        <p role="status" className={cx('m-0 text-ui font-medium empty:hidden', status?.failed ? 'text-danger' : 'text-ok')}>
          {status?.text}
        </p>
      </form>
      {view.notes.length > 0 ? (
        <>
          <h3 className="m-0 mt-4 mb-1 text-ui font-semibold text-ink">{t('note.history')}</h3>
          <ul className="m-0 grid list-none p-0">
            {view.notes.map((note) => (
              <li key={note.id} className="border-t border-line py-2">
                <p className="m-0 text-body whitespace-pre-line wrap-anywhere text-ink">{note.note}</p>
                <p className="m-0 text-meta text-ink-2">
                  <span className="font-mono">{formatMoment(note.createdAt, locale, view.timeZone)}</span>
                  {name(note.animalId) ? ` · ${name(note.animalId)}` : null}
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Card>
  );
}
