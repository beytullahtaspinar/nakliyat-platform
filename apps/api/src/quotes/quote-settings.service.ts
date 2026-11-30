import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_QUOTE_SETTINGS, normalizeQuoteSettings, type QuoteSettings } from './quote-settings.js';

const SETTINGS_ID = 1;

/** Teklif kuralları: yönetimden değiştirilir, önceki ve yeni değer karar geçmişine yazılır */
@Injectable()
export class QuoteSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<{ settings: QuoteSettings; updatedAt: Date | null }> {
    const row = await this.prisma.quoteSettings.findUnique({ where: { id: SETTINGS_ID } });
    return { settings: normalizeQuoteSettings(row?.settings), updatedAt: row?.updatedAt ?? null };
  }

  async adminSettings() {
    return { ...(await this.get()), defaults: DEFAULT_QUOTE_SETTINGS };
  }

  async update(adminId: string, changes: Partial<QuoteSettings>) {
    const { settings: before } = await this.get();
    const after = normalizeQuoteSettings({ ...before, ...changes });
    await this.prisma.$transaction([
      this.prisma.quoteSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, settings: { ...after }, updatedById: adminId },
        update: { settings: { ...after }, updatedById: adminId },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: adminId,
          action: 'quote-settings.update',
          entityType: 'QuoteSettings',
          entityId: String(SETTINGS_ID),
          details: { before: { ...before }, after: { ...after } },
        },
      }),
    ]);
    return this.adminSettings();
  }
}
