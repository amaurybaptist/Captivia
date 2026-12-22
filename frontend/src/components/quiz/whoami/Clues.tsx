'use client';

import { useTranslations } from 'next-intl';
import { Figure, cx } from '@/components/ui';
import { companionImage } from '@/lib/quiz/companions/bank';
import type { WhoAmICopy } from '@/lib/quiz/who-am-i/i18n';
import { cluesOf } from '@/lib/quiz/who-am-i/clues';
import type { Riddle } from '@/lib/quiz/who-am-i/types';
import { photoOf } from '../photo';

/** La photo d'une énigme. Avant la réponse, le crédit reste sans lien : la page source nomme l'animal. */
export function RiddlePhoto({ riddle, revealed }: { riddle: Riddle; revealed: boolean }) {
  const t = useTranslations('whoAmI');
  const image = companionImage(riddle.photo, '');
  const animal = { taxon: riddle.scientificName, name: riddle.name, sheetId: null, wikipediaUrl: '', adwUrl: null, image };
  return (
    <div className="grid gap-2 sm:max-w-md">
      <Figure {...photoOf(animal, revealed ? riddle.name : t('photoAlt'))} ratio="4/3" sizes="(min-width: 640px) 28rem, 100vw" creditPlacement={revealed ? 'caption' : 'external'} />
      {revealed ? null : (
        <p className="m-0 font-mono text-meta text-ink-2">
          © {image.creator} · {image.licenseName}
        </p>
      )}
    </div>
  );
}

/** Les indices lus, dans l'ordre ; le dernier arrivé est marqué. */
export default function Clues({ riddle, copy, count, over = false }: { riddle: Riddle; copy: WhoAmICopy; count: number; over?: boolean }) {
  const clues = cluesOf(riddle, count);
  return (
    <ol className="m-0 grid list-none gap-3 p-0">
      {clues.map((clue, index) => (
        <li key={clue.kind} data-clue={clue.kind} className={cx('grid gap-1 border-l-2 pl-3', !over && index === clues.length - 1 ? 'border-accent' : 'border-line')}>
          <h3 className="m-0 font-sans text-ui font-medium text-ink-2">{copy.clues[clue.kind]}</h3>
          {clue.kind === 'photo' ? (
            <RiddlePhoto riddle={riddle} revealed={over} />
          ) : (
            <p className={cx('m-0 max-w-prose text-body text-ink', clue.kind === 'latin' && 'latin font-mono')}>{clue.text}</p>
          )}
        </li>
      ))}
    </ol>
  );
}
