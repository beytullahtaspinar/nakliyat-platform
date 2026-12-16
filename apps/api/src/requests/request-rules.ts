import { MoveOutcome, RequestStatus } from '../generated/prisma/enums.js';
import { todayInTurkey } from '../media/company-document-rules.js';

/**
 * Talebin süresi ve teklif seçmeyen müşterinin takibi (docs/talep-suresi-ve-takip.md).
 * Taşınma tarihi gün olarak saklanır (UTC gece yarısı, "2026-12-20T00:00:00Z"); gün sınırları Türkiye saatiyledir.
 */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Türkiye saati sabit UTC+3 */
const TR_OFFSET_MS = 3 * HOUR_MS;

/** "Tarihim esnek, birkaç gün önce veya sonra da olabilir" diyen talepte taşınma tarihinden sonra tanınan gün */
export const FLEXIBLE_DATE_DAYS = 3;
/** Teklif toplama en fazla bu kadar gün sürer (uzak tarihli talepte müşteri yeniden talep açar) */
export const MAX_OPEN_DAYS = 30;
/** İlk tekliften bu kadar saat sonra hâlâ seçim yoksa müşteriye "teklifleri değerlendirdin mi?" hatırlatması */
export const QUOTE_REMINDER_AFTER_HOURS = 24;
/** "Taşındın mı?" sorusu taşınma tarihi (esneklik dahil) geçtikten sonra en geç bu kadar gün içinde sorulur; daha eskisi sorulmaz */
export const MOVE_OUTCOME_ASK_DAYS = 7;

/**
 * Taşınma tarihinin (esneklik dahil) bittiği an: son günün son anı, TSİ 23:59:59.999. Gün sonundan bir milisaniye
 * önce tutulur ki ekranlarda "son gün" olarak doğru gün görünsün (TSİ 24:00 ertesi günün başıdır).
 * Kesin tarihte taşınma gününün sonu, esnek tarihte FLEXIBLE_DATE_DAYS gün sonrasının sonu.
 */
export function moveWindowEnd(moveDate: Date, isDateFlexible: boolean) {
  const dayStartUtc = Date.parse(`${moveDate.toISOString().slice(0, 10)}T00:00:00.000Z`);
  return new Date(dayStartUtc + (1 + (isDateFlexible ? FLEXIBLE_DATE_DAYS : 0)) * DAY_MS - TR_OFFSET_MS - 1);
}

/** Teklif toplama ve kabulün kapandığı an: taşınma tarihi (esneklik dahil) biter ya da açılıştan MAX_OPEN_DAYS gün geçer */
export function requestExpiresAt(moveDate: Date, isDateFlexible: boolean, openedAt: Date) {
  return new Date(Math.min(moveWindowEnd(moveDate, isDateFlexible).getTime(), openedAt.getTime() + MAX_OPEN_DAYS * DAY_MS));
}

/** Süresi dolunca kapanan durumlar: teklif bekleyen ve doğrulama bekleyen taslak */
export const EXPIRABLE_STATUSES = [RequestStatus.OPEN, RequestStatus.DRAFT];

/** Teklif seçilmeden kapanan ya da kapanmak üzere olan talep: "taşındın mı?" yalnız bunlara sorulur */
export const UNBOOKED_STATUSES = [RequestStatus.OPEN, RequestStatus.EXPIRED];

export const MOVE_OUTCOMES = Object.values(MoveOutcome);

/**
 * Müşteri "taşındın mı?" sorusunu yanıtlayabilir mi: teklif seçmemiş, en az bir teklif almış ve taşınma günü gelmiş.
 * Yanıt sonradan değiştirilebilir.
 */
export function canAnswerMoveOutcome(
  request: { status: RequestStatus; moveDate: Date },
  quoteCount: number,
  now = new Date(),
) {
  return (
    (UNBOOKED_STATUSES as RequestStatus[]).includes(request.status) &&
    quoteCount > 0 &&
    request.moveDate.toISOString().slice(0, 10) <= todayInTurkey(now)
  );
}
