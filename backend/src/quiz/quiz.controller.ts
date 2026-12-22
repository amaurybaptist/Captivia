import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GuestForbidden, NoGuestGuard } from '../common/guest';
import {
  CreateQuizRunDto,
  QuizLeaderboardQueryDto,
  QuizLocaleQueryDto,
  QuizRankingQueryDto,
  SubmitQuizAnswerDto,
} from './quiz.dto';
import { QuizService } from './quiz.service';

type AuthRequest = { user: { id: string } };

@ApiTags('quiz')
@Controller('quiz')
export class QuizController {
  constructor(private readonly service: QuizService) {}

  @Post('runs')
  @ApiBearerAuth()
  @GuestForbidden('quiz_ranking')
  @UseGuards(JwtAuthGuard, NoGuestGuard)
  createRun(@Req() req: AuthRequest, @Body() body: CreateQuizRunDto) {
    return this.service.createRun(req.user.id, body.difficulty, body.locale);
  }

  /** Partie commencée et encore ouverte, pour la reprendre après un rechargement ou sur un autre appareil. */
  @Get('runs/current')
  @ApiBearerAuth()
  @GuestForbidden('quiz_ranking')
  @UseGuards(JwtAuthGuard, NoGuestGuard)
  @Header('Cache-Control', 'private, no-store')
  async currentRun(
    @Req() req: AuthRequest,
    @Query() query: QuizLocaleQueryDto,
  ) {
    return { run: await this.service.currentRun(req.user.id, query.locale) };
  }

  @Post('runs/:id/answers')
  @HttpCode(200)
  @ApiBearerAuth()
  @GuestForbidden('quiz_ranking')
  @UseGuards(JwtAuthGuard, NoGuestGuard)
  answer(
    @Req() req: AuthRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SubmitQuizAnswerDto,
  ) {
    return this.service.submitAnswer(req.user.id, id, body);
  }

  @Get('leaderboard')
  leaderboard(@Query() query: QuizLeaderboardQueryDto) {
    if (query.category && query.category !== 'all')
      return { entries: [], totalPlayers: 0 };
    return this.service.leaderboard(query.difficulty);
  }

  @Get('leaderboard/me')
  @ApiBearerAuth()
  @GuestForbidden('quiz_ranking')
  @UseGuards(JwtAuthGuard, NoGuestGuard)
  @Header('Cache-Control', 'private, no-store')
  myRank(@Req() req: AuthRequest, @Query() query: QuizRankingQueryDto) {
    return this.service.myRank(req.user.id, query.difficulty);
  }
}
