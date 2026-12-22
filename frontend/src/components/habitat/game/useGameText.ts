'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { grossLitres, isAquatic } from '@/lib/habitat/studio/sizing';
import { habitatSpeciesName } from '@/lib/habitat/studio/species';
import type { HabitatSpecies } from '@/lib/habitat/studio/types';
import { sceneOf, sheltersIn, speciesOf } from '@/lib/habitat/game/state';
import type { HabitatState, Proof, Topic } from '@/lib/habitat/game/types';
import { formatDimensions, formatNeed } from '../studio/format';

const NBSP = ' ';

/** Tout ce que le jeu dit d'un habitat : la valeur constatée, celle qu'il faut, et pourquoi. */
export function useGameText() {
  const t = useTranslations('habitatGame');
  const studio = useTranslations('habitatStudio');
  const locale = useLocale();

  return useMemo(() => {
    const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
    const unit = (value: number, symbol: string) => `${nf.format(value)}${NBSP}${symbol}`;
    const upper = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
    // Les noms communs gardent leur majuscule en allemand au milieu d'une énumération.
    const inner = (text: string) => (locale === 'de' ? text : text.charAt(0).toLocaleLowerCase(locale) + text.slice(1));
    const enumerate = (names: string[]) => upper(new Intl.ListFormat(locale, { type: 'unit', style: 'short' }).format(names.map(inner)));
    const yesNo = (state: HabitatState, code: string, yes: string, no: string) => t(`values.${state.missing.includes(code) ? no : yes}`);

    const value = (state: HabitatState, topic: Topic): string => {
      const species = speciesOf(state.speciesId);
      switch (topic) {
        case 'size': {
          const size = formatDimensions(locale, state.dimensions);
          return isAquatic(species) ? `${size}, ${unit(Math.round(grossLitres(state.dimensions)), 'L')}` : size;
        }
        case 'ground': {
          const ground = studio(`substrates.${state.ground.type}`);
          return upper(state.ground.depthCm === null ? ground : t('values.ground', { ground, depth: nf.format(state.ground.depthCm) }));
        }
        case 'shelter': {
          const codes = sheltersIn(sceneOf(state));
          return codes.length ? enumerate(codes.map((code) => studio(`items.${code}.name`))) : t('values.noShelter');
        }
        case 'branches':
          return yesNo(state, 'climbing_branches', 'branches', 'noBranches');
        case 'wheel':
          return t('values.wheel', { size: unit(state.wheelCm ?? 0, 'cm') });
        case 'nest':
          return yesNo(state, 'nest_box', 'nest', 'noNest');
        case 'platform':
          return species.layout === 'paludarium' ? yesNo(state, 'basking_platform', 'platform', 'noPlatform') : t('values.rock');
        case 'heat':
          return state.cool === null
            ? t('values.hot', { hot: unit(state.basking!, '°C') })
            : t('values.heat', { hot: unit(state.basking!, '°C'), cool: unit(state.cool, '°C') });
        case 'air':
          return unit(state.air!, '°C');
        case 'water': {
          const reading = unit(state.waterTemp!, '°C');
          return state.heater === null ? reading : t(state.heater ? 'values.heated' : 'values.unheated', { value: reading });
        }
        case 'ph':
          return nf.format(state.ph!);
        case 'salinity':
          return nf.format(state.salinity!);
        case 'humidity':
          return unit(state.humidity!, '%');
        case 'uvb':
          return t(state.uvb ? 'values.uvb' : 'values.noUvb');
        case 'flow':
          return t(`values.${state.flow!}`);
        case 'dish':
          return yesNo(state, 'water_dish', 'dish', 'noDish');
        case 'lid':
          return t(`values.${state.lid === 'closed' && species.furnishings.some((f) => f.code === 'ventilation') ? 'vented' : state.lid!}`);
        case 'company':
          // Pour le combattant, la source parle des mâles : le jeu montre exactement ce cas.
          return state.speciesId === 'betta' && state.company! > 1 ? t('values.males', { count: state.company! }) : t('values.animals', { count: state.company! });
      }
    };

    const minimum = (species: HabitatSpecies): string => {
      const { width, depth, height, litres, forCount } = species.minimum!;
      const parts =
        width !== null && depth !== null && height !== null
          ? [formatDimensions(locale, { width, depth, height })]
          : [
              width !== null && depth !== null ? t('expected.floor', { size: `${nf.format(width)} × ${unit(depth, 'cm')}` }) : width !== null ? t('expected.length', { size: unit(width, 'cm') }) : null,
              height !== null ? t('expected.height', { size: unit(height, 'cm') }) : null,
              litres !== null ? unit(litres, 'L') : null,
            ].filter((part): part is string => part !== null);
      const size = parts.join(', ');
      return forCount > 1 ? t('expected.forGroup', { size, count: forCount }) : t('expected.atLeast', { size });
    };

    /** Ce que publient les sources ; à défaut de plage, l'état correct lui-même. */
    const expected = (right: HabitatState, topic: Topic): string => {
      const species = speciesOf(right.speciesId);
      const { air, water, substrate, social } = species;
      switch (topic) {
        case 'size':
          return minimum(species);
        case 'ground': {
          const grounds = upper(new Intl.ListFormat(locale, { type: 'disjunction' }).format(substrate.types.map((type) => studio(`substrates.${type}`))));
          return substrate.depthMinCm === null ? grounds : t('expected.groundDepth', { grounds, depth: nf.format(substrate.depthMinCm) });
        }
        case 'heat': {
          const hot = formatNeed(locale, air!.baskingMin, air!.baskingMax, '°C')!;
          return right.cool === null ? t('values.hot', { hot }) : t('values.heat', { hot, cool: formatNeed(locale, air!.coolMin, air!.coolMax, '°C')! });
        }
        case 'air':
          return formatNeed(locale, air!.warmMin, air!.warmMax, '°C')!;
        case 'water':
          return formatNeed(locale, water!.tempMin, water!.tempMax, '°C')!;
        case 'ph':
          return formatNeed(locale, water!.phMin, water!.phMax)!;
        case 'salinity':
          return `${nf.format(water!.salinityMin!)}–${nf.format(water!.salinityMax!)}`;
        case 'humidity':
          return formatNeed(locale, air!.humidityMin, air!.humidityMax, '%')!;
        case 'company':
          return social?.groupMin && social.mode !== 'pair' ? t('expected.group', { count: social.groupMin }) : value(right, topic);
        default:
          return value(right, topic);
      }
    };

    const why = (speciesId: string, proof: Proof): string => {
      const [kind, code] = proof.text.split('.');
      if (kind === 'warnings') return studio(`warnings.${speciesId}.${code}`);
      return kind === 'items' ? studio(`items.${code}.why`) : t(`reasons.${code}`);
    };

    const adult = (species: HabitatSpecies): string | null => {
      const { min, max } = species.adultLengthCm ?? { min: null, max: null };
      return min === null && max === null ? null : formatNeed(locale, min ?? max, max ?? min, 'cm');
    };

    /** Relevés affichés dans l'image, à côté de leur appareil. */
    const reading = (state: HabitatState) => ({
      hot: state.basking === null ? null : unit(state.basking, '°C'),
      cool: state.cool === null ? null : unit(state.cool, '°C'),
      air: state.air === null ? null : unit(state.air, '°C'),
      water: state.waterTemp === null ? null : unit(state.waterTemp, '°C'),
      humidity: state.humidity === null ? null : unit(state.humidity, '%'),
      ph: state.ph === null ? null : `pH${NBSP}${nf.format(state.ph)}`,
      salinity: state.salinity === null ? null : nf.format(state.salinity),
      flow: state.flow === null ? null : t(`values.${state.flow}`),
      wheel: state.wheelCm === null ? null : unit(state.wheelCm, 'cm'),
      ground: state.ground.depthCm === null ? null : unit(state.ground.depthCm, 'cm'),
    });

    const day = (key: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${key}T12:00:00Z`));
    const list = (names: string[]) => enumerate(names);
    const name = (speciesId: string) => habitatSpeciesName(speciesOf(speciesId), locale);
    const centimetres = (value: number) => unit(value, 'cm');

    return { value, expected, why, adult, reading, day, list, name, centimetres };
  }, [locale, studio, t]);
}
