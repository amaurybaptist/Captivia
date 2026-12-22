import type { Metadata } from 'next';
import QuizApp from '@/components/quiz/QuizApp';
import { seoPageMetadata } from '@/lib/seo';

/** Quiz des animaux : public, ouvert sans compte, indexable. */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  return seoPageMetadata({ locale, path: '/jeu', titleKey: 'quizTitle', descriptionKey: 'quizDescription' });
}

export default function QuizPage() {
  return <QuizApp />;
}
