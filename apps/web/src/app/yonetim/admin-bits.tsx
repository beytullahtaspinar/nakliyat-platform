import { Badge } from "@/components/ui/card";
import type { UserRole, VerificationStatus } from "@/lib/api";
import { formatDateTime, lastSeen } from "@/lib/format";

export const ROLE_LABELS: Record<UserRole, string> = { CUSTOMER: "Müşteri", COMPANY: "Firma", ADMIN: "Yönetici" };

export const VERIFICATION: Record<VerificationStatus, { label: string; tone: "warning" | "success" | "neutral" }> = {
  PENDING: { label: "Onay bekliyor", tone: "warning" },
  VERIFIED: { label: "Onaylı", tone: "success" },
  REJECTED: { label: "Reddedildi", tone: "neutral" },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const v = VERIFICATION[status];
  return <Badge tone={v.tone}>{v.label}</Badge>;
}

const SEEN_TONE = { active: "success", recent: "neutral", passive: "warning", never: "neutral" } as const;

/** Son görülme: durum rozeti + "Bugün 14:20" / "5 gün önce"; tam zaman ipucunda */
export function LastSeen({ at }: { at: string | null }) {
  const s = lastSeen(at);
  return (
    <span className="flex flex-wrap items-center gap-1.5" title={at ? formatDateTime(at) : undefined}>
      <Badge tone={SEEN_TONE[s.level]}>{s.label}</Badge>
      {at && <span className="whitespace-nowrap text-xs text-slate-600">{s.text}</span>}
    </span>
  );
}

/** Etkinlik süzgeci: adres değeri → API'nin activity değeri */
export const ACTIVITY_FILTERS: { value: string; label: string; activity?: "active7" | "active30" | "passive" }[] = [
  { value: "tumu", label: "Hepsi" },
  { value: "aktif", label: "Son 7 gün aktif", activity: "active7" },
  { value: "aktif-30", label: "Son 30 gün aktif", activity: "active30" },
  { value: "pasif", label: "30+ gün pasif", activity: "passive" },
];

export { DataTable, EmptyRow, FilterTabs, PageHeader, Pager, SearchForm, query, td, th } from "@/components/panel/panel-bits";
