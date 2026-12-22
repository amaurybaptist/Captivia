'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Printer, Share2 } from 'lucide-react';
import { Alert, Button, buttonClasses } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { GAME_LEVELS, gameCards, isGood, judge, type DeckRound, type GameCard } from '@/lib/dangers/game';
import { dangersPath } from '@/lib/dangers/groups';
import { useIsNative } from '@/lib/platform';
import { FridgeList } from '../FridgeList';
import { LevelMark } from '../LevelMark';
import { FRIDGE_CSS, FRIDGE_PAGE_CSS } from '../fridge-styles';
import { shareFridgeList } from '../print';
import type { DangerTexts } from '../texts';
import { useDangerWords } from '../useDangerWords';
import { useDeckWords } from './useDeckWords';

/** Fin de partie : ce qu'il faut retenir pour cet animal, les réponses trop confiantes d'abord. */
export function DeckSummary({ round, texts, who, children }: { round: DeckRound; texts: DangerTexts; who: string; children: ReactNode }) {
  const t = useTranslations('dangerGame');
  const dangers = useTranslations('dangers.print');
  const locale = useLocale();
  const { or } = useDangerWords();
  const words = useDeckWords(round.group, texts, locale);
  const native = useIsNative();
  const heading = useRef<HTMLHeadingElement>(null);
  const fridge = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);
  const [failed, setFailed] = useState(false);
  const cards = new Map(gameCards(round.group).map((card) => [card.item.id, card]));
  const rank = { under: 0, over: 1, careful: 2, right: 2 };
  const rows = round.ids
    .map((id, index) => {
      const card = cards.get(id) as GameCard;
      return { card, answer: round.answers[index], verdict: judge(card.level, round.answers[index]) };
    })
    .sort((a, b) => rank[a.verdict] - rank[b.verdict] || GAME_LEVELS.indexOf(a.card.level) - GAME_LEVELS.indexOf(b.card.level));
  const right = rows.filter(({ verdict }) => isGood(verdict)).length;
  const under = rows.filter(({ verdict }) => verdict === 'under').length;

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'center' });
  }, []);

  const share = async () => {
    if (!fridge.current) return;
    setSharing(true);
    setFailed(false);
    try {
      await shareFridgeList(fridge.current, { lang: locale, title: dangers('title', { animal: or([round.group]) }), filename: `captivia-${round.group}.html` });
    } catch {
      setFailed(true);
    } finally {
      setSharing(false);
    }
  };

  return (
    <>
      <div className="noprint grid gap-10">
        <section aria-labelledby="deck-result" className="grid gap-4">
          <div className="grid gap-1">
            <h2 id="deck-result" ref={heading} tabIndex={-1} className="m-0 scroll-mt-24 font-display text-h2 font-semibold text-ink outline-none">
              {t('result', { right, total: rows.length })}
            </h2>
            {under ? <p className="m-0 text-body text-ink-2">{t('resultUnder', { count: under })}</p> : null}
          </div>
          <div className="flex flex-wrap gap-3">{children}</div>
        </section>

        <section aria-labelledby="deck-remember" className="grid gap-3">
          <h2 id="deck-remember" className="m-0 font-display text-h3 font-semibold text-ink">
            {t('remember', { who })}
          </h2>
          <ul className="m-0 list-none divide-y divide-line border-y border-line p-0">
            {rows.map(({ card, answer, verdict }) => (
              <li key={card.item.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-3">
                <span className="pt-0.5">
                  <LevelMark level={card.level} />
                </span>
                <div className="grid gap-0.5">
                  <p className="m-0 text-body text-ink">
                    <Link href={dangersPath(round.group, card.item.id)} className="font-semibold text-ink underline underline-offset-2">
                      {words.name(card)}
                    </Link>
                  </p>
                  <p className="m-0 text-ui text-ink">{t(`levels.${card.level}`)}</p>
                  {!isGood(verdict) ? (
                    <>
                      <p className="m-0 text-ui text-ink-2">{t('yourAnswer', { level: t(`levels.${answer}`) })}</p>
                      {card.level === 'safe_small' ? null : <p className="m-0 max-w-prose text-ui text-ink-2">{words.why(card)}</p>}
                    </>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <p className="m-0 max-w-prose text-ui text-ink-2">{t('reading')}</p>
        </section>

        <section aria-labelledby="deck-further" className="grid gap-3">
          <h2 id="deck-further" className="m-0 font-display text-h3 font-semibold text-ink">
            {t('further')}
          </h2>
          <div className="flex flex-wrap gap-3">
            <Link href={dangersPath(round.group)} className={buttonClasses({ variant: 'secondary', wrap: true })}>
              {t('allSheets', { animal: or([round.group]) })}
            </Link>
            <Button variant="secondary" loading={sharing} iconStart={native ? <Share2 size={16} strokeWidth={1.75} /> : <Printer size={16} strokeWidth={1.75} />} onClick={() => (native ? void share() : window.print())}>
              {dangers(native ? 'share' : 'button')}
            </Button>
          </div>
          {failed ? <Alert severity="warning" title={dangers('shareFailed')} /> : null}
        </section>
      </div>
      <div className="fridge-print">
        <style>{`${FRIDGE_CSS}@media print{${FRIDGE_PAGE_CSS}}`}</style>
        <FridgeList ref={fridge} selection={[round.group]} texts={texts} />
      </div>
    </>
  );
}
