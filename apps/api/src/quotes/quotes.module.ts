import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { VerificationModule } from '../verification/verification.module.js';
import { AdminQuoteSettingsController } from './admin-quote-settings.controller.js';
import { CompanyQuotesController } from './company-quotes.controller.js';
import { CustomerQuotesController } from './customer-quotes.controller.js';
import { QuoteCallsController } from './quote-calls.controller.js';
import { QuoteSettingsService } from './quote-settings.service.js';
import { QuotesService } from './quotes.service.js';

@Module({
  imports: [MediaModule, VerificationModule],
  controllers: [CompanyQuotesController, CustomerQuotesController, QuoteCallsController, AdminQuoteSettingsController],
  providers: [QuotesService, QuoteSettingsService],
  exports: [QuoteSettingsService],
})
export class QuotesModule {}
