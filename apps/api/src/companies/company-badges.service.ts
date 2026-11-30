import { Injectable } from '@nestjs/common';
import type { Company } from '../generated/prisma/client.js';
import { type CompanyDocumentType, VerificationStatus } from '../generated/prisma/enums.js';
import {
  DOCUMENT_LABELS,
  REQUIRED_DOCUMENT_TYPES,
  type RequirementState,
  requirementState,
} from '../media/company-document-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  BADGE_RULES,
  type BadgeCode,
  earnsFastResponse,
  earnsTopRated,
  type FastResponseStats,
  median,
} from './badge-rules.js';

type BadgeInput = Pick<Company, 'id' | 'verificationStatus' | 'ratingAverage' | 'ratingCount'>;

const DAY_MS = 24 * 60 * 60_000;

/** Onaylı belgeler arasında bulunamayan zorunlu tür: hiç onaylanmamış (MISSING) ya da süresi dolmuş (EXPIRED) */
type DocumentGap = { type: CompanyDocumentType; state: RequirementState };

/**
 * Yönetim firmayı elle onayladıysa (eksik belgeyle gerekçeli onay dahil) sistemde onaylı kopyası olmayan
 * belgeyi görmüş sayılır: müşteriye tam görünür. Süresi dolmuş onaylı belge ise yine eksik sayılır.
 */
const coveredByApproval = (gap: DocumentGap) => gap.state === 'MISSING';

/** "Belgeleri onaylı" rozeti: firma onaylı ve her zorunlu belge onaylı (ya da yönetim onayıyla kapsanmış) */
const documentsComplete = (c: BadgeInput, gaps: DocumentGap[]) =>
  c.verificationStatus === VerificationStatus.VERIFIED && gaps.every(coveredByApproval);

/** Firma rozetlerini güncel veriden hesaplar (bkz. badge-rules.ts) */
@Injectable()
export class CompanyBadgesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Müşteriye gösterilen rozetler, firma kimliğine göre (teklif listesi, firma sayfası) */
  async forCompanies(companies: BadgeInput[], now = new Date()): Promise<Map<string, BadgeCode[]>> {
    const ids = [...new Set(companies.map((c) => c.id))];
    if (ids.length === 0) return new Map();
    const [missing, response] = await Promise.all([this.missingDocuments(ids, now), this.responseStats(ids, now)]);
    return new Map(
      companies.map((c) => {
        const badges: BadgeCode[] = [];
        if (documentsComplete(c, missing.get(c.id)!)) badges.push('DOCUMENTS_VERIFIED');
        if (earnsFastResponse(response.get(c.id)!)) badges.push('FAST_RESPONSE');
        if (earnsTopRated(Number(c.ratingAverage), c.ratingCount)) badges.push('TOP_RATED');
        return [c.id, badges];
      }),
    );
  }

  /** Firma paneli: her rozet için kazanıldı mı ve ne kadar yakın */
  async progress(company: BadgeInput, now = new Date()) {
    const [missing, response] = await Promise.all([
      this.missingDocuments([company.id], now),
      this.responseStats([company.id], now),
    ]);
    const missingTypes = missing.get(company.id)!;
    const earned = documentsComplete(company, missingTypes);
    const stats = response.get(company.id)!;
    const ratingAverage = Number(company.ratingAverage);
    return {
      documents: {
        earned,
        companyVerified: company.verificationStatus === VerificationStatus.VERIFIED,
        missing: earned ? [] : missingTypes.map(({ type }) => DOCUMENT_LABELS[type]),
      },
      fastResponse: {
        earned: earnsFastResponse(stats),
        ...stats,
        ...BADGE_RULES.fastResponse,
      },
      topRated: {
        earned: earnsTopRated(ratingAverage, company.ratingCount),
        ratingAverage,
        ratingCount: company.ratingCount,
        ...BADGE_RULES.topRated,
      },
    };
  }

  /**
   * Müşteriye gösterilen güven bilgisi (teklif kartı): onaylı sayılan zorunlu belgeler ve onaylı araç sayısı.
   * Yönetimin elle onayladığı firmada hiç yüklenmemiş belge onaylı sayılır (bkz. documentsComplete).
   */
  async trustFor(companies: BadgeInput[], now = new Date()) {
    const ids = [...new Set(companies.map((c) => c.id))];
    if (ids.length === 0) return new Map<string, { verifiedDocuments: CompanyDocumentType[]; verifiedVehicles: number }>();
    const [missing, vehicles] = await Promise.all([
      this.missingDocuments(ids, now),
      this.prisma.vehicle.groupBy({
        by: ['companyId'],
        where: { companyId: { in: ids }, status: VerificationStatus.VERIFIED },
        _count: { _all: true },
      }),
    ]);
    return new Map(
      companies.map((c) => {
        const gaps = missing.get(c.id)!;
        const shown = c.verificationStatus === VerificationStatus.VERIFIED ? gaps.filter((g) => !coveredByApproval(g)) : gaps;
        return [
          c.id,
          {
            verifiedDocuments: REQUIRED_DOCUMENT_TYPES.filter((type) => !shown.some((g) => g.type === type)),
            verifiedVehicles: vehicles.find((v) => v.companyId === c.id)?._count._all ?? 0,
          },
        ];
      }),
    );
  }

  /** Onaylı ve süresi geçerli belgesi olmayan zorunlu türler (hiç onaylanmamış mı, süresi mi dolmuş) */
  private async missingDocuments(ids: string[], now: Date) {
    const documents = await this.prisma.companyDocument.findMany({
      where: { companyId: { in: ids }, type: { in: REQUIRED_DOCUMENT_TYPES }, status: VerificationStatus.VERIFIED },
      select: { companyId: true, type: true, status: true, validUntil: true, createdAt: true },
    });
    return new Map(
      ids.map((id) => {
        const own = documents.filter((d) => d.companyId === id);
        const gaps: DocumentGap[] = [];
        for (const type of REQUIRED_DOCUMENT_TYPES) {
          const state = requirementState(own, type, now);
          if (state !== 'VERIFIED') gaps.push({ type, state });
        }
        return [id, gaps];
      }),
    );
  }

  /** Son 90 günde verilen teklifler: talep yayına girdikten kaç dakika sonra verildi (ortanca) */
  private async responseStats(ids: string[], now: Date) {
    const { windowDays } = BADGE_RULES.fastResponse;
    const quotes = await this.prisma.quote.findMany({
      where: {
        companyId: { in: ids },
        createdAt: { gte: new Date(now.getTime() - windowDays * DAY_MS) },
        request: { publishedAt: { not: null } },
      },
      select: { companyId: true, createdAt: true, request: { select: { publishedAt: true } } },
    });
    return new Map<string, FastResponseStats>(
      ids.map((id) => {
        const minutes = quotes
          .filter((q) => q.companyId === id)
          .map((q) => Math.max(0, (q.createdAt.getTime() - q.request.publishedAt!.getTime()) / 60_000));
        const m = median(minutes);
        return [id, { quoteCount: minutes.length, medianMinutes: m === null ? null : Math.round(m) }];
      }),
    );
  }
}
