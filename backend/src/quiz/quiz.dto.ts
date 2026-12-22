import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  QUIZ_CATEGORIES,
  QUIZ_DIFFICULTIES,
  QUIZ_LOCALES,
  type QuizDifficulty,
  type QuizLocale,
} from './quiz.bank';

export class QuizLocaleQueryDto {
  @IsIn(QUIZ_LOCALES)
  locale!: QuizLocale;
}

export class CreateQuizRunDto extends QuizLocaleQueryDto {
  @IsIn(QUIZ_DIFFICULTIES)
  difficulty!: QuizDifficulty;
}

export class SubmitQuizAnswerDto extends QuizLocaleQueryDto {
  @IsString()
  @MaxLength(120)
  questionId!: string;

  /** Rang de l'option choisie, dans l'ordre affiché au joueur. */
  @IsInt()
  @Min(0)
  @Max(3)
  selected!: number;
}

export class QuizRankingQueryDto {
  @IsIn(QUIZ_DIFFICULTIES)
  difficulty!: QuizDifficulty;
}

export class QuizLeaderboardQueryDto extends QuizRankingQueryDto {
  /** Versions antérieures de l'app : un classement par thème. Il n'en existe plus qu'un par niveau. */
  @IsOptional()
  @IsIn(['all', ...QUIZ_CATEGORIES])
  category?: string;
}
