import { QuoteStatus, RequestStatus } from '../generated/prisma/enums.js';

/**
 * Teklifle açılan iletişim (kullanıcı kararı 2026-12-16): firma bir talebe teklif verince firma ile talep sahibi
 * birbirinin adını ve telefonunu görür, kabulden önce arayıp ikna edebilir. Açık adres ve harita konumu yine
 * yalnızca kabulden sonra açılır; herkese açık sayfalarda ve yapısal veride telefon gösterilmez.
 *
 * Açık kalır: bekleyen teklif talep açıkken, kabul edilen teklif her zaman. Geri çekilen, reddedilen (başka firma
 * seçildi) ve iptal edilen talepteki teklifte kapanır.
 */
export function quoteOpensContact(
  quote: { status: QuoteStatus },
  request: { status: RequestStatus; deletedAt: Date | null },
): boolean {
  if (request.deletedAt) return false;
  if (quote.status === QuoteStatus.ACCEPTED) return true;
  return quote.status === QuoteStatus.PENDING && request.status === RequestStatus.OPEN;
}

/** Karşı tarafın iletişim bilgisi; telefon yoksa (eski sosyal giriş hesabı) gösterilmez */
export function contactView(user: { fullName: string; phone: string | null } | null | undefined) {
  if (!user?.phone) return null;
  return { fullName: user.fullName, phone: user.phone };
}
