import { SnoozeEventDto } from './snooze-event.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { GradeService } from './grade.service';
import { NotificationEventsQueryDto, SetEventStatusDto } from './dto/grade.dto';

@ApiTags('grade')
@Controller('users/me')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class GradeController {
  constructor(private readonly gradeService: GradeService) {}

  @Get('grade')
  @ApiOperation({ summary: 'Get current grade, points and progress' })
  async getGrade(@Request() req: { user: { id: string } }) {
    return this.gradeService.getGrade(req.user.id);
  }

  @Get('notification-events')
  @ApiOperation({
    summary: 'Care reminders of a local day (default today)',
    description:
      'Reminders of today and of a future day are generated on read; a past day is read only.',
  })
  async getNotificationEvents(
    @Request() req: { user: { id: string } },
    @Query() query: NotificationEventsQueryDto,
  ) {
    return this.gradeService.listEvents(req.user.id, query.date);
  }

  @Patch('notification-events/:id')
  @ApiOperation({
    summary: 'Mark a reminder done, skipped, or pending again (undo)',
    description:
      'Idempotent. Undoing takes back the points and the history entry.',
  })
  async setEventStatus(
    @Request() req: { user: { id: string } },
    @Param('id') id: string,
    @Body() body: SetEventStatusDto,
  ) {
    const result = await this.gradeService.setEventStatus(
      req.user.id,
      id,
      body.status,
    );
    if (!result) {
      throw new NotFoundException('Notification event not found');
    }
    return result;
  }

  @Patch('notification-events/:id/snooze')
  async snoozeEvent(
    @Request() req: { user: { id: string } },
    @Param('id') id: string,
    @Body() body: SnoozeEventDto,
  ) {
    const event = await this.gradeService.snoozeEvent(
      req.user.id,
      id,
      body.minutes,
    );
    if (!event) throw new NotFoundException('Notification event not found');
    return event;
  }

  @Delete('notification-events/:id')
  @ApiOperation({ summary: 'Delete a reminder for the day' })
  async deleteEvent(
    @Request() req: { user: { id: string } },
    @Param('id') id: string,
  ) {
    const deleted = await this.gradeService.deleteEvent(req.user.id, id);
    if (!deleted) {
      throw new NotFoundException('Notification event not found');
    }
    return { deleted };
  }
}
