import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { QUOTE_LIMIT_MAX, QUOTE_LIMIT_MIN } from '../quote-settings.js';

const range = `Talep başına teklif sınırı ${QUOTE_LIMIT_MIN} ile ${QUOTE_LIMIT_MAX} arasında olmalı`;

export class UpdateQuoteSettingsDto {
  @ApiPropertyOptional({ minimum: QUOTE_LIMIT_MIN, maximum: QUOTE_LIMIT_MAX, description: 'Bir talebe en fazla kaç firma teklif verebilir' })
  @IsOptional()
  @IsInt({ message: 'Talep başına teklif sınırı tam sayı olmalı' })
  @Min(QUOTE_LIMIT_MIN, { message: range })
  @Max(QUOTE_LIMIT_MAX, { message: range })
  maxQuotesPerRequest?: number;
}
