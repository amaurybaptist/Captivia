import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CommunityEnabledGuard } from './community-enabled.guard';
import { CommunityMessagesService } from './community-messages.service';
import { CommunityModerationService } from './community-moderation.service';
import {
  ConversationReadDto,
  ConversationsQueryDto,
  MessagesQueryDto,
  ReportDto,
  SendMessageDto,
} from './dto/community.dto';
import type { MediaViewer } from './media/community-media.service';

type AuthedRequest = { user: MediaViewer };

/** Messages privés : même garde que la communauté ; une conversation s'adresse par pseudo. */
@ApiTags('community')
@ApiBearerAuth()
@Controller('community/messages')
@UseGuards(CommunityEnabledGuard, JwtAuthGuard)
export class CommunityMessagesController {
  constructor(
    private readonly messages: CommunityMessagesService,
    private readonly moderation: CommunityModerationService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My conversations, or requests received (cursor)' })
  list(@Request() req: AuthedRequest, @Query() q: ConversationsQueryDto) {
    return this.messages.list(req.user.id, q);
  }

  @Get('unread')
  @ApiOperation({ summary: 'Unread conversations and pending requests' })
  unread(@Request() req: AuthedRequest) {
    return this.messages.counts(req.user.id);
  }

  @Get('with/:handle')
  @ApiOperation({
    summary: 'Conversation with a member, newest first (cursor)',
  })
  read(
    @Request() req: AuthedRequest,
    @Param('handle') handle: string,
    @Query() q: MessagesQueryDto,
  ) {
    return this.messages.read(req.user.id, handle, q);
  }

  @Post('with/:handle')
  @ApiOperation({ summary: 'Send a private message (idempotent by clientKey)' })
  @ApiResponse({ status: 403, description: 'COMMUNITY_MESSAGES_CLOSED' })
  @ApiResponse({
    status: 409,
    description: 'COMMUNITY_MESSAGE_REQUEST_PENDING',
  })
  @ApiResponse({ status: 429, description: 'COMMUNITY_RATE_LIMITED' })
  send(
    @Request() req: AuthedRequest,
    @Param('handle') handle: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messages.send(req.user.id, handle, dto);
  }

  @Post('with/:handle/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept a message request (idempotent)' })
  accept(@Request() req: AuthedRequest, @Param('handle') handle: string) {
    return this.messages.accept(req.user.id, handle);
  }

  @Post('with/:handle/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark as read up to a message (never disclosed)' })
  async markRead(
    @Request() req: AuthedRequest,
    @Param('handle') handle: string,
    @Body() dto: ConversationReadDto,
  ): Promise<void> {
    await this.messages.markRead(req.user.id, handle, dto.messageId);
  }

  @Delete('with/:handle')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete the conversation on my side only' })
  async clear(
    @Request() req: AuthedRequest,
    @Param('handle') handle: string,
  ): Promise<void> {
    await this.messages.clear(req.user.id, handle);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Report a message I received (copied with a short context)',
  })
  report(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReportDto,
  ) {
    return this.moderation.reportMessage(req.user.id, id, dto);
  }
}
