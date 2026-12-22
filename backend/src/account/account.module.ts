import { Module } from '@nestjs/common';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { AuthModule } from '../auth/auth.module';
import { CommunityModule } from '../community/community.module';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [AuthModule, CommunityModule, MailModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
