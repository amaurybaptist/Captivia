import { useTranslations } from 'next-intl';
import { BedDouble, Droplets, PawPrint, ShieldCheck, Shovel, type LucideIcon } from 'lucide-react';

const ZONES = ['rest', 'refuge', 'eat', 'toilet', 'play'] as const;
const ICONS: Record<(typeof ZONES)[number], LucideIcon> = { rest: BedDouble, refuge: ShieldCheck, eat: Droplets, toilet: Shovel, play: PawPrint };

/** Un chien ou un chat vit dans la maison : des zones à répartir, pas une cage à coter. */
export function LivingZones({ category }: { category: 'dogs' | 'cats' }) {
  const t = useTranslations('guides.zones');
  return (
    <section aria-labelledby="guide-zones" className="grid gap-4">
      <h3 id="guide-zones" className="m-0 text-h3">
        {t('title')}
      </h3>
      <ul className="guide-zones">
        {ZONES.map((zone) => {
          const Icon = ICONS[zone];
          return (
            <li key={zone}>
              <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
              <h4>{t(`${category}.${zone}.title`)}</h4>
              <p>{t(`${category}.${zone}.text`)}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
