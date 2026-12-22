import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { Animal } from '@/lib/api';
import { formatDay } from '@/lib/dates';
import { animalDetailPath } from '@/lib/platform';

/** Animaux archivés : hors du quotidien, leur carnet reste à portée. */
export default function ArchivedAnimals({ animals }: { animals: Animal[] }) {
  const t = useTranslations();
  const locale = useLocale();
  return (
    <section aria-labelledby="archived-animals-title" className="grid gap-3 border-t border-line pt-6">
      <h2 id="archived-animals-title" className="m-0 font-display text-h3 font-semibold text-ink">
        {t('animals.archive.listTitle')}
      </h2>
      <ul className="m-0 grid list-none gap-px overflow-hidden rounded-card border border-line bg-line p-0">
        {animals.map((animal) => (
          <li key={animal.id} className="bg-surface">
            <Link
              href={animalDetailPath(animal.id)}
              className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-ink no-underline transition-colors hover:bg-sunken"
            >
              <span className="min-w-0 font-medium break-words">{animal.name}</span>
              <span className="text-ui text-ink-2">
                {/* La date est celle de l'archivage : dite telle quelle, elle ne passe pas pour celle du décès. */}
                {animal.archiveReason === 'deceased' || animal.archiveReason === 'rehomed' ? <>{t(`animals.archive.status.${animal.archiveReason}`)} · </> : null}
                {t('animals.archive.since', { date: formatDay(animal.archivedAt, locale) ?? '' })}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
