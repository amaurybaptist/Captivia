import type { AgendaLocale } from '../agenda/agenda.labels';

/**
 * Noms des routines recommandées (`prisma/species-routine-templates.ts`), enregistrés en français
 * en base, et leurs traductions. La même table traduit le modèle proposé et la routine déjà
 * enregistrée sous l'un de ces noms ; un nom choisi par l'utilisateur reste tel quel.
 */
const ROUTINE_NAMES: Record<AgendaLocale, string>[] = [
  {
    fr: 'Nourrissage',
    en: 'Feeding',
    de: 'Fütterung',
    es: 'Alimentación',
    it: 'Alimentazione',
    pt: 'Alimentação',
  },
  {
    fr: 'Nourrissage quotidien',
    en: 'Daily feeding',
    de: 'Tägliche Fütterung',
    es: 'Alimentación diaria',
    it: 'Alimentazione quotidiana',
    pt: 'Alimentação diária',
  },
  {
    fr: 'Nourrissage du matin',
    en: 'Morning feeding',
    de: 'Fütterung am Morgen',
    es: 'Alimentación de la mañana',
    it: 'Alimentazione del mattino',
    pt: 'Alimentação da manhã',
  },
  {
    fr: 'Nourrissage du soir',
    en: 'Evening feeding',
    de: 'Fütterung am Abend',
    es: 'Alimentación de la noche',
    it: 'Alimentazione della sera',
    pt: 'Alimentação da noite',
  },
  {
    fr: 'Nettoyage du terrarium',
    en: 'Terrarium cleaning',
    de: 'Terrariumreinigung',
    es: 'Limpieza del terrario',
    it: 'Pulizia del terrario',
    pt: 'Limpeza do terrário',
  },
  {
    fr: 'Nettoyage de la cage',
    en: 'Cage cleaning',
    de: 'Käfigreinigung',
    es: 'Limpieza de la jaula',
    it: 'Pulizia della gabbia',
    pt: 'Limpeza da gaiola',
  },
  {
    fr: 'Nettoyage quotidien (litière/cage)',
    en: 'Daily cleaning (litter/cage)',
    de: 'Tägliche Reinigung (Einstreu/Käfig)',
    es: 'Limpieza diaria (lecho/jaula)',
    it: 'Pulizia quotidiana (lettiera/gabbia)',
    pt: 'Limpeza diária (areia/gaiola)',
  },
  {
    fr: 'Pulvérisation du terrarium',
    en: 'Terrarium misting',
    de: 'Terrarium besprühen',
    es: 'Pulverización del terrario',
    it: 'Nebulizzazione del terrario',
    pt: 'Pulverização do terrário',
  },
  {
    fr: 'Lampe UVB (12h/jour)',
    en: 'UVB lamp (12 h a day)',
    de: 'UVB-Lampe (12 Stunden am Tag)',
    es: 'Lámpara UVB (12 h al día)',
    it: 'Lampada UVB (12 ore al giorno)',
    pt: 'Lâmpada UVB (12 h por dia)',
  },
  {
    fr: "Changement d'eau",
    en: 'Water change',
    de: 'Wasserwechsel',
    es: 'Cambio de agua',
    it: 'Cambio dell’acqua',
    pt: 'Mudança da água',
  },
];

const BY_NAME = new Map(
  ROUTINE_NAMES.flatMap((names) =>
    Object.values(names).map((name) => [name, names] as const),
  ),
);

/** Nom traduit s'il fait partie des noms recommandés, sinon `null`. */
export function knownRoutineName(
  name: string | null | undefined,
  locale: string | null | undefined,
): string | null {
  const names = name ? BY_NAME.get(name.trim()) : undefined;
  if (!names) return null;
  const base = (locale ?? 'fr').toLowerCase().slice(0, 2) as AgendaLocale;
  return names[base] ?? names.fr;
}

/** Nom d'une routine dans la langue voulue ; un nom personnel est rendu tel quel. */
export function translateRoutineName<T extends string | null | undefined>(
  name: T,
  locale: string | null | undefined,
): T {
  return (knownRoutineName(name, locale) ?? name) as T;
}
