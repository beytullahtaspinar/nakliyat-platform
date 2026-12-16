import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  checkUpdate,
  compareVersions,
  normalizeAppVersionSettings,
  type AppVersionEntry,
  type AppVersionSettings,
  type MobileApp,
  type MobilePlatform,
} from './app-versions.js';

const SETTINGS_ID = 1;
/** Düz JSON nesneleri (arayüz tipleri Prisma'nın Json tipine doğrudan uymaz) */
const json = (v: object) => v as unknown as Prisma.InputJsonObject;

/** Mobil sürüm uyarısı ayarları: yönetimden değiştirilir, önceki ve yeni değer karar geçmişine yazılır */
@Injectable()
export class AppVersionsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<{ settings: AppVersionSettings; updatedAt: Date | null }> {
    const row = await this.prisma.appVersionSettings.findUnique({ where: { id: SETTINGS_ID } });
    return { settings: normalizeAppVersionSettings(row?.settings), updatedAt: row?.updatedAt ?? null };
  }

  async check(app: MobileApp, platform: MobilePlatform, version: string) {
    return checkUpdate((await this.get()).settings, app, platform, version);
  }

  /** Bir uygulamanın ayarlarını bütünüyle değiştirir */
  async update(adminId: string, app: MobileApp, entry: AppVersionEntry) {
    for (const platform of ['ios', 'android'] as const) {
      const p = entry[platform];
      const label = platform === 'ios' ? 'iOS' : 'Android';
      if (p.enabled && !p.latestVersion) {
        throw new BadRequestException(`${label}: uyarıyı açmak için mağazadaki son sürümü yaz.`);
      }
      if (p.minVersion && !p.latestVersion) {
        throw new BadRequestException(`${label}: zorunlu sürüm için önce mağazadaki son sürümü yaz.`);
      }
      if (p.minVersion && p.latestVersion && compareVersions(p.minVersion, p.latestVersion) > 0) {
        throw new BadRequestException(`${label}: zorunlu en düşük sürüm, mağazadaki son sürümden büyük olamaz.`);
      }
    }
    const { settings: before } = await this.get();
    const after = normalizeAppVersionSettings({ ...before, [app]: entry });
    await this.prisma.$transaction([
      this.prisma.appVersionSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, settings: json(after), updatedById: adminId },
        update: { settings: json(after), updatedById: adminId },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: adminId,
          action: 'app-versions.update',
          entityType: 'AppVersionSettings',
          entityId: app,
          details: json({ before: before[app], after: after[app] }),
        },
      }),
    ]);
    return this.get();
  }
}
