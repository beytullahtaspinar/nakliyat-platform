import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { NotificationChannel } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationDto } from '../requests/dto/list-requests.dto.js';
import { UpdatePreferencesDto } from './dto/notifications.dto.js';
import { WebPushChannel } from './channels/web-push.channel.js';
import { NOTIFICATION_TYPES, OPTIONAL_CHANNELS, typesForRole } from './notification-types.js';

const inbox = (userId: string) => ({ userId, channel: NotificationChannel.IN_APP });

@ApiTags('Bildirimler')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: WebPushChannel,
  ) {}

  /** Uygulama içi bildirim kutusu, yeniden eskiye. */
  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() { page, limit }: PaginationDto) {
    const where = inbox(user.id);
    const [items, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, type: true, title: true, body: true, data: true, readAt: true, createdAt: true },
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...where, readAt: null } }),
    ]);
    return { items, total, unread, page, limit };
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async readAll(@CurrentUser() user: AuthUser) {
    await this.prisma.notification.updateMany({
      where: { ...inbox(user.id), readAt: null },
      data: { readAt: new Date() },
    });
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const { count } = await this.prisma.notification.updateMany({
      where: { ...inbox(user.id), id },
      data: { readAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Bildirim bulunamadı');
  }

  /** Kullanıcının rolüne uygun bildirim türleri ve her kanal için açık/kapalı durumu. */
  @Get('preferences')
  async preferences(@CurrentUser() user: AuthUser) {
    const [account, saved, devices, mobileDevices] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true, emailVerifiedAt: true } }),
      this.prisma.notificationPreference.findMany({ where: { userId: user.id } }),
      this.prisma.pushSubscription.count({ where: { userId: user.id } }),
      this.prisma.mobilePushToken.count({ where: { userId: user.id } }),
    ]);
    const enabled = (type: string, channel: NotificationChannel) =>
      saved.find((p) => p.type === type && p.channel === channel)?.enabled ?? true;
    const publicKey = this.push.publicKey;
    // VAPID anahtarı tanımlı değilse ve mobil uygulamada bildirim açılmamışsa anlık bildirim seçeneği gösterilmez
    const channels = OPTIONAL_CHANNELS.filter((c) => c !== NotificationChannel.PUSH || publicKey || mobileDevices > 0);
    return {
      email: account.email,
      /** Doğrulanmış adres burada değiştirilemez: yeni adrese kod gider (POST /auth/verification/email/send) */
      emailVerified: account.emailVerifiedAt !== null,
      channels,
      /** Tarayıcının abone olurken kullanacağı açık anahtar, bildirim açılmış tarayıcı ve telefon (mobil uygulama) sayısı */
      push: { publicKey, devices, mobileDevices },
      items: typesForRole(user.role).map((type) => ({
        type,
        label: NOTIFICATION_TYPES[type].label,
        description: NOTIFICATION_TYPES[type].description,
        channels: Object.fromEntries(channels.map((c) => [c, enabled(type, c)])),
      })),
    };
  }

  @Patch('preferences')
  async updatePreferences(@CurrentUser() user: AuthUser, @Body() dto: UpdatePreferencesDto) {
    const allowed = new Set<string>(typesForRole(user.role));
    const items = (dto.items ?? []).filter((item) => allowed.has(item.type));

    if (dto.email !== undefined) {
      const email = dto.email || null;
      if (email) {
        const taken = await this.prisma.user.findFirst({ where: { email, id: { not: user.id } }, select: { id: true } });
        if (taken) throw new ConflictException('Bu e-posta adresi başka bir hesapta kayıtlı');
      }
      const current = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true, emailVerifiedAt: true } });
      // Doğrulanmış adres doğrudan değişmez: yeni adres kodla onaylanana kadar eski adres geçerli kalır
      if (email !== current.email && current.email && current.emailVerifiedAt) {
        throw new BadRequestException(
          'Doğrulanmış e-posta adresini değiştirmek için yeni adrese gönderilen kodu onayla (Hesap bilgileri ya da Firma profili).',
        );
      }
      // Doğrulanmamış adres değişirse yeni adres doğrulanmalı (bkz. verification modülü)
      if (email !== current.email) {
        await this.prisma.user.update({ where: { id: user.id }, data: { email, emailVerifiedAt: null } });
      }
    }

    await this.prisma.$transaction(
      items.map(({ type, channel, enabled }) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_type_channel: { userId: user.id, type, channel } },
          create: { userId: user.id, type, channel, enabled },
          update: { enabled },
        }),
      ),
    );
    return this.preferences(user);
  }
}
