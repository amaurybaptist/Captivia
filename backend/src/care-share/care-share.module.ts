import { Module } from '@nestjs/common';
import { AgendaModule } from '../agenda/agenda.module';
import { AnimalsModule } from '../animals/animals.module';
import { GradeModule } from '../grade/grade.module';
import { MailModule } from '../mail/mail.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CareShareController } from './care-share.controller';
import { CareShareGuestController } from './care-share-guest.controller';
import { CareShareGuestService } from './care-share-guest.service';
import { CareShareService } from './care-share.service';

@Module({
  imports: [
    AgendaModule,
    AnimalsModule,
    GradeModule,
    MailModule,
    NotificationsModule,
  ],
  controllers: [CareShareController, CareShareGuestController],
  providers: [CareShareService, CareShareGuestService],
})
export class CareShareModule {}
