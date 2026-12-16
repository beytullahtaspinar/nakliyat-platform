import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { User } from '../generated/prisma/client.js';
import { UserRole, UserStatus } from '../generated/prisma/enums.js';
import { normalizeTrMobile } from '../common/utils/phone.js';
import { DomainEvents } from '../events/domain-events.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VerificationService } from '../verification/verification.service.js';
import type { AuthResponseDto, AuthTokensDto, AuthUserDto } from './dto/auth-response.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { ChangePasswordDto, ResetPasswordDto } from './dto/password-reset.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { UpdateMeDto } from './dto/update-me.dto.js';
import { consentData } from './dto/consent.js';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  /** Yönetici firmanın panelini görüntülüyorsa yöneticinin kimliği */
  imp?: string;
}

export const BCRYPT_ROUNDS = 12;
/** Şifresi olmayan (yalnızca Google/Apple ile giren) hesaplar. Geçerli bir bcrypt özeti değildir. */
export const OAUTH_ONLY_PASSWORD = '!';
/**
 * Yenileme anahtarının ömrü. Her yenilemede yeni anahtar bu kadar süreyle verilir (kaydırmalı):
 * uygulamayı bir yıl içinde en az bir kez açan kullanıcı, kendisi çıkış yapana kadar oturumda kalır.
 */
export const REFRESH_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;
/**
 * Aynı anahtarla aynı anda gelen yenilemeler (ör. iki istek birden 401 aldı) birbirinin anahtarını
 * iptal etmesin diye, bu süreden yeni olan ve henüz kullanılmamış yedek anahtar iptal edilmez.
 */
const PARALLEL_REFRESH_WINDOW_MS = 60 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly verification: VerificationService,
    private readonly events: DomainEvents,
  ) {}

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    const phone = this.requirePhone(dto.phone);
    const email = dto.email?.trim().toLowerCase() || null;

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ phone }, ...(email ? [{ email }] : [])] },
      select: { phone: true },
    });
    if (existing) {
      throw new ConflictException(
        existing.phone === phone
          ? 'Bu telefon numarası zaten kayıtlı'
          : 'Bu e-posta adresi zaten kayıtlı',
      );
    }

    const user = await this.prisma.user.create({
      data: {
        role: dto.role,
        fullName: dto.fullName.trim(),
        phone,
        email,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        ...consentData(dto),
      },
    });
    // İlk doğrulama kodu kayıtla birlikte gider; gönderilemezse kullanıcı doğrulama ekranından yeniden ister
    if (email) {
      await this.verification.sendEmailCode(user.id).catch(() => this.logger.warn('Kayıt sonrası e-posta kodu gönderilemedi'));
    }
    if (user.role === UserRole.COMPANY) this.events.emit('company_account.created', { userId: user.id });
    return this.signIn(user);
  }

  /** Oturum açar: yeni erişim ve yenileme anahtarı (Google/Apple girişi de bunu kullanır) */
  async signIn(user: User): Promise<AuthResponseDto> {
    if (user.deletedAt) throw new UnauthorizedException('Bu hesap silinmiş');
    if (user.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Hesabınız askıya alınmış');
    return { user: await this.toAuthUser(user), ...(await this.issueTokens(user)) };
  }

  /** Telefon ya da e-posta + şifre. Yüklü eski uygulamalar alanı `phone` adıyla gönderir. */
  async login(dto: LoginDto): Promise<AuthResponseDto> {
    const user = await this.findByLogin(dto.login ?? dto.phone ?? '');
    if (user && !user.deletedAt && user.passwordHash === OAUTH_ONLY_PASSWORD) {
      throw new UnauthorizedException('Bu hesap Google veya Apple ile açıldı. Giriş sayfasındaki düğmeyle devam et.');
    }
    const valid = user && !user.deletedAt && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!user || !valid) {
      throw new UnauthorizedException('Telefon numarası, e-posta veya şifre hatalı');
    }
    return this.signIn(user);
  }

  /** "Şifremi unuttum" 1. adım: kod gönderilirse denetim kaydına yazılır. Ayrıntı: docs/dogrulama.md */
  async forgotPassword(email: string): Promise<void> {
    const userId = await this.verification.sendPasswordResetCode(email);
    if (!userId) return;
    await this.prisma.auditLog.create({
      data: { actorId: userId, action: 'password_reset.request', entityType: 'User', entityId: userId },
    });
  }

  /**
   * "Şifremi unuttum" 2. adım: kod doğruysa şifre değişir ve açık oturumların hepsi kapanır
   * (şifreyi bilen biri başka cihazda oturum açmışsa da düşer).
   */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const user = await this.verification.consumePasswordResetCode(dto.email, dto.code);
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: user.id,
          action: 'password_reset.complete',
          entityType: 'User',
          entityId: user.id,
          details: { hadPassword: user.passwordHash !== OAUTH_ONLY_PASSWORD },
        },
      }),
    ]);
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<AuthTokensDto> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash === OAUTH_ONLY_PASSWORD) {
      throw new BadRequestException('Hesabının şifresi yok. Şifre belirlemek için e-postana kod gönder.');
    }
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Şu anki şifren hatalı');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    // Şifreyi bilen biri başka cihazda oturum açmışsa düşer; bu cihaz yeni anahtarlarla devam eder
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.auditLog.create({
        data: { actorId: userId, action: 'password.change', entityType: 'User', entityId: userId },
      }),
    ]);
    return this.issueTokens(user);
  }

  /**
   * Yenileme anahtarını tek kullanımlık olarak döndürür (rotation).
   *
   * Kullanılmış bir anahtar yeniden gelirse iki durum ayrılır:
   * - Yerine verilen anahtar hiç kullanılmadıysa istemci yanıtı almamıştır (ağ koptu, uygulama
   *   kapandı, iki istek aynı anda gitti): oturum düşürülmez, yeni anahtar verilir.
   * - Yerine verilen anahtar kullanıldıysa anahtar iki farklı yerde demektir (çalınmış olabilir):
   *   kullanıcının bütün oturumları kapatılır.
   * Çıkış, şifre değişimi, hesap silme ve yönetimin kapattığı oturumlar (revokedAt) hiç açılmaz.
   */
  async refresh(refreshToken: string): Promise<AuthTokensDto> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    const expired = () => new UnauthorizedException('Oturum süresi dolmuş, tekrar giriş yapın');
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) throw expired();
    if (stored.user.status !== UserStatus.ACTIVE || stored.user.deletedAt) {
      throw new UnauthorizedException('Hesabınız askıya alınmış');
    }

    if (!stored.replacedAt) {
      // Aynı anda iki yenileme gelirse yalnızca biri anahtarı "ilk kez" kullanmış sayılır
      const claimed = await this.prisma.refreshToken.updateMany({
        where: { id: stored.id, replacedAt: null, revokedAt: null },
        data: { replacedAt: new Date() },
      });
      if (claimed.count === 1) return this.issueReplacement(stored.id, stored.user);
    }
    return this.refreshReused(stored.id, stored.user);
  }

  /** Daha önce kullanılmış anahtarla gelen yenileme: yukarıdaki açıklamaya bakın. */
  private async refreshReused(id: string, user: User): Promise<AuthTokensDto> {
    const current = await this.prisma.refreshToken.findUniqueOrThrow({ where: { id } });
    const replacement = current.replacedById
      ? await this.prisma.refreshToken.findUnique({ where: { id: current.replacedById } })
      : null;
    if (current.revokedAt || (replacement && (replacement.replacedAt || replacement.revokedAt))) {
      this.logger.warn(`Kullanılmış yenileme anahtarı tekrar geldi, oturumlar kapatıldı (kullanıcı ${user.id})`);
      await this.revokeAllForUser(user.id);
      throw new UnauthorizedException('Oturum süresi dolmuş, tekrar giriş yapın');
    }
    // Yanıtı kaybolan eski yedek artık hiçbir yerde değil; aynı anda gelen istekteyse dokunulmaz
    if (replacement && Date.now() - replacement.createdAt.getTime() > PARALLEL_REFRESH_WINDOW_MS) {
      await this.prisma.refreshToken.updateMany({
        where: { id: replacement.id, replacedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return this.issueReplacement(id, user);
  }

  private async issueReplacement(previousId: string, user: User): Promise<AuthTokensDto> {
    const { tokens, id } = await this.createTokens(user);
    await this.prisma.refreshToken.update({ where: { id: previousId }, data: { replacedById: id } });
    return tokens;
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new UnauthorizedException();
    return this.toAuthUser(user);
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new UnauthorizedException();
    const fullName = dto.fullName.trim().replace(/\s+/g, ' ');
    if (fullName.length < 3) throw new BadRequestException('Ad soyad en az 3 karakter olmalı');
    if (fullName === user.fullName) return this.toAuthUser(user);
    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { fullName } }),
      this.prisma.auditLog.create({
        data: {
          actorId: userId,
          action: 'user.update_name',
          entityType: 'User',
          entityId: userId,
          details: { before: user.fullName, after: fullName },
        },
      }),
    ]);
    return this.toAuthUser(updated);
  }

  private async issueTokens(user: Pick<User, 'id' | 'role'>): Promise<AuthTokensDto> {
    return (await this.createTokens(user)).tokens;
  }

  private async createTokens(user: Pick<User, 'id' | 'role'>): Promise<{ tokens: AuthTokensDto; id: string }> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    const refreshToken = randomBytes(48).toString('base64url');
    const { id } = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
      select: { id: true },
    });
    // Giriş ve oturum yenileme son görülmeyi günceller (yönetici görüntülemesi buradan geçmez).
    // Ayrı ve hatası yutulan yazma: aynı anda gelen yenilemelerde ya da kayıtta kilit çakışması oturumu düşürmesin.
    await this.prisma.user
      .updateMany({ where: { id: user.id }, data: { lastSeenAt: new Date() } })
      .catch(() => undefined);
    return { tokens: { accessToken: await this.jwt.signAsync(payload), refreshToken }, id };
  }

  private async revokeAllForUser(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async toAuthUser(user: User): Promise<AuthUserDto> {
    return {
      id: user.id,
      role: user.role,
      fullName: user.fullName,
      phone: user.phone,
      email: user.email,
      phoneVerified: user.phoneVerifiedAt !== null,
      emailVerified: user.emailVerifiedAt !== null,
      verified: await this.verification.isAccountVerified(user),
      hasPassword: user.passwordHash !== OAUTH_ONLY_PASSWORD,
    };
  }

  /** "@" içeriyorsa e-posta, değilse cep telefonu olarak aranır */
  private async findByLogin(input: string): Promise<User | null> {
    const value = input.trim();
    if (value.includes('@')) return this.prisma.user.findUnique({ where: { email: value.toLowerCase() } });
    const phone = normalizeTrMobile(value);
    return phone ? this.prisma.user.findUnique({ where: { phone } }) : null;
  }

  private requirePhone(input: string): string {
    const phone = normalizeTrMobile(input);
    if (!phone) throw new BadRequestException('Geçerli bir cep telefonu numarası girin');
    return phone;
  }
}
