import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import bcrypt from 'bcryptjs';
import { BCRYPT_ROUNDS, type AccessTokenPayload } from '../auth/auth.service.js';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { normalizeTrMobile } from '../common/utils/phone.js';
import type { Prisma } from '../generated/prisma/client.js';
import { UserRole, UserStatus } from '../generated/prisma/enums.js';
import { AccountDeletionService } from '../account/account-deletion.service.js';
import { AccountRoleService } from '../account/account-role.service.js';
import {
  canRemindManually,
  ONBOARDING_COMPANY_SELECT,
  ONBOARDING_MIN_GAP_HOURS,
  onboardingIncompleteWhere,
  onboardingMissing,
} from '../companies/onboarding-rules.js';
import { lastSeenWhere } from '../common/last-seen.js';
import { DomainEvents } from '../events/domain-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IMPERSONATION_TTL_SECONDS } from './admin-companies.controller.js';
import { newAccountData } from './new-account.js';
import {
  AdminChangeRoleDto,
  AdminCreateUserDto,
  AdminListUsersDto,
  AdminSetPasswordDto,
  AdminUpdateUserDto,
  phoneDigits,
} from './dto/admin-lists.dto.js';

/** Yanıtlarda dönen alanlar. Şifre özeti ve anahtarlar hiç seçilmez. */
const USER_FIELDS = {
  id: true,
  role: true,
  status: true,
  fullName: true,
  phone: true,
  email: true,
  phoneVerifiedAt: true,
  onboardingReminderStep: true,
  onboardingRemindedAt: true,
  lastSeenAt: true,
  createdAt: true,
  company: { select: { id: true, displayName: true, ...ONBOARDING_COMPANY_SELECT } },
  _count: { select: { requests: true } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_FIELDS }>;
/** onboardingMissing: kaydı yarım firma hesabının eksikleri (firma bilgisi, belge, araç); yoksa null */
const toUser = ({ _count, company, ...u }: UserRow) => ({
  ...u,
  company: company && { id: company.id, displayName: company.displayName, verificationStatus: company.verificationStatus },
  requestCount: _count.requests,
  onboardingMissing: u.role === UserRole.COMPANY ? onboardingMissing(company) : null,
});

@ApiTags('Admin: kullanıcılar')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly deletion: AccountDeletionService,
    private readonly roles: AccountRoleService,
    private readonly events: DomainEvents,
  ) {}

  /** Kullanıcılar, en yenisi önce; etkinlik süzgecinde en son görülen önce. */
  @Get()
  async list(@Query() { role, q, profile, activity, page, limit }: AdminListUsersDto) {
    const digits = phoneDigits(q);
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(role && { role }),
      ...((profile === 'missing' || activity) && {
        AND: [
          ...(profile === 'missing' ? [onboardingIncompleteWhere()] : []),
          ...(activity ? [lastSeenWhere(activity)] : []),
        ],
      }),
      ...(q && {
        OR: [
          { fullName: { contains: q } },
          { email: { contains: q } },
          ...(digits ? [{ phone: { contains: digits } }] : []),
        ],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: activity
          ? [{ lastSeenAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }]
          : { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: USER_FIELDS,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: items.map(toUser), total, page, limit };
  }

  /**
   * Yönetici müşteri hesabı açar (telefonla destek, deneme hesabı). Firma hesabı firma bilgileriyle
   * birlikte POST /admin/companies ile açılır; yönetici hesabı panelden açılmaz.
   */
  @Post()
  async create(@CurrentUser() admin: AuthUser, @Body() dto: AdminCreateUserDto) {
    const data = await newAccountData(this.prisma, dto, UserRole.CUSTOMER);
    const user = await this.prisma.user.create({ data, select: { id: true } });
    await this.prisma.auditLog.create({
      data: {
        actorId: admin.id,
        action: 'user.create',
        entityType: 'User',
        entityId: user.id,
        details: { role: UserRole.CUSTOMER, verified: Boolean(dto.markVerified) },
      },
    });
    return this.detail(user.id);
  }

  /** Düzenleme ekranı: kullanıcı ve yönetimin bu hesapta yaptığı son işlemler */
  @Get(':id')
  async detail(@Param('id') id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: USER_FIELDS });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    const history = await this.prisma.auditLog.findMany({
      where: { entityType: 'User', entityId: id },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { action: true, details: true, createdAt: true, actor: { select: { fullName: true } } },
    });
    return { ...toUser(user), history };
  }

  /**
   * Yönetici müşterinin hesabını müşterinin gözünden açar; müşterinin şifresi gerekmez. Firma paneline
   * geçişle aynı kurallar: kısa ömürlü erişim anahtarı (yenileme anahtarı yok), geçiş ve bu anahtarla
   * yapılan her değişiklik yönetici adına müşterinin geçmişine yazılır. Yönetici ve firma hesaplarına
   * buradan geçilmez (firmalar için firma paneline geçiş var).
   */
  @Post(':id/impersonate')
  @HttpCode(HttpStatus.OK)
  async impersonate(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    const user = await this.requireUser(id);
    if (user.role === UserRole.ADMIN) throw new ForbiddenException('Yönetici hesaplarına geçilemez');
    if (user.role !== UserRole.CUSTOMER) {
      throw new BadRequestException('Bu bir firma hesabı. Firmanın paneline firma sayfasından geçebilirsin.');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('Müşterinin hesabı askıya alınmış. Hesabına geçmek için önce hesabı etkinleştirin.');
    }

    const payload: AccessTokenPayload = { sub: user.id, role: user.role, imp: admin.id };
    const accessToken = await this.jwt.signAsync(payload, { expiresIn: IMPERSONATION_TTL_SECONDS });
    await this.prisma.auditLog.create({
      data: { actorId: admin.id, action: 'user.impersonate', entityType: 'User', entityId: id },
    });
    return { accessToken, expiresIn: IMPERSONATION_TTL_SECONDS, user: { id: user.id, fullName: user.fullName } };
  }

  /**
   * Kaydı yarım firma hesabına (firma bilgisi, zorunlu belge ya da araç eksik) kaydını tamamlaması için hatırlatma (e-posta, anlık
   * bildirim, uygulama içi) gönderir. Kişiyi bunaltmamak için son hatırlatmadan 12 saat geçmiş olmalı.
   */
  @Post(':id/onboarding-reminder')
  @HttpCode(HttpStatus.OK)
  async sendOnboardingReminder(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { role: true, status: true, onboardingRemindedAt: true, company: { select: ONBOARDING_COMPANY_SELECT } },
    });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    if (user.role !== UserRole.COMPANY || !onboardingMissing(user.company)) {
      throw new BadRequestException('Hatırlatma yalnızca kaydı yarım (firma bilgisi ya da zorunlu belgesi eksik) firma hesaplarına gönderilir');
    }
    if (user.status !== UserStatus.ACTIVE) throw new BadRequestException('Hesap askıya alınmış');
    const now = new Date();
    if (!canRemindManually(user.onboardingRemindedAt, now)) {
      throw new ConflictException(`Bu hesaba son ${ONBOARDING_MIN_GAP_HOURS} saat içinde hatırlatma gitti. Biraz bekleyip yeniden dene.`);
    }
    // Aynı anda iki tıklama iki hatırlatma göndermesin
    const claimed = await this.prisma.user.updateMany({
      where: { id, onboardingRemindedAt: user.onboardingRemindedAt },
      data: { onboardingRemindedAt: now },
    });
    if (claimed.count !== 1) throw new ConflictException('Hatırlatma az önce gönderildi');
    await this.prisma.auditLog.create({
      data: { actorId: admin.id, action: 'user.onboarding_reminder', entityType: 'User', entityId: id },
    });
    this.events.emit('company_account.reminder_due', { userId: id, step: 'manual' });
    return this.detail(id);
  }

  /** Ad, telefon, e-posta ve hesap durumu. Askıya alınan hesabın açık oturumları kapatılır. */
  @Patch(':id')
  async update(@CurrentUser() admin: AuthUser, @Param('id') id: string, @Body() dto: AdminUpdateUserDto) {
    const user = await this.requireUser(id);
    if (id === admin.id && dto.status === UserStatus.SUSPENDED) {
      throw new BadRequestException('Kendi hesabını askıya alamazsın');
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.fullName !== undefined && dto.fullName !== user.fullName) data.fullName = dto.fullName;
    if (dto.phone !== undefined) {
      const phone = normalizeTrMobile(dto.phone);
      if (!phone) throw new BadRequestException('Geçerli bir cep telefonu numarası girin');
      if (phone !== user.phone) {
        if (await this.prisma.user.findUnique({ where: { phone } })) {
          throw new ConflictException('Bu telefon numarasıyla kayıtlı başka bir hesap var');
        }
        // Yeni numara henüz doğrulanmadı
        Object.assign(data, { phone, phoneVerifiedAt: null });
      }
    }
    if (dto.email !== undefined) {
      const email = dto.email === '' ? null : dto.email.toLowerCase();
      if (email !== user.email) {
        if (email && (await this.prisma.user.findUnique({ where: { email } }))) {
          throw new ConflictException('Bu e-posta adresiyle kayıtlı başka bir hesap var');
        }
        // Yeni adres henüz doğrulanmadı
        Object.assign(data, { email, emailVerifiedAt: null });
      }
    }
    if (dto.status !== undefined && dto.status !== user.status) data.status = dto.status;

    const changed = Object.keys(data).filter((k) => k !== 'phoneVerifiedAt' && k !== 'emailVerifiedAt');
    if (changed.length === 0) return this.detail(id);

    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data }),
      ...(data.status === UserStatus.SUSPENDED ? [this.revokeSessions(id)] : []),
      this.prisma.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'user.update',
          entityType: 'User',
          entityId: id,
          details: { fields: changed, ...(data.status && { status: data.status }) },
        },
      }),
    ]);
    return this.detail(id);
  }

  /** Hesap türü değiştirilebilir mi (müşteri ↔ firma); değiştirilemiyorsa nedenleri */
  @Get(':id/role-change')
  async roleChangeCheck(@Param('id') id: string, @Query() dto: AdminChangeRoleDto) {
    return this.roles.check(id, dto.role as UserRole);
  }

  /**
   * Yanlış türde açılmış hesabı düzeltir (ör. "Taşınacağım" diye kaydolan firma). Kurallar AccountRoleService'te;
   * denetim kaydına yazılır, kullanıcının açık oturumları kapanır ve yeni türüyle tekrar giriş yapar.
   */
  @Post(':id/role')
  @HttpCode(HttpStatus.OK)
  async changeRole(@CurrentUser() admin: AuthUser, @Param('id') id: string, @Body() dto: AdminChangeRoleDto) {
    if (id === admin.id) throw new BadRequestException('Kendi hesabının türünü değiştiremezsin');
    await this.roles.change(id, dto.role as UserRole, admin.id, 'admin');
    await this.revokeSessions(id);
    return this.detail(id);
  }

  /**
   * Yönetici yeni şifre belirler; mevcut şifre hiçbir zaman gösterilmez.
   * Kullanıcının tüm açık oturumları kapatılır, yeni şifreyle tekrar giriş yapması gerekir.
   */
  @Post(':id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async setPassword(@CurrentUser() admin: AuthUser, @Param('id') id: string, @Body() dto: AdminSetPasswordDto) {
    await this.requireUser(id);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { passwordHash } }),
      this.revokeSessions(id),
      this.prisma.auditLog.create({
        data: { actorId: admin.id, action: 'user.password_set', entityType: 'User', entityId: id },
      }),
    ]);
  }

  /**
   * Hesabı siler (ayrıntı: AccountDeletionService). Planlanmış işi olan hesap silinmez; o sürede askıya alınabilir.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() admin: AuthUser, @Param('id') id: string) {
    if (id === admin.id) throw new BadRequestException('Kendi hesabını silemezsin');
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { company: { select: { id: true } } },
    });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    if (user.role === UserRole.ADMIN) throw new BadRequestException('Yönetici hesapları panelden silinemez');

    const account = { id, role: user.role, companyId: user.company?.id };
    await this.deletion.assertDeletable(
      account,
      'Bu hesabın planlanmış bir taşıma işi var, iş bitmeden silinemez. Şimdilik hesabı askıya alabilirsin.',
    );
    await this.deletion.delete(account, admin.id, 'user.delete');
  }

  private async requireUser(id: string) {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null } });
    if (!user) throw new NotFoundException('Kullanıcı bulunamadı');
    return user;
  }

  private revokeSessions(userId: string) {
    return this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
