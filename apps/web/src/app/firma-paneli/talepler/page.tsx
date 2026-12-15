import type { Metadata } from "next";
import Link from "next/link";
import { DataTable, EmptyRow, PageHeader, Pager, query, td, th } from "@/components/panel/panel-bits";
import { ButtonLink } from "@/components/ui/button";
import { apiFetch, type CompanyRequest, type Paginated } from "@/lib/api";
import { cityOptions, getCompanyContext } from "@/lib/company";
import { regionHref } from "@/lib/company-setup";
import { formatDate } from "@/lib/format";
import { routeText } from "@/lib/geo";
import { oneParam, pageParam } from "@/lib/params";
import { homeTypeLabel } from "@/lib/request-options";
import { RequestFlags, RequestStateBadge, daysText, daysUntil, isQuoteClosed, quoteCountText, route } from "../request-bits";
import { REQUEST_TABLE_CLASS, RequestCards } from "../request-cards";

export const metadata: Metadata = { title: "Gelen talepler" };

/** İlk sekme varsayılan: firma sayfayı açınca teklif bekleyen talepleri görür */
const FILTERS = [
  { value: "yeni", label: "Teklif vermediklerim", quoted: "no" },
  { value: "teklif-verdiklerim", label: "Teklif verdiklerim", quoted: "yes" },
  { value: "tumu", label: "Tümü" },
] as const;
const DEFAULT_FILTER = FILTERS[0].value;
const LIMIT = 25;

/** Hizmet bölgendeki açık talepler: taşınma tarihi yakın olan önce */
export default async function IncomingRequestsPage({ searchParams }: PageProps<"/firma-paneli/talepler">) {
  const { token, profile } = await getCompanyContext();
  if (!profile) return null;
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.value === oneParam(params.durum)) ?? FILTERS[0];
  const area = new Set([profile.cityCode, ...profile.serviceCityCodes]);
  const cities = cityOptions.filter((c) => area.has(c.code));
  const city = cities.find((c) => c.code === oneParam(params.il))?.code;
  const page = pageParam(params.sayfa);
  const count = (quoted: "yes" | "no") =>
    apiFetch<Paginated<CompanyRequest>>(`/company/requests${query({ quoted, city, limit: 1 })}`, { token }).then((r) => r.total);
  const [{ items, total }, notQuoted, quoted] = await Promise.all([
    apiFetch<Paginated<CompanyRequest>>(
      `/company/requests${query({ quoted: "quoted" in filter ? filter.quoted : undefined, city, page, limit: LIMIT })}`,
      { token },
    ),
    count("no"),
    count("yes"),
  ]);
  const counts: Record<(typeof FILTERS)[number]["value"], number> = {
    yeni: notQuoted,
    "teklif-verdiklerim": quoted,
    tumu: notQuoted + quoted,
  };
  const href = (durum: string, sayfa = 1) =>
    `/firma-paneli/talepler${query({ durum: durum === DEFAULT_FILTER ? undefined : durum, il: city, sayfa })}`;
  const empty =
    filter.value === "yeni" && !city && quoted > 0 ? (
      <>
        Tüm taleplere teklif verdin.{" "}
        <Link href={href("teklif-verdiklerim")} className="font-medium text-brand-700 hover:underline">
          Tekliflerini gör
        </Link>
      </>
    ) : filter.value !== "teklif-verdiklerim" && !city ? (
      <>
        {cities.length > 1 ? "Hizmet verdiğin illerde" : `Şu an yalnızca ${profile.cityName ?? "merkez ilinin"} taleplerini görüyorsun ve`}{" "}
        teklif bekleyen talep yok. Daha fazla talep görmek ve teklif vermek için{" "}
        <Link href={regionHref("/firma-paneli/talepler")} className="font-medium text-brand-700 hover:underline">
          hizmet verdiğin illeri seç
        </Link>
        .
      </>
    ) : (
      "Bu süzgece uyan talep yok."
    );

  return (
    <>
      <PageHeader
        title="Gelen talepler"
        description="Hizmet verdiğin illerden çıkan ve bu illere giden açık talepler, taşınma tarihi yakın olan önce. Müşterinin adı ve açık adresi teklifin kabul edilince açılır."
        actions={
          <Link
            href={regionHref("/firma-paneli/talepler")}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-brand-700 hover:bg-slate-50"
          >
            Hizmet illerin ({cities.length})
          </Link>
        }
      />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <nav aria-label="Teklif durumu" className="w-full lg:w-auto">
          <ul className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm lg:inline-grid lg:grid-cols-none lg:auto-cols-max lg:grid-flow-col">
            {FILTERS.map((f) => {
              const active = f.value === filter.value;
              const highlight = f.value === "yeni" && counts.yeni > 0;
              return (
                <li key={f.value}>
                  <Link
                    href={href(f.value)}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-full min-h-11 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-center text-[13px] leading-tight font-semibold sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ${
                      active ? "bg-brand-700 text-white" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`min-w-6 rounded-full px-1.5 text-xs leading-5 tabular-nums ${
                        highlight ? "bg-accent-500 text-brand-950" : active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {counts[f.value]}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        {cities.length > 1 && (
          <form action="/firma-paneli/talepler" className="flex w-full items-center gap-2 text-sm lg:w-auto">
            {filter.value !== DEFAULT_FILTER && <input type="hidden" name="durum" value={filter.value} />}
            <label htmlFor="il" className="shrink-0 font-medium text-slate-700">
              İl
            </label>
            <select
              id="il"
              name="il"
              defaultValue={city ?? ""}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:ring-2 focus:ring-brand-700/20 focus:outline-none lg:flex-none"
            >
              <option value="">Tüm hizmet illerim</option>
              {cities.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="min-h-11 shrink-0 rounded-lg bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-800"
            >
              Süz
            </button>
          </form>
        )}
      </div>

      <div className="@container">
      <RequestCards label="Gelen talepler" items={items} empty={empty} tableFrom={896} />
      <div className={REQUEST_TABLE_CLASS[896]}>
        <DataTable label="Gelen talepler" stackBelow={896}>
          <thead>
            <tr>
              <th scope="col" className={th}>
                Güzergâh
              </th>
              <th scope="col" className={th}>
                Taşınma
              </th>
              <th scope="col" className={th}>
                Ev ve yol
              </th>
              <th scope="col" className={th}>
                Teklif
              </th>
              <th scope="col" className={th}>
                Durum
              </th>
              <th scope="col" className={th}>
                <span className="sr-only">İşlem</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && <EmptyRow colSpan={6}>{empty}</EmptyRow>}
            {items.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className={`${td} min-w-56`}>
                  <Link
                    href={`/firma-paneli/talepler/${r.id}`}
                    className="font-semibold text-slate-900 hover:text-brand-700 hover:underline"
                  >
                    {route(r)}
                  </Link>
                  <RequestFlags request={r} className="mt-1.5" />
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  {formatDate(r.moveDate)}
                  <div className="text-xs text-slate-600">
                    {[daysText(daysUntil(r.moveDate)), r.isDateFlexible && "esnek"].filter(Boolean).join(" · ")}
                  </div>
                </td>
                <td className={td}>
                  {homeTypeLabel(r.homeType)}
                  <div className="text-xs text-slate-500">
                    {[
                      routeText(r) ?? (r.distanceKm ? `${r.distanceKm} km` : "Şehir içi"),
                      r.estimatedVolumeM3 && `~${r.estimatedVolumeM3} m³`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  <span className="tabular-nums">{quoteCountText(r)}</span>
                  {/* Son gün ayrı sütun değil: tablo dizüstü genişliğine sığsın */}
                  <div className="text-xs text-slate-600">Son gün {formatDate(r.expiresAt)}</div>
                </td>
                <td className={td}>
                  <RequestStateBadge request={r} />
                </td>
                <td className={`${td} text-right whitespace-nowrap`}>
                  {r.myQuote || isQuoteClosed(r) ? (
                    <Link href={`/firma-paneli/talepler/${r.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                      {r.myQuote ? "Teklifini gör" : "Talebi gör"}
                    </Link>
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
      </div>
      <Pager page={page} limit={LIMIT} total={total} href={(p) => href(filter.value, p)} />
    </>
  );
}
