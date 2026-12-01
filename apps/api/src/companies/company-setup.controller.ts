import { Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../generated/prisma/enums.js';
import { CompaniesService } from './companies.service.js';

@ApiTags('Firma: profil')
@ApiBearerAuth()
@Roles(UserRole.COMPANY)
@Controller('company/setup')
export class CompanySetupController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @ApiOperation({
    summary: 'Kayıt sihirbazı: adımlar ve durum',
    description:
      'Adımlar sırasıyla firma (ad, unvan, vergi no, merkez il), bolge (hizmet illeri), tanitim (isteğe bağlı), belgeler, arac, onay. Firma bilgisi girilmemiş hesapta da çalışır (status NO_PROFILE).',
  })
  get(@CurrentUser() user: AuthUser) {
    return this.companies.setup(user.id);
  }

  @Post('submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Onaya gönder',
    description: 'Zorunlu adımlar tamamsa firma incelemeye alınır. Reddedilen firma düzeltip yeniden gönderebilir.',
  })
  submit(@CurrentUser() user: AuthUser) {
    return this.companies.submitForReview(user.id);
  }
}
