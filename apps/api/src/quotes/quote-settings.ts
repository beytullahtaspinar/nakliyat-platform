import { QuoteStatus } from '../generated/prisma/enums.js';

/**
 * Teklif kuralları. Bir talebe en fazla `maxQuotesPerRequest` firma teklif verebilir: müşteri çok sayıda teklif
 * arasında boğulmasın, firmalar da kazanma şansı düşük talebe kredi harcamasın.
 */
export interface QuoteSettings {
  maxQuotesPerRequest: number;
}

export const QUOTE_LIMIT_MIN = 1;
export const QUOTE_LIMIT_MAX = 50;

export const DEFAULT_QUOTE_SETTINGS: QuoteSettings = { maxQuotesPerRequest: 10 };

/**
 * Sınıra sayılan teklifler. Geri çekilen teklif sayılmaz (müşterinin listesinden kalkar, yeri başka firmaya açılır);
 * bekleyen, kabul edilen ve reddedilen teklifler sayılır. Reddedilen teklif zaten yalnızca başka teklif kabul
 * edilip talep kapanınca oluşur.
 */
export const COUNTED_QUOTE = { status: { not: QuoteStatus.WITHDRAWN } } as const;

/** Kayıttaki ayar eksik ya da bozuksa varsayılan kullanılır */
export function normalizeQuoteSettings(raw: unknown): QuoteSettings {
  const v = (raw as { maxQuotesPerRequest?: unknown } | null)?.maxQuotesPerRequest;
  const valid = typeof v === 'number' && Number.isInteger(v) && v >= QUOTE_LIMIT_MIN && v <= QUOTE_LIMIT_MAX;
  return { maxQuotesPerRequest: valid ? v : DEFAULT_QUOTE_SETTINGS.maxQuotesPerRequest };
}
