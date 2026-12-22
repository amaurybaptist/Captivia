'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { loadPhotoQuestions, loadQuestions, type ContentQuestion } from '@/lib/quiz/content';
import type { QuizLocale, QuizSettings } from '@/lib/quiz/types';

/** Chargeur des questions d'une partie, dans la langue de l'interface. */
export function useQuestionLoader(locale: QuizLocale) {
  const prompt = useTranslations('quiz')('photoPrompt');
  return useCallback(
    ({ game, theme }: Pick<QuizSettings, 'game' | 'theme'>) => (game === 'photos' ? loadPhotoQuestions(locale, prompt) : loadQuestions(theme, locale)),
    [locale, prompt],
  );
}

type Loaded = { key: string; content: Map<string, ContentQuestion> | null };

export function useQuestions({ game, theme }: Pick<QuizSettings, 'game' | 'theme'>, locale: QuizLocale) {
  const load = useQuestionLoader(locale);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = [game, theme, locale, attempt].join(':');

  useEffect(() => {
    let active = true;
    load({ game, theme }).then(
      (questions) => active && setLoaded({ key, content: new Map(questions.map((question) => [question.id, question])) }),
      () => active && setLoaded({ key, content: null }),
    );
    return () => {
      active = false;
    };
  }, [game, key, load, theme]);

  const current = loaded?.key === key ? loaded : null;
  return { content: current?.content ?? null, failed: current?.content === null, retry: () => setAttempt((n) => n + 1) };
}
