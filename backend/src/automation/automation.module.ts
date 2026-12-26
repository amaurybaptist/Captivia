import { Module } from '@nestjs/common';
import { MaintenanceModule } from '../maintenance/maintenance.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AutomationController } from './automation.controller';
import { AutomationService } from './automation.service';

@Module({
  imports: [NotificationsModule, MaintenanceModule],
  controllers: [AutomationController],
  providers: [AutomationService],
})
export class AutomationModule {}
