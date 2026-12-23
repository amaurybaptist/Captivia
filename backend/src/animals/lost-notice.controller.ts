import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LostNoticeService } from './lost-notice.service';
import { LostNoticeDto } from './dto/lost-notice.dto';

type AuthRequest = { user: { id: string } };

@ApiTags('animals')
@Controller('users/me/animals/:id/lost-notice')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
@ApiParam({ name: 'id', description: 'Animal ID' })
export class LostNoticeController {
  constructor(private readonly lostNotice: LostNoticeService) {}

  @Get()
  @ApiOperation({ summary: 'Lost notice of an animal, as its owner sees it.' })
  get(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.lostNotice.get(id, req.user.id);
  }

  @Put()
  @ApiOperation({
    summary:
      'Publish or replace the lost notice. Open to every account (free included), not to guests.',
  })
  @ApiResponse({ status: 200, description: 'The notice is public' })
  @ApiResponse({
    status: 400,
    description: 'Invalid, or LOST_CONTACT_REQUIRED',
  })
  @ApiResponse({ status: 403, description: 'GUEST_ACCOUNT or not your animal' })
  publish(
    @Request() req: AuthRequest,
    @Param('id') id: string,
    @Body() dto: LostNoticeDto,
  ) {
    return this.lostNotice.publish(id, req.user.id, dto);
  }

  @Post('confirm')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Still lost: keep the notice public for another period, or put a lapsed one back online.',
  })
  @ApiResponse({
    status: 409,
    description: 'LOST_NOTICE_MISSING or ANIMAL_ARCHIVED',
  })
  confirm(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.lostNotice.confirm(id, req.user.id);
  }

  @Delete()
  @ApiOperation({
    summary: 'The animal is back: erase everything the notice made public.',
  })
  close(@Request() req: AuthRequest, @Param('id') id: string) {
    return this.lostNotice.close(id, req.user.id);
  }
}
