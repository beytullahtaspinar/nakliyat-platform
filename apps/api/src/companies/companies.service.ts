import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Company, Prisma } from '../generated/prisma/client.js';
import { CompanyDocumentType, CompanyMediaKind, UserStatus, VerificationStatus } from '../generated/prisma/enums.js';
import { assertNoContactInfo, isShowcaseComplete } from './showcase-rules.js';
import { isExpired } from '../media/company-document-rules.js';
import { assertCityCodes, cityName } from '../common/utils/locations.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CompanyNameChangesService } from './company-name-changes.service.js';
import { SETUP_COMPANY_SELECT, companySetup } from './onboarding-rules.js';
import type {
  CreateCompanyProfileDto,
  UpdateCompanyProfileDto,
} from './dto/company-profile.dto.js';

export const WITH_CITIES = { serviceCities: { select: { cityCode: true } } } satisfies Prisma.CompanyInclude;
export type CompanyWithCities = Company & { serviceCities: { cityCode: string }[] };

/** Firmanın talep görebildiği iller: merkez + hizmet illeri */
export const serviceArea = (company: CompanyWithCities) => [
  ...new Set([company.cityCode, ...company.serviceCities.map((c) => c.cityCode)]),
];

/** Herkese açık sayfada gösterilebilen firma: doğrulanmış, silinmemiş, sahibi askıda değil */
export const PUBLIC_COMPANY = {
  verificationStatus: VerificationStatus.VERIFIED,
  deletedAt: null,
  owner: { deletedAt: null, status: UserStatus.ACTIVE },
} satisfies Prisma.CompanyWhereInput;

/** Firma değiştirirse yeniden doğrulanması gereken alanlar (unvanı yalnızca yönetim değiştirir) */
const IDENTITY_FIELDS = ['taxNumber', 'k3LicenseNumber'] as const;

@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly nameChanges: CompanyNameChangesService,
  ) {}

  async create(ownerId: string, dto: CreateCompanyProfileDto) {
    assertCityCodes([dto.cityCode, ...(dto.serviceCityCodes ?? [])], 'İl');
    assertNoContactInfo(dto.description, 'Tanıtım yazısı');
    assertNoContactInfo(dto.displayName, 'Firma adı');
    if (await this.prisma.company.findUnique({ where: { ownerId } })) {
      throw new ConflictException('Bu hesaba ait bir firma profili zaten var');
    }
    if (await this.prisma.company.findUnique({ where: { taxNumber: dto.taxNumber } })) {
      throw new ConflictException('Bu vergi numarasıyla kayıtlı bir firma var');
    }
    const { serviceCityCodes, ...fields } = dto;
    // Kayıt sihirbazının ilk adımı hizmet illerini göndermez (yalnızca merkez il); bölge sonraki adımda seçilir.
    // Hizmet illerini birlikte gönderen eski form ve mobil uygulamada bölge adımı tamam sayılır.
    // İç içe oluşturma (firma + hizmet illeri) örtük bir işlemdir; eşzamanlı kayıtlarda InnoDB P2034 verebilir.
    // $transaction içinde çalışınca PrismaService çakışmada yeniden dener.
    const company = await this.prisma.$transaction((tx) =>
      tx.company.create({
        data: {
          ...fields,
          ownerId,
          serviceAreaSetAt: serviceCityCodes ? new Date() : null,
          serviceCities: { create: unique(serviceCityCodes ?? [dto.cityCode]).map((cityCode) => ({ cityCode })) },
        },
        include: WITH_CITIES,
      }),
    );
    return this.ownProfile(company);
  }

  async getOwn(ownerId: string) {
    return this.ownProfile(await this.requireCompany(ownerId));
  }

  /** Firma panelindeki profil: telefon (salt okunur) ve ad değişikliği durumuyla */
  private async ownProfile(company: CompanyWithCities) {
    const [contactPhone, nameChange] = await Promise.all([
      this.ownerPhone(company.ownerId),
      this.nameChanges.stateFor(company.id),
    ]);
    return { ...toProfile(company), contactPhone, nameChange };
  }

  /**
   * Firmanın giriş ve iletişim telefonu (sahibin hesabındaki numara). Panelde yalnızca gösterilir;
   * firma kendi değiştiremez, yalnızca yönetim /admin/users üzerinden günceller.
   */
  private async ownerPhone(ownerId: string) {
    const owner = await this.prisma.user.findUnique({ where: { id: ownerId }, select: { phone: true } });
    return owner?.phone ?? null;
  }

  async update(ownerId: string, dto: UpdateCompanyProfileDto) {
    const company = await this.requireCompany(ownerId);
    assertCityCodes([dto.cityCode ?? company.cityCode, ...(dto.serviceCityCodes ?? [])], 'İl');
    if (dto.taxNumber && dto.taxNumber !== company.taxNumber) {
      const taken = await this.prisma.company.findUnique({ where: { taxNumber: dto.taxNumber } });
      if (taken) throw new ConflictException('Bu vergi numarasıyla kayıtlı bir firma var');
    }

    assertNoContactInfo(dto.description, 'Tanıtım yazısı');
    assertNoContactInfo(dto.displayName, 'Firma adı');
    const identityChanged = IDENTITY_FIELDS.some(
      (field) => dto[field] !== undefined && dto[field] !== company[field],
    );
    // Onaylı firmanın yeni adı herkese açık sayfaya ve tekliflere yönetim onayından sonra girer.
    // Onaysız firma henüz yayında değil; adı doğrudan değişir, yönetim onay incelemesinde görür.
    const { serviceCityCodes, displayName, ...fields } = dto;
    const reviewName = displayName !== undefined && company.verificationStatus === VerificationStatus.VERIFIED;
    if (reviewName) await this.nameChanges.request(company, displayName, ownerId);
    const updated = await this.prisma.company.update({
      where: { id: company.id },
      include: WITH_CITIES,
      data: {
        ...fields,
        ...(displayName !== undefined && !reviewName && { displayName: displayName.trim() }),
        ...(serviceCityCodes && {
          serviceAreaSetAt: new Date(),
          serviceCities: {
            deleteMany: {},
            create: unique(serviceCityCodes).map((cityCode) => ({ cityCode })),
          },
        }),
        ...(identityChanged && {
          verificationStatus: VerificationStatus.PENDING,
          verifiedAt: null,
          verificationNote: null,
        }),
      },
    });
    if (dto.description !== undefined) await this.refreshShowcaseComplete(company.id);
    return this.ownProfile(updated);
  }

  /**
   * Yorumsuz firma sayfasının arama motoruna açılıp açılmayacağını (showcaseComplete) tanıtım yazısı
   * ve yönetimin gizlemediği fotoğraflardan yeniden hesaplar.
   */
  async refreshShowcaseComplete(companyId: string) {
    const [company, photos] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { description: true, showcaseComplete: true } }),
      this.prisma.companyMedia.count({ where: { companyId, kind: CompanyMediaKind.PHOTO, hiddenAt: null } }),
    ]);
    if (!company) return;
    const complete = isShowcaseComplete(company.description, photos);
    if (complete !== company.showcaseComplete) {
      await this.prisma.company.update({ where: { id: companyId }, data: { showcaseComplete: complete } });
    }
  }

  /** Kayıt sihirbazının durumu; firma bilgisi girilmemiş hesapta da çalışır */
  async setup(ownerId: string) {
    const company = await this.prisma.company.findUnique({
      where: { ownerId },
      select: { ...SETUP_COMPANY_SELECT, deletedAt: true },
    });
    return companySetup(company && !company.deletedAt ? company : null);
  }

  /**
   * "Onaya gönder": firma bilgisi ve hizmet bölgesi tamamsa firma incelemeye alınır. Belge ve araç eksik
   * olabilir (kullanıcı kararı 2026-12-07); eksikler denetim kaydına yazılır, yönetim onay ekranında görür.
   * Reddedilmiş firma düzeltip yeniden gönderebilir (yeniden onay bekler). Kararı yine yönetim verir.
   */
  async submitForReview(ownerId: string) {
    const company = await this.requireCompany(ownerId);
    const current = await this.setup(ownerId);
    if (!current.canSubmit) {
      if (current.status === 'IN_REVIEW' || current.status === 'VERIFIED') return current;
      throw new BadRequestException('Onaya göndermeden önce firma bilgilerini ve hizmet bölgeni tamamla');
    }
    await this.prisma.$transaction([
      this.prisma.company.update({
        where: { id: company.id },
        data: {
          reviewRequestedAt: new Date(),
          ...(company.verificationStatus === VerificationStatus.REJECTED && {
            verificationStatus: VerificationStatus.PENDING,
            verificationNote: null,
          }),
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: ownerId,
          action: 'company.review_requested',
          entityType: 'Company',
          entityId: company.id,
          details: { previousStatus: company.verificationStatus, missing: current.missingForApproval },
        },
      }),
    ]);
    return this.setup(ownerId);
  }

  async requireCompany(ownerId: string): Promise<CompanyWithCities> {
    const company = await this.prisma.company.findUnique({ where: { ownerId }, include: WITH_CITIES });
    if (!company || company.deletedAt) {
      throw new NotFoundException('Önce firma profilinizi oluşturun');
    }
    return company;
  }

  async requireVerifiedCompany(ownerId: string): Promise<CompanyWithCities> {
    const company = await this.requireCompany(ownerId);
    if (company.verificationStatus !== VerificationStatus.VERIFIED) {
      throw new ForbiddenException('Teklif verebilmek için firmanızın doğrulanması gerekiyor');
    }
    // Onaylı K3 belgelerinin hepsinin süresi dolduysa teklif verilemez (belge yüklemeden önce
    // onaylanmış firmaların K3 kaydı yok; onlar yönetimden yeniden incelenene kadar etkilenmez)
    const k3 = await this.prisma.companyDocument.findMany({
      where: { companyId: company.id, type: CompanyDocumentType.K3_LICENSE, status: VerificationStatus.VERIFIED },
      select: { validUntil: true },
    });
    if (k3.length && k3.every((d) => isExpired(d.validUntil))) {
      throw new ForbiddenException('K3/L1 yetki belgenizin süresi dolmuş. Güncel belgeyi Belgeler sayfasından yükleyin.');
    }
    return company;
  }
}

const unique = (codes: string[]) => [...new Set(codes)];

export function toProfile(company: CompanyWithCities) {
  const { deletedAt: _deletedAt, ownerId: _ownerId, serviceCities, ...rest } = company;
  const serviceCityCodes = serviceCities.map((c) => c.cityCode).sort();
  return {
    ...rest,
    cityName: cityName(company.cityCode),
    serviceCityCodes,
    serviceCities: serviceCityCodes.map((code) => ({ code, name: cityName(code) })),
  };
}

/** Müşterilere gösterilen firma özeti: vergi no, belge no gibi alanlar yok */
export function toPublicCompany(company: Company) {
  return {
    id: company.id,
    displayName: company.displayName,
    logoUrl: company.logoUrl,
    cityName: cityName(company.cityCode),
    verified: company.verificationStatus === VerificationStatus.VERIFIED,
    ratingAverage: company.ratingAverage,
    ratingCount: company.ratingCount,
    completedJobs: company.completedJobs,
  };
}
