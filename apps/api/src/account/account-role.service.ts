import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { RequestStatus, UserRole } from '../generated/prisma/enums.js';
import { DomainEvents } from '../events/domain-events.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Hesap türünü değiştirmeyi engelleyen durum: kullanıcıya gösterilecek açıklama */
export interface RoleChangeBlocker {
  code: 'ACTIVE_REQUESTS' | 'PAST_MOVES' | 'REVIEWS' | 'COMPANY_PROFILE';
  message: string;
}

export interface RoleChangeCheck {
  allowed: boolean;
  blockers: RoleChangeBlocker[];
  /** Çevrilince otomatik iptal edilecek, yayınlanmamış (doğrulama bekleyen) talep sayısı */
  draftRequests: number;
}

/** Firmaya çevirmeyi engelleyen talep durumları: süren ya da gerçekten yapılmış taşınmalar */
const ACTIVE_REQUEST_STATUSES = [RequestStatus.OPEN, RequestStatus.BOOKED];

/**
 * Yanlış türde açılmış hesabı düzeltir: "Taşınacağım" diye kaydolan nakliyat firması aynı hesabı
 * (telefon, e-posta, şifre, doğrulamalar korunur) firma hesabına çevirir, firma sihirbazı baştan açılır.
 *
 * Müşteri verisi olan hesap çevrilmez: firma hesabının açık talebi kalmasın (firmalar teklif verip kredi
 * harcamasın), firma rakiplerine müşteri olarak yorum yazmış görünmesin. Yalnızca yayınlanmamış
 * (DRAFT) talepler iptal edilir. Ters yön (firma → müşteri) yalnızca yöneticidendir ve firma bilgisi
 * girilmemiş hesapta yapılır.
 */
@Injectable()
export class AccountRoleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEvents,
  ) {}

  async check(userId: string, to: UserRole): Promise<RoleChangeCheck> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { role: true, company: { select: { id: true } } },
    });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    if (user.role === UserRole.ADMIN || to === UserRole.ADMIN) {
      throw new BadRequestException('Yönetici hesaplarının türü buradan değiştirilemez');
    }
    if (user.role === to) {
      throw new BadRequestException(to === UserRole.COMPANY ? 'Bu hesap zaten firma hesabı' : 'Bu hesap zaten müşteri hesabı');
    }

    const blockers: RoleChangeBlocker[] = [];
    let draftRequests = 0;
    if (to === UserRole.COMPANY) {
      const [active, completed, reviews, drafts] = await Promise.all([
        this.prisma.movingRequest.count({ where: { customerId: userId, deletedAt: null, status: { in: ACTIVE_REQUEST_STATUSES } } }),
        this.prisma.movingRequest.count({ where: { customerId: userId, deletedAt: null, status: RequestStatus.COMPLETED } }),
        this.prisma.review.count({ where: { customerId: userId } }),
        this.prisma.movingRequest.count({ where: { customerId: userId, deletedAt: null, status: RequestStatus.DRAFT } }),
      ]);
      draftRequests = drafts;
      if (active > 0) {
        blockers.push({
          code: 'ACTIVE_REQUESTS',
          message: 'Yayında ya da firmayla anlaşılmış taşıma talebin var. Önce Taleplerim sayfasından iptal etmelisin.',
        });
      }
      if (completed > 0) {
        blockers.push({
          code: 'PAST_MOVES',
          message: 'Bu hesapla yapılmış bir taşınma var. Firma hesabı için farklı bir telefon numarasıyla kaydol.',
        });
      }
      if (reviews > 0) {
        blockers.push({
          code: 'REVIEWS',
          message: 'Bu hesap firmalar hakkında değerlendirme yazmış. Firma hesabı için farklı bir telefon numarasıyla kaydol.',
        });
      }
    } else if (user.company) {
      blockers.push({
        code: 'COMPANY_PROFILE',
        message: 'Bu hesabın firma bilgileri girilmiş. Müşteri hesabına çevrilemez; firma silinmeli ya da farklı bir numara kullanılmalı.',
      });
    }
    return { allowed: blockers.length === 0, blockers, draftRequests };
  }

  /**
   * Hesap türünü değiştirir ve denetim kaydı yazar. actorId: kullanıcının kendisi ya da yönetici.
   * Oturum anahtarlarını çağıran yönetir (kullanıcı kendisi çevirdiyse yenisi verilir, yönetici çevirdiyse kapanır).
   */
  async change(userId: string, to: UserRole, actorId: string, source: 'self' | 'admin') {
    const check = await this.check(userId, to);
    if (!check.allowed) throw new ConflictException(check.blockers.map((b) => b.message).join(' '));

    const from = to === UserRole.COMPANY ? UserRole.CUSTOMER : UserRole.COMPANY;
    const user = await this.prisma.$transaction(async (tx) => {
      // Rol koşulu: aynı anda gelen ikinci istek (ya da arada değişen hesap) bir şey değiştirmesin
      const updated = await tx.user.updateMany({
        where: { id: userId, role: from, deletedAt: null },
        // Kayıt hatırlatmaları dönüşümden itibaren sayılsın: hoş geldin e-postasının ardından hemen hatırlatma gelmesin
        data: { role: to, onboardingReminderStep: 0, onboardingRemindedAt: to === UserRole.COMPANY ? new Date() : null },
      });
      if (updated.count !== 1) throw new ConflictException('Hesap türü az önce değişti, sayfayı yenile');
      if (to === UserRole.COMPANY) {
        await tx.movingRequest.updateMany({
          where: { customerId: userId, deletedAt: null, status: RequestStatus.DRAFT },
          data: { status: RequestStatus.CANCELLED },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'user.role_change',
          entityType: 'User',
          entityId: userId,
          details: { from, to, source, cancelledDraftRequests: check.draftRequests },
        },
      });
      return tx.user.findUniqueOrThrow({ where: { id: userId } });
    });
    if (to === UserRole.COMPANY) this.events.emit('company_account.created', { userId });
    return user;
  }
}
