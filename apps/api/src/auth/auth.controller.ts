import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { AccountRoleService } from '../account/account-role.service.js';
import { UserRole } from '../generated/prisma/enums.js';
import { AuthService } from './auth.service.js';
import { AuthResponseDto, AuthTokensDto, AuthUserDto } from './dto/auth-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { ChangePasswordDto, ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { UpdateMeDto } from './dto/update-me.dto.js';

// Kaba kuvvet denemelerine karşı: IP başına dakikada 10 istek. Tarayıcı testleri tüm girişleri
// tek IP'den yaptığı için sınırı AUTH_RATE_LIMIT ile yükseltir; canlıda tanımlanmaz.
const AUTH_THROTTLE = { default: { limit: Number(process.env.AUTH_RATE_LIMIT) || 10, ttl: 60_000 } };

@ApiTags('Kimlik doğrulama')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly roles: AccountRoleService,
  ) {}

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  @ApiOkResponse({ type: AuthResponseDto })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthResponseDto })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  // Şifre girişi gibi sıkı sınır yok: anahtar tahmin edilemez (384 bit) ve mobil operatörlerde
  // binlerce kullanıcı aynı IP'yi paylaşır; genel sınır (IP başına dakikada 120) geçerli.
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthTokensDto })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  /** Hesap varsa e-postaya 15 dakika geçerli kod gönderir. Yanıt her durumda aynıdır (hesap var mı belli olmaz). */
  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('forgot-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
  }

  /** Kodla yeni şifre belirler; tüm oturumlar kapanır, kullanıcı yeni şifreyle giriş yapar. */
  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto);
  }

  /**
   * Oturum açıkken şifre değiştirme: şu anki şifre doğrulanır, tüm oturumlar kapanır ve bu cihaz için
   * yeni anahtarlar döner. Şifresi olmayan (Google/Apple) hesap "Şifremi unuttum" ile belirler.
   */
  @ApiBearerAuth()
  @Throttle(AUTH_THROTTLE)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthTokensDto })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    if (user.impersonatorId) throw new ForbiddenException('Yönetici görünümündeyken şifre değiştirilemez');
    return this.auth.changePassword(user.id, dto);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Body() dto: RefreshDto) {
    await this.auth.logout(dto.refreshToken);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOkResponse({ type: AuthUserDto })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  /** Kullanıcı kendi adını düzeltir (ör. kayıtta yanlış yazılan ad). Telefon ve e-posta doğrulamayla değişir. */
  @ApiBearerAuth()
  @Patch('me')
  @ApiOkResponse({ type: AuthUserDto })
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    if (user.impersonatorId) throw new ForbiddenException('Yönetici görünümündeyken ad değiştirilemez');
    return this.auth.updateMe(user.id, dto);
  }

  /** Müşteri hesabı firma hesabına çevrilebilir mi; çevrilemiyorsa nedenleri (yanlış türde kaydolan firma için) */
  @ApiBearerAuth()
  @Get('me/company-conversion')
  companyConversion(@CurrentUser() user: AuthUser) {
    if (user.role !== UserRole.CUSTOMER) throw new ForbiddenException('Yalnızca taşınma (müşteri) hesapları firmaya çevrilebilir');
    return this.roles.check(user.id, UserRole.COMPANY);
  }

  /**
   * "Taşınacağım" diye kaydolan nakliyat firması aynı hesabı (telefon, e-posta, şifre korunur) firma hesabına çevirir.
   * Sahiplik giriş yapılmış oturumla zaten kanıtlıdır; yönetici görünümünde yapılamaz. Yeni rolle anahtar döner.
   */
  @ApiBearerAuth()
  @Throttle(AUTH_THROTTLE)
  @Post('me/company-conversion')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: AuthResponseDto })
  async convertToCompany(@CurrentUser() user: AuthUser) {
    if (user.impersonatorId) throw new ForbiddenException('Yönetici görünümündeyken hesap türü değiştirilemez');
    if (user.role !== UserRole.CUSTOMER) throw new ForbiddenException('Yalnızca taşınma (müşteri) hesapları firmaya çevrilebilir');
    const updated = await this.roles.change(user.id, UserRole.COMPANY, user.id, 'self');
    return this.auth.signIn(updated);
  }
}
