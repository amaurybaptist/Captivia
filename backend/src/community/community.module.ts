import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { SpeciesModule } from '../species/species.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CommunityAccessService } from './community-access.service';
import { CommunityActivityService } from './community-activity.service';
import { CommunityAlertsService } from './community-alerts.service';
import { CommunityDataService } from './community-data.service';
import { CommunityEnabledGuard } from './community-enabled.guard';
import { CommunityMessagesController } from './community-messages.controller';
import { CommunityMessagesService } from './community-messages.service';
import { CommunityModerationController } from './community-moderation.controller';
import { CommunityModerationService } from './community-moderation.service';
import { CommunityPostsService } from './community-posts.service';
import { CommunityProfileService } from './community-profile.service';
import { CommunitySocialController } from './community-social.controller';
import { CommunitySocialService } from './community-social.service';
import { CommunityTopicsService } from './community-topics.service';
import { CommunityController } from './community.controller';
import { CommunityMediaController } from './media/community-media.controller';
import { CommunityMediaService } from './media/community-media.service';
import { LocalMediaStorage } from './media/local-media-storage';
import { MEDIA_STORAGE, MediaStorage } from './media/media-storage';
import { S3MediaStorage } from './media/s3-media-storage';

/**
 * Pilote de stockage choisi par MEDIA_DRIVER (`local` par défaut, `s3` pour R2 / S3). En
 * production, COMMUNITY_ENABLED=true impose `s3` (validation Joi) : le disque Render est éphémère.
 */
export function createMediaStorage(): MediaStorage {
  return process.env.MEDIA_DRIVER === 's3'
    ? new S3MediaStorage()
    : new LocalMediaStorage();
}

/**
 * Communauté (volet social, phase 1 — backend). Toujours chargé : même désactivé
 * (COMMUNITY_ENABLED=false, routes en 404), il sert l'export et la suppression RGPD des données
 * communautaires et la purge des médias orphelins.
 */
@Module({
  imports: [MailModule, NotificationsModule, SpeciesModule],
  controllers: [
    CommunityController,
    CommunitySocialController,
    CommunityMessagesController,
    CommunityModerationController,
    CommunityMediaController,
  ],
  providers: [
    { provide: MEDIA_STORAGE, useFactory: createMediaStorage },
    CommunityEnabledGuard,
    CommunityAccessService,
    CommunityActivityService,
    CommunityAlertsService,
    CommunityMediaService,
    CommunityPostsService,
    CommunityProfileService,
    CommunitySocialService,
    CommunityMessagesService,
    CommunityTopicsService,
    CommunityModerationService,
    CommunityDataService,
  ],
  exports: [
    CommunityAlertsService,
    CommunityDataService,
    CommunityMediaService,
    CommunityModerationService,
    MEDIA_STORAGE,
  ],
})
export class CommunityModule {}
