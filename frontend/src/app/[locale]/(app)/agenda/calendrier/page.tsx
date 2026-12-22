import { ClientRedirect } from '@/components/ClientRedirect';

/** L'agenda n'a plus qu'une page : le calendrier en est la vue Mois. */
export default function AgendaCalendarRedirect() {
  return <ClientRedirect href="/agenda?vue=mois" />;
}
