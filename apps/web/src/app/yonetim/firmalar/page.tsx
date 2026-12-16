import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { PencilIcon } from "@/components/ui/icons";
import { getAdminContext, oneParam, pageParam } from "@/lib/admin";
import { apiFetch, type AdminCompany, type Paginated, type VerificationStatus } from "@/lib/api";
import { formatDate, formatPhone } from "@/lib/format";
import { ACTIVITY_FILTERS, DataTable, EmptyRow, FilterTabs, LastSeen, PageHeader, Pager, SearchForm, VerificationBadge, query, td, th } from "../admin-bits";

export const metadata: Metadata = { title: "Firmalar" };

const FILTERS: { value: string; label: string; status?: VerificationStatus }[] = [
  { value: "tumu", label: "Tümü" },
  { value: "bekleyen", label: "Onay bekleyen", status: "PENDING" },
  { value: "onayli", label: "Onaylı", status: "VERIFIED" },
  { value: "reddedilen", label: "Reddedilen", status: "REJECTED" },
];
const LIMIT = 25;

export default async function AdminCompaniesPage({ searchParams }: PageProps<"/yonetim/firmalar">) {
  const { token } = await getAdminContext();
  const params = await searchParams;
  const q = oneParam(params.ara)?.trim().slice(0, 100) || undefined;
  const filter = FILTERS.find((f) => f.value === oneParam(params.durum)) ?? FILTERS[0];
  const activity = ACTIVITY_FILTERS.find((f) => f.value === oneParam(params.etkinlik)) ?? ACTIVITY_FILTERS[0];
  const page = pageParam(params.sayfa);
  const { items, total } = await apiFetch<Paginated<AdminCompany>>(
    `/admin/companies${query({ status: filter.status, activity: activity.activity, q, page, limit: LIMIT })}`,
    { token },
  );
  const href = (durum: string, sayfa = 1, etkinlik = activity.value) =>
    `/yonetim/firmalar${query({
      durum: durum === "tumu" ? undefined : durum,
      etkinlik: etkinlik === "tumu" ? undefined : etkinlik,
      ara: q,
      sayfa,
    })}`;

  return (
    <>
      <PageHeader
        title="Firmalar"
        description="Firma başvuruları, doğrulama durumu ve iletişim bilgileri."
        actions={
          <ButtonLink href="/yonetim/firmalar/yeni" size="sm">
            Firma ekle
          </ButtonLink>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          label="Firma durumu"
          current={filter.value}
          options={FILTERS.map((f) => ({ value: f.value, label: f.label, href: href(f.value) }))}
        />
        <SearchForm
          action="/yonetim/firmalar"
          q={q}
          placeholder="Firma adı, unvan, vergi no, K3 veya telefon"
          keep={{ durum: oneParam(params.durum), etkinlik: activity.activity && activity.value }}
        />
      </div>
      <div className="mb-4">
        <FilterTabs
          label="Yetkilinin son görülmesi"
          current={activity.value}
          options={ACTIVITY_FILTERS.map((f) => ({ value: f.value, label: f.label, href: href(filter.value, 1, f.value) }))}
        />
        <p className="mt-2 text-xs text-slate-600">
          Son görülme: firma yetkilisinin siteye ya da firma uygulamasına girişi veya açık oturumla kullanımı (saatte bir
          güncellenir). Yönetici görüntülemesi sayılmaz.
        </p>
      </div>

      <DataTable label="Firmalar">
        <thead>
          <tr>
            <th scope="col" className={th}>Firma</th>
            <th scope="col" className={th}>Vergi no</th>
            <th scope="col" className={th}>K3/L1 belge no</th>
            <th scope="col" className={th}>Merkez</th>
            <th scope="col" className={th}>Yetkili</th>
            <th scope="col" className={th}>Durum</th>
            <th scope="col" className={th}>Son görülme</th>
            <th scope="col" className={th}>Başvuru</th>
            <th scope="col" className={th}>
              <span className="sr-only">İşlem</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && <EmptyRow colSpan={9}>Bu süzgece uyan firma yok.</EmptyRow>}
          {items.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className={td}>
                <Link href={`/yonetim/firmalar/${c.id}`} className="font-semibold text-slate-900 hover:text-brand-700 hover:underline">
                  {c.displayName}
                </Link>
                <div className="text-xs text-slate-500">{c.legalName}</div>
              </td>
              <td className={`${td} font-mono text-xs`}>{c.taxNumber}</td>
              <td className={`${td} font-mono text-xs`}>{c.k3LicenseNumber ?? <span className="font-sans text-slate-500">Yok</span>}</td>
              <td className={td}>{c.cityName ?? c.cityCode}</td>
              <td className={td}>
                {c.owner.fullName}
                <div className="text-xs text-slate-500">{formatPhone(c.owner.phone)}</div>
              </td>
              <td className={td}>
                <VerificationBadge status={c.verificationStatus} />
                {c.verificationStatus === "PENDING" && c.reviewRequestedAt && (
                  <div className="mt-1 text-xs font-medium text-brand-800">Onaya gönderdi</div>
                )}
                {c.verificationStatus !== "VERIFIED" && !!c.missingDocuments?.length && (
                  <div className="mt-1 text-xs text-amber-800">Eksik belge: {c.missingDocuments.join(", ")}</div>
                )}
                {c.verifiedVehicles === 0 && <div className="mt-1 text-xs text-zinc-500">Onaylı araç yok</div>}
              </td>
              <td className={td}>
                <LastSeen at={c.owner.lastSeenAt} />
              </td>
              <td className={`${td} whitespace-nowrap text-slate-600`}>{formatDate(c.createdAt)}</td>
              <td className={`${td} text-right`}>
                <ButtonLink
                  href={`/yonetim/firmalar/${c.id}/duzenle`}
                  variant="secondary"
                  size="sm"
                  aria-label={`${c.displayName} bilgilerini düzenle`}
                >
                  <PencilIcon className="h-4 w-4" />
                  Düzenle
                </ButtonLink>
              </td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      <Pager page={page} limit={LIMIT} total={total} href={(p) => href(filter.value, p)} />
    </>
  );
}
