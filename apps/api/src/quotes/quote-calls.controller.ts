import { Body, Controller, HttpCode, HttpStatus, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UserRole } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QuoteCallDto } from './dto/quote-call.dto.js';
import { quoteOpensContact } from './quote-contact.js';

@ApiTags('Teklif aramaları')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER, UserRole.COMPANY)
@Controller('quotes')
export class QuoteCallsController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Teklifle açılan telefonda "Ara" düğmesine basıldı: istatistik için kaydedilir. Yalnızca teklifin tarafları
   * (talep sahibi ya da teklifi veren firma) ve telefon açıkken; yönetici hesaba geçmişse sayılmaz.
   */
  @Post(':id/calls')
  @HttpCode(HttpStatus.NO_CONTENT)
  async record(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() { channel }: QuoteCallDto) {
    const quote = await this.prisma.quote.findFirst({
      where: {
        id,
        ...(user.role === UserRole.CUSTOMER ? { request: { customerId: user.id } } : { company: { ownerId: user.id } }),
      },
      include: { request: true },
    });
    if (!quote || !quoteOpensContact(quote, quote.request)) throw new NotFoundException('Teklif bulunamadı');
    if (user.impersonatorId) return;
    await this.prisma.quoteCall.create({ data: { quoteId: quote.id, callerId: user.id, callerRole: user.role, channel } });
  }
}
