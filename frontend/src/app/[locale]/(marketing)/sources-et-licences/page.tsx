import { LegalDocument } from '@/content/legal';

type Props = { params: Promise<{ locale: string }> };

export default async function SourcesPage({ params }: Props) {
  const { locale } = await params;
  return <LegalDocument locale={locale} docKey="sources" />;
}
