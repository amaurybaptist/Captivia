import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { StartGuestLink } from '@/components/guest/StartGuestLink';
import type { OfferCell } from '@/lib/offer';
import Badge from '@/components/ui/Badge';
import { buttonClasses } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import ExternalLink from '@/components/ui/ExternalLink';
import Figure from '@/components/ui/Figure';
import LicenseLabel from '@/components/ui/LicenseLabel';
import { PremiumBadge } from '@/components/ui/Pills';
import SectionHeader from '@/components/ui/SectionHeader';
import { PHOTOS, photoSources } from '@/content/photos';
import { HealthRecordPreview, RemindersPreview, SpeciesPreview } from './AppPreviews';
import {
  faqContent,
  finalContent,
  galleryContent,
  heroContent,
  moreContent,
  offerContent,
  paperContent,
  profilesContent,
  searchContent,
  tourContent,
  trustContent,
  type Action,
  type TrustKey,
} from './content';
import PlaceScene from '@/components/ui/PlaceScene';
import type { Place } from '@/lib/place';
import { DayScene } from './DayScene';
import { HabitatShowcase } from './HabitatShowcase';
import { SpeciesSearch } from './SpeciesSearch';

/*
 * Mise en forme de l'accueil, section par section ; ce qui est dit vient de `content.ts`. Ordre de
 * lecture : accroche et aperçu réel → « et chez moi ? » (gecko, aquarium, vieux chien) → pourquoi pas
 * du papier → atelier d'habitat, carnet, rappels, fiches, puis le reste en une ligne chacun →
 * espèces → offre → confiance → recherche → questions → dernier appel.
 *
 * Composants importés fichier par fichier, ici et dans les aperçus : un import du barillet
 * `@/components/ui` depuis un composant serveur envoie au navigateur tous ses composants client.
 */

type Props = { locale: string };

/** Bouton-lien de la landing : le libellé peut passer à la ligne sur 320 px (de, pt). */
const cta = (variant: 'primary' | 'secondary' = 'primary') =>
  buttonClasses({ variant, size: 'lg', className: 'text-center whitespace-normal!' });

/** Essai sans compte (page préchargée quand on s'en approche) et connexion (jamais préchargée). */
function Actions({ primary, secondary }: { primary: Action; secondary: Action }) {
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      <StartGuestLink className={cta()}>{primary.label}</StartGuestLink>
      <Link href={secondary.href} prefetch={false} className={cta('secondary')}>
        {secondary.label}
      </Link>
    </div>
  );
}

function ArrowLink({ href, label, className }: Action & { className?: string }) {
  return (
    <Link href={href} prefetch={false} className={cx('inline-flex min-h-11 items-center gap-2 text-accent-text no-underline hover:text-ink', className)}>
      <span className="underline decoration-1 underline-offset-4">{label}</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}

function Section({
  id,
  labelledBy,
  tone = 'paper',
  className,
  children,
}: {
  id?: string;
  labelledBy: string;
  tone?: 'paper' | 'surface' | 'sunken';
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cx(
        'cv-deferred border-t border-line py-12 sm:py-18',
        tone === 'surface' && 'bg-surface',
        tone === 'sunken' && 'bg-sunken',
        className,
      )}
    >
      <div className="cv-container">{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------------------------- */

export async function Hero({ locale }: Props) {
  const hero = await heroContent(locale);
  const { author, license, sourceUrl } = PHOTOS.dogRiver.credit;

  return (
    <section aria-labelledby="landing-title" className="overflow-hidden">
      <div className="cv-container grid gap-x-12 gap-y-7 pt-6 pb-14 sm:gap-y-10 sm:pt-12 lg:grid-cols-12 lg:items-center lg:pt-10 lg:pb-20">
        <div className="lg:col-span-6">
          <h1 id="landing-title" className="m-0 text-display text-ink">
            <span className="block">{hero.titleLead}</span>
            <span className="block text-accent-text">{hero.titleRest}</span>
          </h1>
          <p className="mt-4 mb-0 max-w-[34rem] sm:mt-6 text-body text-ink-2 sm:text-[1.125rem] sm:leading-relaxed">{hero.lead}</p>
          <Actions primary={hero.primary} secondary={hero.secondary} />
          <p className="mt-4 mb-0 text-ui text-ink-2">{hero.reassurance}</p>
          <p className="mt-1 mb-0 hidden text-ui text-ink-2 sm:block">{hero.species}</p>
        </div>

        <div className="grid min-w-0 gap-2 lg:col-span-6">
          <DayScene stops={hero.scene.stops} legend={hero.scene.legend} alt={hero.scene.alt} />
          <p className="m-0 text-meta text-ink-2">
            {hero.scene.credit}
            {' · '}
            <ExternalLink href={sourceUrl} className="cv-hit underline decoration-1 underline-offset-2">
              {author}
            </ExternalLink>
            {' · '}
            <LicenseLabel license={license} />
          </p>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------------------------- */

const PROFILE_PLACE: Record<string, Place> = { gecko: 'desert', aquarium: 'water', dog: 'dog' };

export async function Profiles({ locale }: Props) {
  const { title, items } = await profilesContent(locale);
  return (
    <Section labelledBy="landing-profiles" tone="surface">
      <SectionHeader level={2} id="landing-profiles" title={title} />
      <ul className="m-0 mt-8 grid list-none gap-5 p-0 md:grid-cols-3">
        {items.map((item) => (
          <li key={item.key} data-place={PROFILE_PLACE[item.key]} className="flex flex-col overflow-hidden rounded-card bg-tint">
            <PlaceScene place={PROFILE_PLACE[item.key]} sizes="(min-width: 768px) 30vw, 100vw" className="aspect-[8/5]" />
            <div className="grid flex-1 content-start gap-3 px-5 pt-5 pb-6">
            <h3 className="m-0 text-h3 text-ink">{item.title}</h3>
            <ul className="m-0 grid list-none gap-0 p-0">
              {item.points.map((point) => (
                <li key={point} className="border-t border-line py-3 text-body text-ink-2">
                  {point}
                </li>
              ))}
            </ul>
            <ArrowLink {...item.action} />
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

export async function Paper({ locale }: Props) {
  const { title, items, note } = await paperContent(locale);
  return (
    <Section labelledBy="landing-paper">
      <SectionHeader level={2} id="landing-paper" title={title} />
      <ul className="m-0 mt-8 grid list-none gap-8 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item) => (
          <li key={item.key} className="grid content-start gap-2">
            <h3 className="m-0 text-h4 text-ink">{item.title}</h3>
            <p className="m-0 text-body text-ink-2">{item.body}</p>
          </li>
        ))}
      </ul>
      <p className="mt-8 mb-0 text-body text-ink">{note}</p>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

function TourRow({
  label,
  title,
  body,
  preview,
  reverse = false,
}: {
  label: string;
  title: string;
  body: string;
  preview: ReactNode;
  reverse?: boolean;
}) {
  return (
    <li className="grid items-center gap-x-12 gap-y-6 lg:grid-cols-12">
      <div className={cx('lg:col-span-5', reverse && 'lg:order-2 lg:col-start-8')}>
        <p className="m-0 text-ui text-ink-2">{label}</p>
        <h3 className="mt-3 mb-0 text-h3 text-ink">{title}</h3>
        <p className="mt-3 mb-0 max-w-[32rem] text-body text-ink-2">{body}</p>
      </div>
      <div className={cx('min-w-0 lg:col-span-7', reverse && 'lg:order-1 lg:col-start-1 lg:row-start-1')}>{preview}</div>
    </li>
  );
}

export async function TourMore({ locale }: Props) {
  const { title, items } = await moreContent(locale);
  return (
    <div className="mt-12 sm:mt-18">
      <h3 id="landing-more" className="m-0 border-t border-line-strong pt-4 text-h3 text-ink">
        {title}
      </h3>
      <ul aria-labelledby="landing-more" className="m-0 mt-2 grid list-none gap-x-12 p-0 lg:grid-cols-2">
        {items.map((item) => (
          <li key={item.key} className="grid content-start gap-1 border-b border-line py-4 lg:last:odd:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h4 className="m-0 font-display text-h4 font-semibold text-ink">
                {item.href ? <ArrowLink href={item.href} label={item.title} /> : <span className="inline-flex min-h-11 items-center">{item.title}</span>}
              </h4>
              {item.soon ? (
                <Badge tone="accent" dot>
                  {item.soon}
                </Badge>
              ) : (
                <span className="font-mono text-meta text-ink-2">{item.access}</span>
              )}
            </div>
            <p className="m-0 text-body text-ink-2">{item.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function Tour({ locale }: Props) {
  const tour = await tourContent(locale);
  return (
    <Section labelledBy="landing-tour" tone="surface">
      <SectionHeader level={2} id="landing-tour" title={tour.title} description={tour.intro} />
      <ol className="m-0 mt-12 grid list-none gap-12 p-0 sm:gap-18">
        <li>
          <HabitatShowcase locale={locale} />
        </li>
        <TourRow {...tour.record} preview={<HealthRecordPreview locale={locale} />} />
        <TourRow reverse {...tour.reminders} preview={<RemindersPreview locale={locale} />} />
        <TourRow {...tour.species} preview={<SpeciesPreview locale={locale} />} />
      </ol>
      <TourMore locale={locale} />
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

export async function Gallery({ locale }: Props) {
  const { title, body, items } = await galleryContent(locale);
  return (
    <Section labelledBy="landing-gallery">
      <SectionHeader level={2} id="landing-gallery" title={title} description={body} />
      <ul className="m-0 mt-8 grid list-none grid-cols-2 gap-x-4 gap-y-6 p-0 md:grid-cols-4">
        {items.map(({ key, kind, position, name, alt }) => (
          <li key={key}>
            <Figure
              {...photoSources(key)}
              alt={alt}
              caption={name}
              ratio="4/3"
              fallbackKind={kind}
              objectPosition={position}
              sizes="(min-width: 1200px) 285px, (min-width: 768px) 24vw, 48vw"
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

function Mark({ included, label }: { included: boolean; label: string }) {
  return included ? (
    <svg viewBox="0 0 16 16" className="mx-auto size-4 text-ok" aria-label={label} role="img">
      <path d="M3.5 8.4 6.6 11.4 12.6 4.8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" className="mx-auto size-4 text-ink-3" aria-label={label} role="img">
      <path d="M4.5 8h7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export async function Offer({ locale }: Props) {
  const offer = await offerContent(locale);
  const { labels } = offer;
  const cell = (value: OfferCell): ReactNode => {
    if (value === 'one') return <span className="font-mono">1</span>;
    if (value === 'unlimited') return labels.unlimited;
    return <Mark included={value} label={value ? labels.included : labels.notIncluded} />;
  };
  return (
    <Section labelledBy="landing-offer" tone="sunken">
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 id="landing-offer" className="m-0 text-h2 text-ink">
            {offer.title}
          </h2>
          <p className="mt-4 mb-0 text-body text-ink-2">
            {offer.intro}
          </p>
          <p className="mt-4 mb-0 border-l border-line-strong pl-4 text-ui text-ink">{offer.keepData}</p>
          <StartGuestLink className={cx(cta(), 'mt-8')}>{offer.action.label}</StartGuestLink>
        </div>
        <div className="min-w-0 lg:col-span-8">
          <div className="rounded-card border border-line bg-surface">
            <table className="w-full table-fixed border-collapse text-ui wrap-break-word hyphens-auto">
              <caption className="sr-only">{offer.caption}</caption>
              <colgroup>
                <col className="w-[34%] sm:w-[40%]" />
                <col />
                <col />
                <col />
              </colgroup>
              <thead>
                <tr className="border-b border-line-strong align-top">
                  <th scope="col" className="p-3 text-left font-normal sm:p-4">
                    <span className="sr-only">{offer.featureColumn}</span>
                  </th>
                  {offer.plans.map((plan) => (
                    <th key={plan.key} scope="col" className="px-1 py-3 text-center font-normal last:pr-2 sm:p-4 sm:last:pr-4">
                      <span className="block font-display text-ui font-semibold text-ink sm:text-h4">
                        {plan.key === 'premium' ? (
                          <>
                            <span className="sm:hidden">{plan.name}</span>
                            <span className="hidden sm:inline">
                              <PremiumBadge label={plan.name} />
                            </span>
                          </>
                        ) : (
                          plan.name
                        )}
                      </span>
                      <span className="mt-1 block text-meta font-medium text-ink">{plan.price}</span>
                      <span className="mt-0.5 hidden text-meta text-ink-2 sm:block">{plan.hint}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {offer.rows.map((row) => (
                  <tr key={row.key} className="border-b border-line last:border-0">
                    <th scope="row" className="py-3 pr-2 pl-3 text-left text-meta font-normal text-ink sm:p-4 sm:text-ui">
                      {row.label}
                    </th>
                    {row.cells.map((value, i) => (
                      <td key={i} className="px-1 py-2 text-center text-meta text-ink sm:p-4 sm:text-ui">
                        {cell(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* L'en-tête n'a pas la place de ce détail sur téléphone ; sans app publiée, l'introduction le dit déjà. */}
          {offer.onSale ? <p className="mt-3 mb-0 text-meta text-ink-2 sm:hidden">{offer.plans[2].hint}</p> : null}
        </div>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

const TRUST_ICONS: Record<TrustKey, ReactNode> = {
  private: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="1.5" />
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
    </>
  ),
  europe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5s1.1-6.1 3.5-8.5Z" />
    </>
  ),
  noAds: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m6 6 12 12" />
    </>
  ),
};

export async function Trust({ locale }: Props) {
  const { title, items, action } = await trustContent(locale);
  return (
    <Section labelledBy="landing-trust">
      <SectionHeader level={2} id="landing-trust" title={title} />
      <ul className="m-0 mt-8 grid list-none gap-x-8 gap-y-8 p-0 md:grid-cols-3">
        {items.map((item) => (
          <li key={item.key} className="grid content-start gap-2">
            <svg viewBox="0 0 24 24" className="size-6 text-accent-text" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {TRUST_ICONS[item.key]}
            </svg>
            <h3 className="m-0 text-h4 text-ink">{item.title}</h3>
            <p className="m-0 text-body text-ink-2">{item.body}</p>
          </li>
        ))}
      </ul>
      <p className="mt-8 mb-0 text-ui">
        <Link href={action.href} prefetch={false} className="text-accent-text underline decoration-1 underline-offset-2">
          {action.label}
        </Link>
      </p>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

export async function SearchSection({ locale }: Props) {
  const { title, body } = await searchContent(locale);
  return (
    <Section labelledBy="landing-search" tone="surface">
      <div className="max-w-3xl">
        <h2 id="landing-search" className="m-0 text-h2 text-ink">
          {title}
        </h2>
        <p className="mt-3 mb-6 text-body text-ink-2">{body}</p>
        <SpeciesSearch />
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

export async function Faq({ locale }: Props) {
  const { title, items } = await faqContent(locale);
  return (
    <Section labelledBy="landing-faq">
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-12">
        <h2 id="landing-faq" className="m-0 text-h2 text-ink lg:col-span-4">
          {title}
        </h2>
        <div className="border-t border-line-strong lg:col-span-8">
          {items.map(({ key, question, answer }) => (
            <details key={key} className="group border-b border-line">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-h4 text-ink [&::-webkit-details-marker]:hidden">
                {question}
                <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-ink-2 transition-transform group-open:rotate-45" aria-hidden="true">
                  <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </summary>
              <p className="m-0 max-w-prose pb-5 text-body text-ink-2">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

/* -------------------------------------------------------------------------------------------- */

export async function FinalCta({ locale }: Props) {
  const { title, body, primary, secondary } = await finalContent(locale);
  return (
    <Section labelledBy="landing-final" tone="sunken">
      <div data-place="cat" className="overflow-hidden rounded-card bg-tint lg:grid lg:grid-cols-2">
        <PlaceScene place="cat" sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[8/5] lg:order-2 lg:aspect-auto" />
        <div className="px-5 py-7 sm:px-8 lg:px-10 lg:py-16">
        <h2 id="landing-final" className="m-0 text-h1 text-ink">
          {title}
        </h2>
        <p className="mt-4 mb-0 text-body text-ink-2">{body}</p>
        <Actions primary={primary} secondary={secondary} />
        </div>
      </div>
    </Section>
  );
}
