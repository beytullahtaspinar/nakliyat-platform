import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountModule } from './account/account.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AppVersionsModule } from './app-versions/app-versions.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BlogModule } from './blog/blog.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CompaniesModule } from './companies/companies.module.js';
import { CreditsModule } from './credits/credits.module.js';
import { EventsModule } from './events/domain-events.js';
import type { Request } from 'express';
import { clientIpForLimit } from './common/utils/client-ip.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { ImpersonationAuditInterceptor } from './common/interceptors/impersonation-audit.interceptor.js';
import { HealthController } from './health/health.controller.js';
import { LocationsController } from './locations/locations.controller.js';
import { MediaModule } from './media/media.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { ModerationModule } from './moderation/moderation.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ObservabilityModule } from './observability/observability.module.js';
import { PricingModule } from './pricing/pricing.module.js';
import { SiteSettingsModule } from './site-settings/site-settings.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QuotesModule } from './quotes/quotes.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { ReviewsModule } from './reviews/reviews.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ObservabilityModule,
    // IP başına dakikada 120 istek. Tarayıcı testleri tüm istekleri tek IP'den yaptığı için RATE_LIMIT ile
    // yükseltir; canlıda tanımlanmaz.
    // Sayaç ziyaretçinin IP'sine göre tutulur (vekil arkasında X-Forwarded-For): yoksa tüm ziyaretçiler tek sayacı paylaşır
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: Number(process.env.RATE_LIMIT) || 120 }],
      getTracker: (req) => clientIpForLimit(req as unknown as Request),
    }),
    PrismaModule,
    EventsModule,
    AuthModule,
    AccountModule,
    RequestsModule,
    MediaModule,
    CompaniesModule,
    CreditsModule,
    QuotesModule,
    BookingsModule,
    MessagesModule,
    ModerationModule,
    ReviewsModule,
    PricingModule,
    SiteSettingsModule,
    AppVersionsModule,
    BlogModule,
    AdminModule,
    NotificationsModule,
  ],
  controllers: [HealthController, LocationsController],
  providers: [
    // Sıra önemli: önce hız sınırı, sonra kimlik, sonra rol kontrolü.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ImpersonationAuditInterceptor },
  ],
})
export class AppModule {}
