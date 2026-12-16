const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Istanbul",
});

export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const monthFormat = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "Europe/Istanbul" });

/** "Ekim 2026" */
export const formatMonth = (iso: string) => monthFormat.format(new Date(iso));

const dateTimeFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

/** Türkiye saatiyle tarih ve saat: "2 Ekim 2026 14:40" */
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

const moneyFormat = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 0,
});

export const formatMoney = (value: string | number) => moneyFormat.format(Number(value));

export const floorLabel = (floor: number) =>
  floor < 0 ? "Bodrum kat" : floor === 0 ? "Zemin kat" : `${floor}. kat`;

/** "+905321234567" → "0532 123 45 67" */
export function formatPhone(phone: string): string {
  const m = phone.match(/^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/);
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

export const place = (city: string | null, district: string | null) =>
  [city, district].filter(Boolean).join(", ");

const DAY_MS = 24 * 60 * 60 * 1000;
const istanbulDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" });
const timeFormat = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

/**
 * Yönetimdeki "Son görülme": hiç görülmemiş, son 7 gün (aktif), 8-30 gün, 30 günden uzun (pasif).
 * text: "Bugün 14:20", "Dün 09:05", "5 gün önce" ya da tarih. Saat Türkiye saatiyle.
 */
export function lastSeen(iso: string | null, now = new Date()) {
  if (!iso) return { level: "never" as const, text: "Hiç görülmedi", label: "Hiç girmedi" };
  const seen = new Date(iso);
  const days = Math.round(
    (Date.parse(istanbulDay.format(now)) - Date.parse(istanbulDay.format(seen))) / DAY_MS,
  );
  const ageMs = now.getTime() - seen.getTime();
  const text =
    days <= 0 ? `Bugün ${timeFormat.format(seen)}` : days === 1 ? `Dün ${timeFormat.format(seen)}` : days <= 30 ? `${days} gün önce` : formatDate(iso);
  if (ageMs <= 7 * DAY_MS) return { level: "active" as const, text, label: "Aktif" };
  if (ageMs <= 30 * DAY_MS) return { level: "recent" as const, text, label: "Az aktif" };
  return { level: "passive" as const, text, label: "Pasif" };
}
