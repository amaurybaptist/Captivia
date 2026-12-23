import { AnimalSilhouette, Badge, type SilhouetteKind } from '@/components/ui';
import { Link } from '@/i18n/navigation';

interface Props {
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
export default function AnimalRow({ name, latin, detail, group, photo, kind, href }: Props) {
  return (
    <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-2.5 text-ink no-underline transition-colors hover:bg-sunken">
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- photo de l'utilisateur (data URL ou adresse libre)
        <img src={photo} alt="" loading="lazy" className="size-12 shrink-0 rounded-control object-cover" />
      ) : (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-control bg-sunken text-ink-2">
          <AnimalSilhouette kind={kind} size={30} />
        </span>
      )}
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
  );
}
