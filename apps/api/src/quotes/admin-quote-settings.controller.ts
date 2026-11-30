import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../generated/prisma/enums.js';
import { UpdateQuoteSettingsDto } from './dto/update-quote-settings.dto.js';
import { QuoteSettingsService } from './quote-settings.service.js';

@ApiTags('Admin: teklif ayarları')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/quote-settings')
export class AdminQuoteSettingsController {
  constructor(private readonly settings: QuoteSettingsService) {}

  @Get()
  get() {
    return this.settings.adminSettings();
  }

  @Patch()
  update(@CurrentUser() admin: AuthUser, @Body() dto: UpdateQuoteSettingsDto) {
    return this.settings.update(admin.id, { ...dto });
  }
}
