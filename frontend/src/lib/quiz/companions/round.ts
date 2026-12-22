/** Le thème « Comprendre son animal » au format du moteur de quiz. Chargé à la demande. */
import { dangerGroupOf, dangersPath } from '@/lib/dangers/groups';
import type { ContentQuestion } from '../content';
import type { QuizLocale } from '../types';
import { loadCompanionQuestions } from './bank';
import { SPECIES_IDS, companionPath } from './links';
import type { AnimalGroup, CompanionQuestion } from './types';

const CLASSES: Record<AnimalGroup, string> = {
  mammal: 'mammalia', bird: 'aves', reptile: 'reptilia', amphibian: 'amphibia', fish: 'actinopterygii', invertebrate: 'insecta',
};

/** La page des dangers s'ouvre sur l'animal dont parle la question. */
export function companionLink(question: CompanionQuestion, animal?: { speciesId?: number | string | null; scientificName?: string | null }): string | null {
  const group = dangerGroupOf({ scientificName: animal?.scientificName ?? question.species[0], class: CLASSES[question.group] });
  return companionPath(question, { animal, dangersPath: dangersPath(group) });
}

export function toContentQuestion(question: CompanionQuestion): ContentQuestion {
  const { options, answer, image, species, scope } = question;
  const wholeGroup = scope !== null;
  const caption = image?.caption ?? null;
  return {
    id: question.id,
    theme: 'companions',
    difficulty: question.difficulty,
    prompt: question.prompt,
    // Le moteur attend la bonne réponse en premier.
    options: [options[answer], ...options.filter((_, index) => index !== answer)],
    explanation: question.explanation,
    animal: {
      taxon: wholeGroup ? question.animal : species[0],
      name: question.animal,
      sheetId: wholeGroup ? null : (SPECIES_IDS[species[0]] ?? null),
      wikipediaUrl: '',
      adwUrl: null,
      image: image ?? null,
    },
    companion: { didYouKnow: question.didYouKnow, href: companionLink(question), group: question.group, caption, wholeGroup },
  };
}

export async function companionContent(locale: QuizLocale): Promise<ContentQuestion[]> {
  return (await loadCompanionQuestions(locale)).map(toContentQuestion);
}
