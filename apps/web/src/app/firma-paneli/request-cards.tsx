import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import type { CompanyRequest } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { routeText } from "@/lib/geo";
import { homeTypeLabel } from "@/lib/request-options";
import { RequestFlags, RequestStateBadge, daysText, daysUntil, isQuoteClosed, route } from "./request-bits";

/**
 * Kartlar, kap tabloya yetecek kadar genişleyince gizlenir. Ekrana değil kaba bakılır (Tailwind
 * @container): yan menü ve yan yana bölümler yüzünden geniş ekranda da kap dar kalabiliyor.
 * Tablonun kabı aynı sınıfla açılmalı: REQUEST_TABLE_CLASS.
 */
const CARDS_HIDDEN = { 768: "@3xl:hidden", 896: "@4xl:hidden" } as const;
export const REQUEST_TABLE_CLASS = { 768: "hidden @3xl:block", 896: "hidden @4xl:block" } as const;

/**
 * Gelen talepler, dar alanda kart olarak: tablo sığmayınca yana kayıyor ve "Teklif ver"
 * görünmez kalıyordu. Her kartta güzergâh, tarih, dikkat işaretleri ve tam genişlik turuncu düğme.
 * Geniş alanda aynı liste tablo olarak gösterilir; bu bileşen orada gizlenir. Üst öğe `@container` olmalı.
 */
export function RequestCards({
  label,
  items,
  empty,
  tableFrom,
  className = "",
}: {
  label: string;
  items: CompanyRequest[];
  empty: React.ReactNode;
  /** Kap bu genişliğe (px) ulaşınca kartlar yerine tablo görünür */
  tableFrom: keyof typeof CARDS_HIDDEN;
  className?: string;
}) {
  const hidden = CARDS_HIDDEN[tableFrom];
  if (items.length === 0) {
    return (
      <p
        className={`rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-600 shadow-sm ${hidden} ${className}`}
      >
        {empty}
      </p>
    );
  }
  return (
    <ul aria-label={label} className={`grid grid-cols-1 gap-3 @xl:grid-cols-2 ${hidden} ${className}`}>
      {items.map((r) => {
        const href = `/firma-paneli/talepler/${r.id}`;
        const days = daysUntil(r.moveDate);
        return (
          <li key={r.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <Link href={href} className="min-w-0 font-semibold leading-snug text-slate-900 hover:text-brand-700 hover:underline">
                {route(r)}
              </Link>
              <RequestStateBadge request={r} />
            </div>
            <p className="mt-2 text-sm text-slate-900">
              <span className="font-medium">{formatDate(r.moveDate)}</span>
              <span className="text-slate-600">
                {" · "}
                {[daysText(days), r.isDateFlexible && "esnek"].filter(Boolean).join(" · ")}
              </span>
            </p>
            <p className="mt-0.5 text-sm text-slate-600">
              {[
                homeTypeLabel(r.homeType),
                routeText(r) ?? (r.distanceKm ? `${r.distanceKm} km` : "Şehir içi"),
                r.estimatedVolumeM3 && `~${r.estimatedVolumeM3} m³`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <RequestFlags request={r} className="mt-2" />
            <p className="mt-3 text-xs text-slate-600">
              {r.quoteCount === 0 ? "Henüz teklif yok" : `${r.quoteCount} firma teklif verdi`} (en fazla {r.quoteLimit}) · Son gün{" "}
              {formatDate(r.expiresAt)}
            </p>
            <div className="mt-auto pt-3">
              {r.myQuote ? (
                <ButtonLink href={href} variant="secondary" className="min-h-12 w-full">
                  Teklifini gör
                </ButtonLink>
              ) : isQuoteClosed(r) ? (
                <ButtonLink href={href} variant="secondary" className="min-h-12 w-full">
                  Talebi gör
                </ButtonLink>
              ) : (
                <ButtonLink href={href} variant="accent" className="min-h-12 w-full text-base">
                  Teklif ver
                </ButtonLink>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
