/** Export des dépenses pour un tableur. */
import { amountToInput } from '@/lib/currencies';
import type { Expense } from './api';

export interface CsvLabels {
  columns: { date: string; amount: string; currency: string; category: string; animal: string; label: string };
  category: (category: Expense['category']) => string;
}

/**
 * Une cellule qui commence par = + - @ (même après des espaces) serait exécutée comme une formule par
 * Excel, LibreOffice ou Google Sheets : l'apostrophe la garde en texte.
 */
const inert = (value: string) => (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value);
const cell = (value: string) => `"${inert(value).replace(/"/g, '""')}"`;

/**
 * CSV lisible d'un double-clic par le tableur de la langue choisie : point-virgule et virgule
 * décimale en français, allemand, espagnol, italien et portugais ; virgule et point en anglais. La
 * marque UTF-8 en tête évite les accents cassés dans Excel ; le jour ISO y est reconnu partout.
 */
export function expensesToCsv(expenses: Expense[], locale: string, labels: CsvLabels): string {
  const separator = locale === 'en' ? ',' : ';';
  const { columns } = labels;
  const rows = [
    [columns.date, columns.amount, columns.currency, columns.category, columns.animal, columns.label].map(cell),
    ...expenses.map((e) => [
      e.spentAt,
      // Nombre écrit par l'app, jamais du texte saisi : il reste un nombre pour le tableur.
      amountToInput(e.amountCents, e.currency, locale),
      e.currency,
      cell(labels.category(e.category)),
      cell(e.animal?.name ?? ''),
      cell(e.label ?? ''),
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.join(separator)).join('\r\n')}\r\n`;
}
