import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { COMMUNITY_SEARCH_THROTTLE } from '../config/throttle.config';
import { CommunityEnabledGuard } from './community-enabled.guard';
import { CommunityPostsService } from './community-posts.service';
import { CommunitySocialService } from './community-social.service';
import { CommunityTopicsService } from './community-topics.service';
import { CursorQueryDto, SearchQueryDto } from './dto/community.dto';
import type { MediaViewer } from './media/community-media.service';

type AuthedRequest = { user: MediaViewer };

/** Suivi, thèmes, publications enregistrées, recherche de membres : même garde que la communauté. */
@ApiTags('community')
@ApiBearerAuth()
@Controller('community')
@UseGuards(CommunityEnabledGuard, JwtAuthGuard)
export class CommunitySocialController {
  constructor(
    private readonly social: CommunitySocialService,
    private readonly topics: CommunityTopicsService,
    private readonly posts: CommunityPostsService,
  ) {}

  // ------------------------------------------------------------------ Suivi

  @Put('users/:handle/follow')
  @ApiOperation({ summary: 'Follow a member (idempotent)' })
  @ApiResponse({ status: 429, description: 'COMMUNITY_RATE_LIMITED' })
  follow(@Request() req: AuthedRequest, @Param('handle') handle: string) {
    return this.social.follow(req.user.id, handle);
  }

  @Delete('users/:handle/follow')
  @ApiOperation({ summary: 'Stop following a member (idempotent)' })
  unfollow(@Request() req: AuthedRequest, @Param('handle') handle: string) {
    return this.social.unfollow(req.user.id, handle);
  }

  @Get('me/followers')
  @ApiOperation({ summary: 'Members following me (private list, cursor)' })
  followers(@Request() req: AuthedRequest, @Query() q: CursorQueryDto) {
    return this.social.listFollows(req.user.id, 'followers', q);
  }

  @Delete('me/followers/:handle')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a follower without blocking (idempotent)' })
  async removeFollower(
    @Request() req: AuthedRequest,
    @Param('handle') handle: string,
  ): Promise<void> {
    await this.social.removeFollower(req.user.id, handle);
  }

  @Get('me/following')
  @ApiOperation({ summary: 'Members I follow (private list, cursor)' })
  following(@Request() req: AuthedRequest, @Query() q: CursorQueryDto) {
    return this.social.listFollows(req.user.id, 'following', q);
  }

  @Get('suggestions')
  @ApiOperation({
    summary: 'Recently active members and topics to follow (by date only)',
  })
  suggestions(@Request() req: AuthedRequest) {
    return this.social.suggestions(req.user.id);
  }

  @Get('search/members')
  @Throttle(COMMUNITY_SEARCH_THROTTLE)
  @ApiOperation({ summary: 'Search members by handle (alphabetical, cursor)' })
  searchMembers(@Request() req: AuthedRequest, @Query() q: SearchQueryDto) {
    return this.social.searchMembers(req.user.id, q);
  }

  // ----------------------------------------------------------------- Thèmes

  @Get('topics')
  @Throttle(COMMUNITY_SEARCH_THROTTLE)
  @ApiOperation({ summary: 'Search topics (catalogue species)' })
  searchTopics(@Request() req: AuthedRequest, @Query() q: SearchQueryDto) {
    return this.topics.search(req.user.id, q.q);
  }

  @Get('me/topics')
  @ApiOperation({ summary: 'Topics I follow' })
  myTopics(@Request() req: AuthedRequest) {
    return this.topics.mine(req.user.id);
  }

  @Get('topics/:speciesId')
  @ApiOperation({ summary: 'One topic: species, counters, follow state' })
  topic(
    @Request() req: AuthedRequest,
    @Param('speciesId', ParseIntPipe) speciesId: number,
  ) {
    return this.topics.get(req.user.id, speciesId);
  }

  @Put('topics/:speciesId/follow')
  @ApiOperation({ summary: 'Follow a topic (idempotent)' })
  @ApiResponse({ status: 409, description: 'COMMUNITY_TOO_MANY_TOPICS' })
  followTopic(
    @Request() req: AuthedRequest,
    @Param('speciesId', ParseIntPipe) speciesId: number,
  ) {
    return this.topics.follow(req.user.id, speciesId);
  }

  @Delete('topics/:speciesId/follow')
  @ApiOperation({ summary: 'Stop following a topic (idempotent)' })
  unfollowTopic(
    @Request() req: AuthedRequest,
    @Param('speciesId', ParseIntPipe) speciesId: number,
  ) {
    return this.topics.unfollow(req.user.id, speciesId);
  }

  // ----------------------------------------------- Publications enregistrées

  @Get('me/saved')
  @ApiOperation({ summary: 'Posts I saved (private, cursor)' })
  saved(@Request() req: AuthedRequest, @Query() q: CursorQueryDto) {
    return this.posts.savedPosts(req.user.id, q);
  }

  @Put('posts/:id/save')
  @ApiOperation({ summary: 'Save a post for later (private, idempotent)' })
  save(@Request() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.posts.save(req.user.id, id);
  }

  @Delete('posts/:id/save')
  @ApiOperation({ summary: 'Remove a saved post (idempotent)' })
  unsave(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.posts.unsave(req.user.id, id);
  }
}
