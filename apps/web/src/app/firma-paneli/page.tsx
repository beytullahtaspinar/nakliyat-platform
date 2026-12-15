import type { Metadata } from "next";
import Link from "next/link";
import { RoleMismatchNotice } from "@/components/auth/role-mismatch-notice";
import { CompanyBadges } from "@/components/company-badges";
import { DataTable, EmptyRow, PageHeader, StatGrid, TableHeading, td, th, type Stat } from "@/components/panel/panel-bits";
import { AppDownloadCard } from "@/components/store-badges";
import { ButtonLink } from "@/components/ui/button";
import { InboxIcon } from "@/components/ui/icons";
import {
  apiFetch,
  type BadgeProgress,
  type CompanyBooking,
  type CompanyOverview,
  type CompanyRequest,
  type Paginated,
} from "@/lib/api";
import { CreditTable } from "@/components/credits/credit-table";
import { BADGE_KEYS, BADGE_ORDER } from "@/lib/badges";
import { getCompanyContext } from "@/lib/company";
import { regionHref } from "@/lib/company-setup";
import { formatDate, formatMoney, formatPhone, place } from "@/lib/format";
import { formatCredits, type CompanyCreditSummary, type CreditTransaction } from "@/lib/credits";
import { homeTypeLabel } from "@/lib/request-options";
import { QuoteLimitBadge, RequestFlags, isQuoteClosed, quoteCountText, route } from "./request-bits";
import { REQUEST_TABLE_CLASS, RequestCards } from "./request-cards";

export const metadata: Metadata = { title: { absolute: "Pano | Firma paneli" } };

const percent = (ratio: number | null) => (ratio === null ? "—" : `%${Math.round(ratio * 100)}`);
const monthName = (month: string) =>
  new Intl.DateTimeFormat("tr-TR", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

/** Firma panosu: bekleyen işler, özet sayılar, yeni talepler ve yaklaşan işler */
export default async function CompanyDashboardPage({ searchParams }: PageProps<"/firma-paneli">) {
  const { token, profile, user } = await getCompanyContext();
  if (!profile) return null;
  const { giris } = await searchParams;
  const [overview, fresh, upcoming, badges, credits, recentCredits] = await Promise.all([
    apiFetch<CompanyOverview>("/company/overview", { token }),
    apiFetch<Paginated<CompanyRequest>>("/company/requests?quoted=no&limit=5", { token }),
    apiFetch<Paginated<CompanyBooking>>("/company/bookings?status=SCHEDULED&limit=5", { token }),
    apiFetch<BadgeProgress>("/company/profile/badges", { token }).catch(() => null),
    apiFetch<CompanyCreditSummary>("/company/credits", { token }).catch(() => null),
    apiFetch<Paginated<CreditTransaction>>("/company/credits/transactions?limit=5", { token }).catch(() => null),
  ]);
  // Kredi sekmesiyle aynı kural: sistem açıksa ya da bakiye varsa kredi takibi gösterilir
  const showCredits = !!credits && (credits.enabled || credits.balance > 0);
  const earned = badges ? BADGE_ORDER.filter((code) => badges[BADGE_KEYS[code]].earned) : [];
  const { requests, quotes, bookings, revenue, rating } = overview;

  const stats: Stat[] = [
    {
      label: "Teklif bekleyen talep",
      value: requests.notQuoted,
      href: "/firma-paneli/talepler",
      hint: `Bölgende ${requests.open} açık talep`,
      highlight: requests.notQuoted > 0,
    },
    { label: "Bekleyen teklifin", value: quotes.pending, href: "/firma-paneli/teklifler?durum=bekleyen" },
    { label: "Önümüzdeki 7 gün", value: bookings.next7Days, href: "/firma-paneli/takvim?gorunum=hafta", hint: "planlı taşıma" },
    { label: "Planlanmış iş", value: bookings.scheduled, href: "/firma-paneli/isler?durum=planli" },
    {
      label: `${monthName(revenue.month)} cirosu`,
      value: formatMoney(revenue.thisMonthTry),
      href: "/firma-paneli/isler",
      hint: `Geçen ay ${formatMoney(revenue.lastMonthTry)}`,
    },
    { label: "Kazanma oranı", value: percent(quotes.winRate), href: "/firma-paneli/teklifler", hint: "son 90 gün" },
    { label: "Tamamlanan iş", value: bookings.completed, href: "/firma-paneli/isler?durum=tamamlanan" },
    {
      label: "Müşteri puanı",
      value: rating.count > 0 ? rating.average.toLocaleString("tr-TR", { maximumFractionDigits: 1 }) : "—",
      href: "/firma-paneli/degerlendirmeler",
      hint: `${rating.count} değerlendirme`,
    },
  ];

  return (
    <>
      <RoleMismatchNotice role="COMPANY" show={giris} />
      <PageHeader
        title="Pano"
        description={`Hoş geldin ${user.fullName.split(" ")[0]}. Bekleyen işlerin ve genel durum.`}
        actions={
          earned.length > 0 && (
            <Link href="/firma-paneli/degerlendirmeler#rozetler" className="block w-fit" aria-label="Rozetlerin">
              <CompanyBadges badges={earned} />
            </Link>
          )
        }
      />
      {requests.notQuoted > 0 && (
        <section
          aria-labelledby="teklif-bekleyen"
          className="mb-5 flex flex-col gap-3 rounded-xl border border-accent-300 bg-accent-50 p-4 shadow-sm sm:flex-row sm:items-center"
        >
          <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-accent-500 text-brand-950 sm:flex">
            <InboxIcon />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="teklif-bekleyen" className="font-semibold text-slate-900">
              {requests.notQuoted} talep teklifini bekliyor
            </h2>
            <p className="mt-0.5 text-sm text-slate-700">Müşteriler ilk gelen teklifleri daha çok değerlendiriyor. Hemen bak, teklifini ver.</p>
          </div>
          <ButtonLink href="/firma-paneli/talepler" variant="accent" className="min-h-12 w-full sm:w-auto">
            Talepleri gör ve teklif ver
          </ButtonLink>
        </section>
      )}
      <StatGrid stats={stats} />

      {showCredits && credits && (
        <section aria-labelledby="kredi-takibi" className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="kredi-takibi" className="text-lg font-semibold text-slate-900">
              Kredi takibi
            </h2>
            <p className="text-sm text-slate-600">
              Bakiye <span className="font-semibold tabular-nums text-slate-900">{formatCredits(credits.balance)}</span>
              {credits.balance < credits.lowBalanceThreshold && <span className="ml-2 text-amber-800">· düşük bakiye</span>}
            </p>
          </div>
          <div className="mt-3">
            <CreditTable items={recentCredits?.items ?? []} empty="Henüz kredi hareketi yok." />
          </div>
          <p className="mt-2 text-sm">
            <Link href="/firma-paneli/kredi" className="font-semibold text-brand-700 hover:underline">
              Tüm hareketler ve kredi yükleme
            </Link>
          </p>
        </section>
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 2xl:grid-cols-2">
        <section aria-labelledby="yeni-talepler" className="@container min-w-0">
          <TableHeading
            id="yeni-talepler"
            title="Teklif vermediğin talepler"
            href="/firma-paneli/talepler"
            linkLabel={`Tümü (${fresh.total})`}
          />
          <RequestCards
            label="Teklif vermediğin talepler"
            items={fresh.items}
            tableFrom={768}
            empty={
              <>
                Teklif bekleyen talep yok.{" "}
                <Link href={regionHref("/firma-paneli")} className="font-medium text-brand-700 hover:underline">
                  Hizmet illerini genişlet
                </Link>
              </>
            }
          />
          <div className={REQUEST_TABLE_CLASS[768]}>
          <DataTable label="Teklif vermediğin talepler, taşınma tarihi yakın olan önce" stackBelow={768}>
            <thead>
              <tr>
                <th scope="col" className={th}>Güzergâh</th>
                <th scope="col" className={th}>Taşınma</th>
                <th scope="col" className={th}>Teklif</th>
                <th scope="col" className={th}>Son gün</th>
                <th scope="col" className={th}><span className="sr-only">İşlem</span></th>
              </tr>
            </thead>
            <tbody>
              {fresh.items.length === 0 && (
                <EmptyRow colSpan={5}>
                  Teklif bekleyen talep yok.{" "}
                  <Link href={regionHref("/firma-paneli")} className="font-medium text-brand-700 hover:underline">
                    Hizmet illerini genişlet
                  </Link>
                </EmptyRow>
              )}
              {fresh.items.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className={td}>
                    <Link href={`/firma-paneli/talepler/${r.id}`} className="font-semibold text-slate-900 hover:text-brand-700 hover:underline">
                      {route(r)}
                    </Link>
                    <div className="text-xs text-slate-500">{homeTypeLabel(r.homeType)}</div>
                    <RequestFlags request={r} className="mt-1.5" />
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{formatDate(r.moveDate)}</td>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{quoteCountText(r)}</td>
                  <td className={`${td} whitespace-nowrap text-slate-600`}>{formatDate(r.expiresAt)}</td>
                  <td className={`${td} text-right`}>
                    {isQuoteClosed(r) ? (
                      <QuoteLimitBadge />
                    ) : (
                      <ButtonLink href={`/firma-paneli/talepler/${r.id}`} size="sm" variant="accent">
                        Teklif ver
                      </ButtonLink>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          </div>
        </section>

        <section aria-labelledby="yaklasan-isler" className="min-w-0">
          <TableHeading id="yaklasan-isler" title="Yaklaşan işler" href="/firma-paneli/isler?durum=planli" linkLabel={`Tümü (${upcoming.total})`} />
          <DataTable label="Yaklaşan işler, taşınma tarihi yakın olan önce" stackBelow={640}>
            <thead>
              <tr>
                <th scope="col" className={th}>Taşınma</th>
                <th scope="col" className={th}>Müşteri</th>
                <th scope="col" className={th}>Güzergâh</th>
                <th scope="col" className={th}>Tutar</th>
              </tr>
            </thead>
            <tbody>
              {upcoming.items.length === 0 && <EmptyRow colSpan={4}>Planlanmış iş yok.</EmptyRow>}
              {upcoming.items.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50">
                  <td className={`${td} whitespace-nowrap`}>
                    <Link href={`/firma-paneli/isler/${b.id}`} className="font-semibold text-slate-900 hover:text-brand-700 hover:underline">
                      {formatDate(b.scheduledAt)}
                    </Link>
                  </td>
                  <td className={td}>
                    {b.customer.fullName}
                    <div className="text-xs text-slate-500">{formatPhone(b.customer.phone)}</div>
                  </td>
                  <td className={td}>
                    {place(b.request.from.cityName, b.request.from.districtName)} → {place(b.request.to.cityName, b.request.to.districtName)}
                  </td>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{formatMoney(b.priceTry)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </section>

        <AppDownloadCard
          app="firma"
          title="Firma uygulamasını indir"
          text="Bölgendeki yeni talepleri telefonunda anında gör, teklifini oradan ver, işlerini ve mesajlarını takip et. Aynı telefon numarası ve şifreyle giriş yaparsın."
        />
      </div>
    </>
  );
}
