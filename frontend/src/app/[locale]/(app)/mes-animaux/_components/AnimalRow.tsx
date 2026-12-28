import { useTranslations } from 'next-intl';
import AnimalPhoto from '@/components/ui/AnimalPhoto';
import { AnimalSilhouette, Badge, type SilhouetteKind } from '@/components/ui';
import { Link } from '@/i18n/navigation';

interface Props {
  animalId: string;
  name: string;
  latin?: string;
  /** Sexe et âge, déjà mis en forme. */
  detail?: string;
  group?: string;
  photo?: string;
  kind: SilhouetteKind;
  href: string;
}

/** Une ligne par animal, quand les cartes ne tiendraient plus à l'écran : vignette, nom, espèce. */
export default function AnimalRow({ animalId, name, latin, detail, group, photo, kind, href }: Props) {
  const t = useTranslations();
  return (
    <div className="relative flex min-h-16 items-center gap-3 px-4 py-2.5 text-ink transition-colors hover:bg-sunken">
      {photo ? (
        <AnimalPhoto animalId={animalId} src={photo} alt={t('today.photoAlt', { name })} openLabel={t('animals.photo.viewFull', { name })} unavailableLabel={t('animals.photo.unavailable')} className="size-16 shrink-0 rounded-control" fallbackKind={kind} compact />
      ) : (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-control bg-sunken text-ink-2">
          <AnimalSilhouette kind={kind} size={30} />
        </span>
      )}
      <Link href={href} className="flex min-w-0 flex-1 items-center gap-3 text-ink no-underline after:absolute after:inset-0 after:content-['']">
        <span className="grid min-w-0 flex-1">
          <span className="text-body font-semibold break-words">{name}</span>
          <span className="text-ui text-ink-2">
            {latin ? (
              <i lang="la" className="latin">
                {latin}
              </i>
            ) : null}
            {latin && detail ? ' · ' : null}
            {detail}
          </span>
        </span>
        {group ? <Badge tone="neutral">{group}</Badge> : null}
      </Link>
    </div>
  );
}
