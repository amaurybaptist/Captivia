'use client';

import { House, Lightbulb, Pill, Scissors, ShieldCheck, Stethoscope, Tag, Utensils, type LucideIcon } from 'lucide-react';
import type { ExpenseCategory } from '@/lib/expenses/api';

const ICONS: Record<ExpenseCategory, LucideIcon> = {
  food: Utensils,
  vet: Stethoscope,
  medication: Pill,
  equipment: Lightbulb,
  grooming: Scissors,
  insurance: ShieldCheck,
  boarding: House,
  other: Tag,
};

/** Repère visuel d'une catégorie ; son nom est toujours écrit à côté. */
export function CategoryIcon({ category, size = 18 }: { category: ExpenseCategory; size?: number }) {
  const Icon = ICONS[category];
  return <Icon size={size} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />;
}

/** Jour civil `YYYY-MM-DD` à midi, heure de l'appareil : jamais décalé d'un jour à l'affichage. */
export function dayToDate(day: string): Date {
  const [y, m, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** « Décembre 2026 » : les langues qui écrivent le mois en minuscule gardent une capitale en titre. */
export function monthTitle(month: string, locale: string): string {
  const text = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(dayToDate(month));
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}
