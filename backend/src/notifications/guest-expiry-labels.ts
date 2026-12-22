import type { AgendaLocale } from '../agenda/agenda.labels';

type Text = (name: string, days: number) => { title: string; body: string };

/** Alerte avant l'effacement d'un carnet suivi sans compte, dans la langue de l'app. */
const TEXTS: Record<AgendaLocale, Text> = {
  fr: (name, days) => ({
    title: `${name} : son carnet sera effacé dans ${days} jours`,
    body: 'Ouvrez Captivia pour le garder. Avec un compte gratuit, il est conservé sans limite de durée.',
  }),
  en: (name, days) => ({
    title: `${name}: the record will be erased in ${days} days`,
    body: 'Open Captivia to keep it. With a free account, it is kept with no time limit.',
  }),
  de: (name, days) => ({
    title: `${name}: Das Heft wird in ${days} Tagen gelöscht`,
    body: 'Öffnen Sie Captivia, um es zu behalten. Mit einem kostenlosen Konto bleibt es unbefristet erhalten.',
  }),
  es: (name, days) => ({
    title: `${name}: su cartilla se borrará en ${days} días`,
    body: 'Abre Captivia para conservarla. Con una cuenta gratuita se guarda sin límite de tiempo.',
  }),
  it: (name, days) => ({
    title: `${name}: il suo libretto sarà cancellato tra ${days} giorni`,
    body: 'Apri Captivia per conservarlo. Con un account gratuito resta senza limiti di tempo.',
  }),
  pt: (name, days) => ({
    title: `${name}: o boletim será apagado dentro de ${days} dias`,
    body: 'Abra o Captivia para o manter. Com uma conta gratuita, fica guardado sem limite de tempo.',
  }),
};

export function guestExpiryText(
  locale: string,
  name: string,
  days: number,
): { title: string; body: string } {
  return (TEXTS[locale as AgendaLocale] ?? TEXTS.fr)(name, days);
}
