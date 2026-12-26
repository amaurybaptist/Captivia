import type { Metadata } from 'next';
import { VisitForm } from '@/components/vaccination-visit/VisitForm';
import { RouteMessages } from '@/components/i18n/RouteMessages';
import { VACCINATION_MESSAGES } from '@/lib/route-messages';

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function VaccinationPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <RouteMessages locale={locale} names={VACCINATION_MESSAGES}><VisitForm /></RouteMessages>;
}
