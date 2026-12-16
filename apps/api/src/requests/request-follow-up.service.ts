import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { isSendingHour } from '../companies/onboarding-rules.js';
import { DomainEvents } from '../events/domain-events.js';
import type { Prisma } from '../generated/prisma/client.js';
import { QuoteStatus, RequestStatus } from '../generated/prisma/enums.js';
import { ErrorReporterService } from '../observability/error-reporter.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  EXPIRABLE_STATUSES,
  FLEXIBLE_DATE_DAYS,
  MOVE_OUTCOME_ASK_DAYS,
  moveWindowEnd,
  QUOTE_REMINDER_AFTER_HOURS,
  UNBOOKED_STATUSES,
} from './request-rules.js';

const CHECK_INTERVAL_MS = 30 * 60_000;
const BATCH = 500;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/**
 * Teklif seçilmeyen taleplerin yaşam döngüsü (docs/talep-suresi-ve-takip.md):
 * - teklif toplama süresi (expiresAt) geçen ve teklif seçilmeyen talep "Süresi doldu" olur, bekleyen teklifleri de;
 *   firmaların listesinden düşer, teklif alamaz (kredi iadesi credits/refundExpired'da, ayardaki orana göre),
 * - ilk tekliften QUOTE_REMINDER_AFTER_HOURS saat sonra hâlâ seçim yoksa müşteriye "teklifleri değerlendirdin mi?" (bir kez),
 * - taşınma tarihi (esneklik dahil) geçince teklif almış ama seçmemiş müşteriye "taşındın mı, hangi firmayla?" (bir kez).
 * Süre dolumu her turda, bildirimler yalnızca TSİ 09:00-21:00 arasında. 30 dakikada bir çalışır.
 */
@Injectable()
export class RequestFollowUpService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RequestFollowUpService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEvents,
    private readonly errors: ErrorReporterService,
  ) {}

  onModuleInit() {
    // Testler run'ı sabit bir saatle kendisi çağırır
    if (process.env.NODE_ENV === 'test') return;
    const run = () => this.run().catch((e: unknown) => this.errors.capture(e, { tags: { job: 'request-follow-up' } }));
    setTimeout(run, 60_000).unref();
    this.timer = setInterval(run, CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  /** `scope` yalnızca testler içindir: paralel çalışan test dosyaları birbirinin talebine dokunmasın */
  async run(now = new Date(), scope: Prisma.MovingRequestWhereInput = {}) {
    const expired = await this.expireDue(now, scope);
    const sending = isSendingHour(now);
    const reminders = sending ? await this.sendQuoteReminders(now, scope) : 0;
    const asked = sending ? await this.askMoveOutcomes(now, scope) : 0;
    if (expired || reminders || asked) {
      this.logger.log(`Talep takibi: ${expired} talebin süresi doldu, ${reminders} teklif hatırlatması, ${asked} "taşındın mı?" sorusu`);
    }
    return { expired, reminders, asked };
  }

  /** Teklif toplama süresi geçmiş, teklif seçilmemiş talepleri ve bekleyen tekliflerini "Süresi doldu" yapar */
  async expireDue(now: Date, scope: Prisma.MovingRequestWhereInput = {}) {
    let total = 0;
    for (;;) {
      const due = await this.prisma.movingRequest.findMany({
        where: { ...scope, status: { in: EXPIRABLE_STATUSES }, expiresAt: { lte: now }, booking: { is: null } },
        select: { id: true },
        take: BATCH,
      });
      if (!due.length) return total;
      const ids = due.map((r) => r.id);
      const count = await this.prisma.$transaction(async (tx) => {
        // Koşullu güncelleme: aynı anda kabul edilen teklif (OPEN → BOOKED) ezilmez
        const updated = await tx.movingRequest.updateMany({
          where: { id: { in: ids }, status: { in: EXPIRABLE_STATUSES }, booking: { is: null } },
          data: { status: RequestStatus.EXPIRED },
        });
        await tx.quote.updateMany({
          where: { requestId: { in: ids }, status: QuoteStatus.PENDING, request: { status: RequestStatus.EXPIRED } },
          data: { status: QuoteStatus.EXPIRED },
        });
        return updated.count;
      });
      total += count;
      if (due.length < BATCH) return total;
    }
  }

  /** İlk teklifin üzerinden bir gün geçmiş, hâlâ seçim yapılmamış açık taleplerin sahibine bir kez hatırlatma */
  private async sendQuoteReminders(now: Date, scope: Prisma.MovingRequestWhereInput) {
    const due = await this.prisma.movingRequest.findMany({
      where: {
        ...scope,
        status: RequestStatus.OPEN,
        deletedAt: null,
        quoteReminderSentAt: null,
        expiresAt: { gt: now },
        booking: { is: null },
        quotes: {
          some: { status: QuoteStatus.PENDING, validUntil: { gt: now }, createdAt: { lte: new Date(now.getTime() - QUOTE_REMINDER_AFTER_HOURS * HOUR_MS) } },
        },
      },
      select: { id: true },
      take: BATCH,
    });
    let sent = 0;
    for (const { id } of due) {
      // Satırı sahiplen: aynı anda çalışan iki süreç aynı hatırlatmayı iki kez göndermesin
      const claimed = await this.prisma.movingRequest.updateMany({
        where: { id, quoteReminderSentAt: null, status: RequestStatus.OPEN },
        data: { quoteReminderSentAt: now },
      });
      if (claimed.count !== 1) continue;
      this.events.emit('request.quote_reminder_due', { requestId: id });
      sent++;
    }
    return sent;
  }

  /**
   * Taşınma tarihi (esneklik dahil) son MOVE_OUTCOME_ASK_DAYS gün içinde geçmiş, teklif almış ama seçmemiş
   * müşteriye bir kez "taşındın mı, hangi firmayla?" sorusu. Daha eski talepler sorulmaz (ilk açılışta eski talepler yağmasın).
   */
  private async askMoveOutcomes(now: Date, scope: Prisma.MovingRequestWhereInput) {
    const earliestMoveDay = new Date(now.getTime() - (MOVE_OUTCOME_ASK_DAYS + FLEXIBLE_DATE_DAYS + 1) * DAY_MS);
    const candidates = await this.prisma.movingRequest.findMany({
      where: {
        ...scope,
        status: { in: UNBOOKED_STATUSES },
        deletedAt: null,
        moveOutcomeAskedAt: null,
        moveOutcome: null,
        booking: { is: null },
        moveDate: { gte: earliestMoveDay, lt: now },
        quotes: { some: { status: { not: QuoteStatus.WITHDRAWN } } },
      },
      select: { id: true, moveDate: true, isDateFlexible: true },
      take: BATCH,
    });
    let sent = 0;
    for (const r of candidates) {
      const end = moveWindowEnd(r.moveDate, r.isDateFlexible).getTime();
      if (end > now.getTime() || end <= now.getTime() - MOVE_OUTCOME_ASK_DAYS * DAY_MS) continue;
      const claimed = await this.prisma.movingRequest.updateMany({
        where: { id: r.id, moveOutcomeAskedAt: null, moveOutcome: null, status: { in: UNBOOKED_STATUSES } },
        data: { moveOutcomeAskedAt: now },
      });
      if (claimed.count !== 1) continue;
      this.events.emit('request.move_outcome_due', { requestId: r.id });
      sent++;
    }
    return sent;
  }
}
