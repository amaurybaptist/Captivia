/**
 * Contenu de l'accueil : ce qui est dit, dans quel ordre, avec quels liens et quelles valeurs.
 * Aucune mise en forme ici : `LandingSections.tsx` et les aperçus reçoivent ces objets et les dessinent,
 * on peut donc rhabiller la page sans toucher à un argument. Textes : `landing` (docs/MESSAGING.md).
 */
import { getTranslations } from 'next-intl/server';
import { formatNeed } from '@/components/habitat/studio/format';
import type { PhotoKey } from '@/content/photos';
import type { SilhouetteKind } from '@/components/ui/AnimalSilhouette';
import { COMMUNITY_BUILD_FLAG } from '@/lib/community-flag';
import { getHabitatSpecies } from '@/lib/habitat/studio/species';
import { LEGAL_ROUTES } from '@/lib/legal';
import { OFFER_FEATURES, type OfferCell } from '@/lib/offer';
import { FEATURES, type FeatureKey, type ShippedFeature } from '@/lib/shipped-features';
import { publishedStoreLinks } from '@/lib/store-links';

/** Entrée de l'app : elle propose l'essai sans compte (mode invité). */
export const APP_ENTRY = '/mes-animaux';
export const LOGIN = '/login';

export interface Action {
  label: string;
  href: string;
}

const landing = (locale: string) => getTranslations({ locale, namespace: 'landing' });

const HERO_MOMENTS = [
  { moment: 'morning', hour: 7, minute: 30 },
  { moment: 'day', hour: 13, minute: 0 },
  { moment: 'evening', hour: 19, minute: 0 },
] as const;

export async function heroContent(locale: string) {
  const t = await landing(locale);
  return {
    titleLead: t('hero.titleLead'),
    titleRest: t('hero.titleRest'),
    lead: t('hero.lead'),
    primary: { label: t('hero.ctaPrimary'), href: APP_ENTRY },
    secondary: { label: t('hero.ctaSecondary'), href: LOGIN },
    reassurance: t('hero.reassurance'),
    species: t('hero.species'),
    scene: {
      legend: t('hero.scene.legend'),
      alt: t('hero.scene.alt'),
      credit: t('hero.scene.credit'),
      stops: HERO_MOMENTS.map(({ moment, hour, minute }) => ({
        moment,
        time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: locale === 'en', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 1, hour, minute))),
        label: t(`hero.scene.${moment}.label`),
        title: t(`hero.scene.${moment}.title`),
        detail: t(`hero.scene.${moment}.detail`),
      })),
    },
  };
}

/** Trois foyers très différents ; les chiffres viennent des données sourcées de l'atelier. */
export async function profilesContent(locale: string) {
  const t = await landing(locale);
  const gecko = getHabitatSpecies('leopard')!;
  const neon = getHabitatSpecies('neon')!;
  const geckoValues = {
    basking: formatNeed(locale, gecko.air?.baskingMin, gecko.air?.baskingMax, '°C') ?? '',
    cool: formatNeed(locale, gecko.air?.coolMin, gecko.air?.coolMax, '°C') ?? '',
  };
  const neonValues = {
    litres: neon.minimum?.litres ?? 0,
    count: neon.minimum?.forCount ?? 0,
    temperature: formatNeed(locale, neon.water?.tempMin, neon.water?.tempMax, '°C') ?? '',
  };
  return {
    title: t('profiles.title'),
    items: [
      {
        key: 'gecko',
        title: t('profiles.gecko.title'),
        points: [t('profiles.gecko.settings', geckoValues), t('profiles.gecko.reminders'), t('profiles.gecko.weight')],
        action: { label: t('profiles.gecko.cta'), href: '/habitat?espece=leopard' },
      },
      {
        key: 'aquarium',
        title: t('profiles.aquarium.title'),
        points: [t('profiles.aquarium.size', neonValues), t('profiles.aquarium.water'), t('profiles.aquarium.settings', neonValues)],
        action: { label: t('profiles.aquarium.cta'), href: '/habitat?espece=neon' },
      },
      {
        key: 'dog',
        title: t('profiles.dog.title'),
        points: [t('profiles.dog.treatment'), t('profiles.dog.vaccines'), t('profiles.dog.print')],
        action: { label: t('profiles.dog.cta'), href: APP_ENTRY },
      },
    ],
  };
}

/** Ce que le papier ne fait pas. */
export async function paperContent(locale: string) {
  const t = await landing(locale);
  return {
    title: t('paper.title'),
    items: (['silent', 'drawer', 'answers', 'lost'] as const).map((key) => ({
      key,
      title: t(`paper.${key}.title`),
      body: t(`paper.${key}.body`),
    })),
    note: t('paper.note'),
  };
}

type MoreKey = Extract<FeatureKey, 'dangers' | 'sitter' | 'lost' | 'readings' | 'expenses' | 'quiz' | 'habitatGame' | 'dangerSort' | 'whoAmI'>;

/** Ce que l'app fait aussi, dans l'ordre d'utilité ; `account` : ce qu'il faut pour s'en servir. */
const MORE: { key: MoreKey; access: 'free' | 'account' }[] = [
  { key: 'dangers', access: 'free' },
  { key: 'sitter', access: 'account' },
  { key: 'lost', access: 'account' },
  { key: 'readings', access: 'free' },
  { key: 'expenses', access: 'free' },
  { key: 'habitatGame', access: 'free' },
  { key: 'dangerSort', access: 'free' },
  { key: 'whoAmI', access: 'free' },
  { key: 'quiz', access: 'free' },
];

export interface MoreItem {
  key: string;
  title: string;
  body: string;
  href?: string;
  /** Ce qu'il faut pour s'en servir ; absent quand la fonction n'est pas encore ouverte. */
  access?: string;
  soon?: string;
}

export async function moreContent(locale: string): Promise<{ title: string; items: MoreItem[] }> {
  const t = await landing(locale);
  const items: MoreItem[] = MORE.filter(({ key }) => FEATURES[key].shipped).map(({ key, access }) => ({
    key,
    title: t(`tour.more.${key}.title`),
    body: t(`tour.more.${key}.body`),
    href: (FEATURES[key] as ShippedFeature).href,
    access: t(`tour.more.${access}`),
  }));
  // La communauté n'est ouverte, donc reliée, qu'avec NEXT_PUBLIC_COMMUNITY_ENABLED=true.
  const open = COMMUNITY_BUILD_FLAG === 'on';
  items.push({
    key: 'community',
    title: t('tour.more.community.title'),
    body: t('tour.more.community.body'),
    ...(open ? { href: '/communaute', access: t('tour.more.account') } : { soon: t('tour.soon') }),
  });
  return { title: t('tour.more.title'), items };
}

export async function tourContent(locale: string) {
  const t = await landing(locale);
  const step = (key: 'record' | 'reminders' | 'species') => ({
    label: t(`tour.${key}.label`),
    title: t(`tour.${key}.title`),
    body: t(`tour.${key}.body`),
  });
  return {
    title: t('tour.title'),
    intro: t('tour.intro'),
    record: step('record'),
    reminders: step('reminders'),
    species: step('species'),
  };
}

const GALLERY: { key: PhotoKey; kind: SilhouetteKind; position?: string }[] = [
  { key: 'dogGoldenRetriever', kind: 'mammal', position: '40% 50%' },
  { key: 'catTabby', kind: 'mammal', position: '50% 30%' },
  { key: 'rabbitStraw', kind: 'mammal' },
  { key: 'budgerigars', kind: 'bird' },
  { key: 'beardedDragon', kind: 'reptile' },
  { key: 'neonTetra', kind: 'fish' },
  { key: 'horse', kind: 'mammal', position: '60% 50%' },
  { key: 'hen', kind: 'bird', position: '45% 50%' },
];

export async function galleryContent(locale: string) {
  const t = await landing(locale);
  return {
    title: t('gallery.title'),
    body: t('gallery.body'),
    items: GALLERY.map((item) => ({ ...item, name: t(`galleryNames.${item.key}`), alt: t(`photos.${item.key}`) })),
  };
}

/** L'accueil fait aussi partie de l'app installée : là, elle est forcément publiée. */
const inApp = () => process.env.NEXT_PUBLIC_MOBILE_BUILD === '1';
const appIsOut = () => inApp() || publishedStoreLinks().length > 0;

export async function offerContent(locale: string) {
  const [t, tp] = await Promise.all([landing(locale), getTranslations({ locale, namespace: 'plans' })]);
  // Premium s'achète dans l'application mobile : sans app publiée, on le dit, sans date ni prix.
  const onSale = appIsOut();
  return {
    title: t('offer.title'),
    intro: t(onSale ? 'offer.introPremium' : 'offer.introPremiumLater'),
    keepData: t('offer.keepData'),
    action: { label: t('offer.cta'), href: APP_ENTRY },
    caption: t('offer.caption'),
    featureColumn: t('offer.feature'),
    labels: { included: t('offer.included'), notIncluded: t('offer.notIncluded'), unlimited: tp('unlimited') },
    onSale,
    plans: [
      { key: 'guest', name: t('offer.guest'), price: t('offer.guestPrice'), hint: t('offer.guestHint') },
      { key: 'free', name: t('offer.free'), price: t('offer.freePrice'), hint: t('offer.freeHint') },
      {
        key: 'premium',
        name: t('offer.premium'),
        price: t(onSale ? 'offer.premiumPrice' : 'offer.premiumPriceLater'),
        hint: t(onSale ? 'offer.premiumHint' : 'offer.premiumHintLater'),
      },
    ],
    rows: OFFER_FEATURES.filter((feature) => !feature.detail).map((feature) => ({
      key: feature.key,
      label: tp(`features.${feature.key}`),
      cells: [feature.guest, feature.free, feature.premium] as OfferCell[],
    })),
  };
}

const TRUST_KEYS = ['private', 'europe', 'noAds'] as const;
export type TrustKey = (typeof TRUST_KEYS)[number];

export async function trustContent(locale: string) {
  const t = await landing(locale);
  return {
    title: t('trust.title'),
    items: TRUST_KEYS.map((key) => ({ key, title: t(`trust.${key}.title`), body: t(`trust.${key}.body`) })),
    action: { label: t('trust.privacyLink'), href: LEGAL_ROUTES.privacy },
  };
}

export async function searchContent(locale: string) {
  const t = await landing(locale);
  return { title: t('search.title'), body: t('search.body') };
}

const FAQ_KEYS = ['free', 'account', 'animals', 'vet', 'data', 'devices'] as const;

export async function faqContent(locale: string) {
  const t = await landing(locale);
  const stores = publishedStoreLinks();
  // Une app n'est nommée qu'une fois sa fiche en ligne (`src/lib/store-links.ts`).
  const platforms = new Intl.ListFormat(locale, { type: 'conjunction' }).format(stores.map((store) => store.platform));
  const complement: Partial<Record<(typeof FAQ_KEYS)[number], string>> = {
    free: t(appIsOut() ? 'faq.free.premium' : 'faq.free.premiumLater'),
    devices: [
      stores.length > 0 && t('faq.devices.apps', { platforms }),
      // Dans Safari, les notifications demandent d'installer le site (docs/AGENDA-ET-RAPPELS.md).
      !inApp() && !stores.some((store) => store.platform === 'iOS') && t('faq.devices.iphone'),
    ]
      .filter(Boolean)
      .join(' '),
  };
  return {
    title: t('faq.title'),
    items: FAQ_KEYS.map((key) => ({
      key,
      question: t(`faq.${key}.q`),
      answer: [t(`faq.${key}.a`), complement[key]].filter(Boolean).join(' '),
    })),
  };
}

export async function finalContent(locale: string) {
  const t = await landing(locale);
  return {
    title: t('final.title'),
    body: t('final.body'),
    primary: { label: t('final.cta'), href: APP_ENTRY },
    secondary: { label: t('final.secondary'), href: LOGIN },
  };
}
