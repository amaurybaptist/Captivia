'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui';
import { communityErrorKey, type CommunityErrorKey, type Page } from '@/lib/community';

interface ListState<T> {
  key: string;
  items: T[];
  cursor: string | null;
  error: CommunityErrorKey | null;
  /** Erreur brute de la première page (statut 404 d'un profil…). */
  raw: unknown;
  /** Lecture de la première page. */
  at: number;
}

/**
 * Liste paginée par curseur (fil, publications d'un membre, journal) : première page à chaque
 * changement de `key` (filtres), suite par `loadMore()`. Les éléments déjà affichés restent en
 * place pendant le chargement de la suite. `restored` : liste déjà lue, rendue telle quelle au montage
 * (retour d'une publication), sans nouvelle requête.
 */
export function useCursorList<T extends { id: string }>(
  key: string | null,
  fetchPage: (cursor: string | null) => Promise<Page<T>>,
  restored?: { items: T[]; cursor: string | null; at: number } | null,
) {
  const [state, setState] = useState<ListState<T> | null>(() =>
    key !== null && restored ? { key, items: restored.items, cursor: restored.cursor, error: null, raw: null, at: restored.at } : null,
  );
  const restoredKey = useRef(state?.key ?? null);
  // Suite en cours et son échec, liés à leurs filtres : la liste suivante n'en hérite pas.
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ key: string; error: CommunityErrorKey } | null>(null);
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    fetchRef.current = fetchPage;
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return;
    if (attempt === 0 && restoredKey.current === key) return;
    restoredKey.current = null;
    let cancelled = false;
    fetchRef
      .current(null)
      .then((page) => {
        if (!cancelled) setState({ key, items: page.items, cursor: page.nextCursor, error: null, raw: null, at: Date.now() });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ key, items: [], cursor: null, error: communityErrorKey(err), raw: err, at: Date.now() });
      });
    return () => {
      cancelled = true;
    };
  }, [key, attempt]);

  const current = state && state.key === key ? state : null;
  const loadingMore = loadingKey !== null && loadingKey === key;

  const loadMore = useCallback(async () => {
    if (!current?.cursor || loadingMore) return;
    setLoadingKey(current.key);
    setFailed(null);
    try {
      const page = await fetchRef.current(current.cursor);
      setState((prev) =>
        prev && prev.key === current.key
          ? {
              ...prev,
              // Dédoublonnage : une publication peut glisser d'une page à l'autre.
              items: [...prev.items, ...page.items.filter((item) => !prev.items.some((p) => p.id === item.id))],
              cursor: page.nextCursor,
            }
          : prev,
      );
    } catch (err) {
      setFailed({ key: current.key, error: communityErrorKey(err) });
    } finally {
      setLoadingKey((prev) => (prev === current.key ? null : prev));
    }
  }, [current, loadingMore]);

  const update = useCallback((fn: (items: T[]) => T[]) => {
    setState((prev) => (prev ? { ...prev, items: fn(prev.items) } : prev));
  }, []);

  return {
    loading: key !== null && current === null,
    items: current?.items ?? [],
    cursor: current?.cursor ?? null,
    hasMore: Boolean(current?.cursor),
    error: current?.error ?? null,
    rawError: current?.raw ?? null,
    loadingMore,
    moreError: failed !== null && failed.key === key ? failed.error : null,
    /** Quand la première page a été lue. */
    readAt: current?.at ?? 0,
    loadMore,
    retry: () => {
      setState(null);
      setAttempt((n) => n + 1);
    },
    update,
  };
}

const AUTOLOAD_KEY = 'captivia.community.autoload';

function readAutoload(): boolean {
  try {
    return localStorage.getItem(AUTOLOAD_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Pagination accessible : bouton « Voir plus » toujours présent, chargement automatique en
 * option (interrupteur mémorisé), annonce du nombre d'éléments affichés.
 */
export function LoadMore({
  count,
  hasMore,
  loading,
  error,
  onLoadMore,
  allowAuto = true,
  endMark = false,
}: {
  count: number;
  hasMore: boolean;
  loading: boolean;
  error: CommunityErrorKey | null;
  onLoadMore: () => void;
  allowAuto?: boolean;
  /** « Vous êtes à jour » au bout de la liste : seulement là où l'on vient lire des nouveautés. */
  endMark?: boolean;
}) {
  const t = useTranslations('community');
  const switchId = useId();
  const [preferred, setPreferred] = useState(false);
  // Préférence prise dans le fil : elle ne vaut pas pour une liste qui ne propose pas la case.
  const auto = allowAuto && preferred;
  const sentinel = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  });

  useEffect(() => {
    // Préférence lue après l'hydratation (le rendu serveur ne connaît pas localStorage).
    const stored = readAutoload();
    if (stored) {
      const id = window.setTimeout(() => setPreferred(true), 0);
      return () => window.clearTimeout(id);
    }
  }, []);

  useEffect(() => {
    if (!auto || !hasMore || loading || error || !sentinel.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMoreRef.current();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [auto, hasMore, loading, error]);

  const toggleAuto = (value: boolean) => {
    setPreferred(value);
    try {
      localStorage.setItem(AUTOLOAD_KEY, value ? '1' : '0');
    } catch {
      // préférence non mémorisée
    }
  };

  const shown = (
    <p className="sr-only" role="status" aria-live="polite">
      {t('list.shown', { count })}
    </p>
  );
  // Rien à charger ni à dire : pas de bloc vide sous la liste.
  if (!hasMore && !error && !endMark) return shown;
  return (
    <div className="grid justify-items-center gap-3 pt-2">
      {shown}
      {error ? (
        <p role="alert" className="m-0 text-ui font-medium text-danger">
          {t(`errors.${error}.title`)}
        </p>
      ) : null}
      {hasMore ? (
        <>
          <div ref={sentinel} aria-hidden="true" />
          <Button variant="secondary" onClick={onLoadMore} loading={loading}>
            {t('list.more')}
          </Button>
          {allowAuto ? (
            <label htmlFor={switchId} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-meta text-ink-2">
              <input id={switchId} type="checkbox" checked={auto} onChange={(e) => toggleAuto(e.target.checked)} />
              {t('list.auto')}
            </label>
          ) : null}
        </>
      ) : endMark && count > 0 ? (
        <p className="m-0 font-mono text-meta text-ink-2">{t('list.end')}</p>
      ) : null}
    </div>
  );
}
