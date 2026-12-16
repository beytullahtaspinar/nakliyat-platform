import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { PencilIcon } from "@/components/ui/icons";
import { getAdminContext } from "@/lib/admin";
import { ApiError, apiFetch, type AdminCompanyDetail } from "@/lib/api";
import { CREDIT_TYPE_LABELS, formatCredits, signedCredits, type AdminCompanyCredits } from "@/lib/credits";
import {
  DOCUMENT_LABELS,
  DOCUMENT_TYPES,
  REQUIREMENT_STATES,
  documentState,
  formatBytes,
  formatDay,
} from "@/lib/company-documents";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import { LastSeen, PageHeader, VERIFICATION, VerificationBadge } from "../../admin-bits";
import { NameChangeReview } from "../../name-change-review";
import { CompanyDecision } from "./company-decision";
import { CreditAdjust } from "./credit-adjust";
import { DocumentReview } from "./document-review";
import { ImpersonateButton } from "./impersonate-button";
import { MediaModeration } from "./media-moderation";
import { companyPath } from "@/lib/reviews";
import { VEHICLE_STATES, formatPlate } from "@/lib/vehicles";
import { VehicleInspection } from "../../vehicle-inspection";

export const metadata: Metadata = { title: "Firma inceleme" };

const HISTORY_LABELS: Record<string, string> = {
  "company.create": "Firma yönetimden açıldı",
  "company.update": "Bilgiler yönetimden düzenlendi",
  "company.document.upload": "Firma belge yükledi",
  "company.document.approve": "Belge onaylandı",
  "company.document.reject": "Belge reddedildi",
  "company.vehicle.upload": "Firma araç ekledi",
  "company.vehicle.update": "Firma aracını düzeltti",
  "company.vehicle.delete": "Firma aracını sildi",
  "company.vehicle.approve": "Araç onaylandı",
  "company.vehicle.reject": "Araç reddedildi",
  "company.impersonate": "Firma paneline geçildi",
  "company.impersonate.action": "Firma panelinde değişiklik",
  "company.media.hide": "Tanıtım görseli gizlendi",
  "company.media.unhide": "Tanıtım görseli yeniden yayınlandı",
  "company.name_change.request": "Firma yeni ad istedi",
  "company.name_change.approve": "Ad değişikliği onaylandı",
  "company.name_change.reject": "Ad değişikliği reddedildi",
  "credit.adjust": "Kredi elle işlendi",
  "transfer.approve": "Havale onaylandı, kredi yüklendi",
  "transfer.reject": "Havale bildirimi reddedildi",
};

/** Firma panelinde yapılan değişikliğin hangi bölüme ait olduğu (API yolundan) */
function panelArea(path?: string): string | undefined {
  if (!path) return undefined;
  if (path.includes("/company/profile")) return "firma bilgileri";
  if (path.includes("/company/documents")) return "belgeler";
  if (path.includes("/company/vehicles")) return "araçlar";
  if (path.includes("/company/showcase")) return "tanıtım sayfası";
  if (path.includes("/quotes")) return "teklifler";
  if (path.includes("/bookings")) return "işler";
  if (path.includes("/notifications")) return "bildirimler";
  if (path.includes("/media")) return "dosyalar";
  return undefined;
}

async function load(token: string, id: string) {
  try {
    return await apiFetch<AdminCompanyDetail>(`/admin/companies/${encodeURIComponent(id)}`, { token });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
}

export default async function AdminCompanyPage({ params, searchParams }: PageProps<"/yonetim/firmalar/[id]">) {
  const { token } = await getAdminContext();
  const { id } = await params;
  const created = Boolean((await searchParams).yeni);
  const [c, credits] = await Promise.all([
    load(token, id),
    apiFetch<AdminCompanyCredits>(`/admin/companies/${encodeURIComponent(id)}/credits`, { token }),
  ]);
  const missing = c.requirements.filter((r) => r.state !== "VERIFIED").map((r) => DOCUMENT_LABELS[r.type]);
  const pendingName = c.nameChanges.find((n) => n.status === "PENDING");
  const editHref = `/yonetim/firmalar/${c.id}/duzenle`;

  return (
    <>
      <PageHeader
        back={{ href: "/yonetim/firmalar", label: "Firmalar" }}
        title={c.displayName}
        description={c.legalName}
        actions={
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <VerificationBadge status={c.verificationStatus} />
            {/* Unvan, vergi no, K3 vb. buradan düzenlenir; sayfanın en görünür eylemi */}
            <ButtonLink href={editHref} size="sm">
              <PencilIcon className="h-4 w-4" />
              Firma bilgilerini düzenle
            </ButtonLink>
            <ImpersonateButton companyId={c.id} variant="secondary" />
          </div>
        }
      />
      {created && (
        <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
          Firma açıldı ve onay bekliyor. Onaylamak için zorunlu belgeleri ve bir aracı yükle: firma paneline geçip Belgeler ve
          Araçlar sayfalarından yükleyebilirsin.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {c.verificationStatus !== "VERIFIED" && <ApprovalChecklist c={c} />}
          {pendingName && (
            <Card className="p-5 ring-2 ring-accent-300">
              <h2 className="font-semibold">Ad değişikliği onay bekliyor</h2>
              <p className="mt-1 text-sm text-zinc-700">
                “{pendingName.oldName}” yerine “<strong>{pendingName.newName}</strong>” · {formatDate(pendingName.createdAt)}.
                Onaylanana kadar eski ad yayında.
              </p>
              <div className="mt-3">
                <NameChangeReview changeId={pendingName.id} oldName={pendingName.oldName} newName={pendingName.newName} />
              </div>
            </Card>
          )}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Kimlik ve belge bilgileri</h2>
              <ButtonLink href={editHref} variant="secondary" size="sm">
                <PencilIcon className="h-4 w-4" />
                Bilgileri düzenle
              </ButtonLink>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <Row label="Ticari unvan" value={c.legalName} />
              <Row label="Vergi / TC kimlik no" value={c.taxNumber} mono />
              <Row label="K3/L1 yetki belgesi no" value={c.k3LicenseNumber ?? "Girilmemiş"} mono={!!c.k3LicenseNumber} />
              <Row label="Merkez il" value={c.cityName ?? c.cityCode} />
              <Row label="Hizmet illeri" value={c.serviceCities.map((city) => city.name ?? city.code).join(", ")} />
              <Row label="Başvuru" value={formatDate(c.createdAt)} />
              {c.verifiedAt && <Row label="Onay tarihi" value={formatDate(c.verifiedAt)} />}
            </dl>
            {c.description && <p className="mt-4 whitespace-pre-line text-sm text-zinc-700">{c.description}</p>}
            <p className="mt-4 text-sm text-zinc-600">
              K3/L1 belgesini e-Devlet&apos;teki Ulaştırma ve Altyapı Bakanlığı yetki belgesi sorgulamasından, vergi numarasını GİB kayıtlarından
              kontrol edip ticari unvanla karşılaştırın.
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold">Belgeler</h2>
            <p className="mt-1 text-sm text-zinc-600">
              Her belgeyi açıp resmî kayıtla karşılaştırın. Zorunlu belgeler (K3 veya L1 yetki belgesi, vergi levhası) onaylanmadan firma onaylanamaz.
            </p>
            <ul className="mt-3 space-y-3">
              {DOCUMENT_TYPES.map((spec) => {
                const docs = c.documents.filter((d) => d.type === spec.type);
                const requirement = c.requirements.find((r) => r.type === spec.type);
                if (!requirement && docs.length === 0) return null;
                return (
                  <li key={spec.type} className="rounded-lg border border-zinc-200 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold">{spec.label}</h3>
                      {requirement && (
                        <Badge tone={REQUIREMENT_STATES[requirement.state].tone} className="ml-auto">
                          {REQUIREMENT_STATES[requirement.state].label}
                        </Badge>
                      )}
                    </div>
                    {docs.length === 0 ? (
                      <p className="mt-1 text-sm text-zinc-500">Yüklenmedi.</p>
                    ) : (
                      <ul className="mt-2 space-y-3">
                        {docs.map((d) => {
                          const state = REQUIREMENT_STATES[documentState(d)];
                          return (
                            <li key={d.id} className="space-y-2 border-t border-zinc-100 pt-2 text-sm first:border-0 first:pt-0">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <a
                                    href={d.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="break-all font-medium text-brand-700 hover:underline"
                                  >
                                    {d.fileName}
                                  </a>
                                  <p className="text-zinc-500">
                                    {formatDate(d.createdAt)} · {formatBytes(d.sizeBytes)}
                                    {d.validUntil && ` · Geçerlilik: ${formatDay(d.validUntil)}`}
                                  </p>
                                  {d.reviewNote && <p className="text-zinc-700">Ret gerekçesi: {d.reviewNote}</p>}
                                </div>
                                {(docs.length > 1 || !requirement) && <Badge tone={state.tone}>{state.label}</Badge>}
                              </div>
                              <DocumentReview companyId={c.id} documentId={d.id} status={d.status} />
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card className="p-5" role="region" aria-labelledby="araclar-baslik">
            <h2 id="araclar-baslik" className="font-semibold">Araçlar</h2>
            <p className="mt-1 text-sm text-zinc-600">
              Ruhsattaki plakayı önden, yandan ve arkadan fotoğraflardaki plakayla karşılaştırın. Araç isteğe bağlı; firma
              araçsız da onaylanabilir, onaylı araç sayısı müşteriye teklifte gösterilir.
            </p>
            {c.vehicles.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">
                Araç eklenmedi.
              </p>
            ) : (
              <ul className="mt-3 space-y-5">
                {c.vehicles.map((v) => (
                  <li key={v.id} className="border-t border-zinc-100 pt-4 first:border-0 first:pt-0">
                    <VehicleInspection companyId={c.id} vehicle={v} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {c.media.length > 0 && (
            <Card className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">Tanıtım görselleri</h2>
                {c.verificationStatus === "VERIFIED" && (
                  <Link href={companyPath(c)} className="text-sm font-semibold text-brand-700 hover:underline">
                    Firma sayfası
                  </Link>
                )}
              </div>
              <p className="mt-1 text-sm text-zinc-600">
                Onaysız yayınlanır. Başka firmaya ait, iletişim bilgisi içeren ya da uygunsuz görseli gerekçeyle kaldırın.
              </p>
              <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {c.media.map((m) => (
                  <li key={m.id} className="space-y-2 text-sm">
                    <a href={m.fullUrl} target="_blank" rel="noopener noreferrer" className="block">
                      {/* eslint-disable-next-line @next/next/no-img-element -- imzalı, süreli depo adresi */}
                      <img
                        src={m.previewUrl}
                        alt={m.caption ?? (m.kind === "LOGO" ? "Logo" : "Fotoğraf")}
                        loading="lazy"
                        className={`aspect-[4/3] w-full rounded-lg bg-zinc-100 ${m.kind === "LOGO" ? "object-contain p-4" : "object-cover"} ${m.hidden ? "opacity-50" : ""}`}
                      />
                    </a>
                    <p className="text-zinc-700">
                      {m.kind === "LOGO" ? "Logo" : "Fotoğraf"}
                      {m.caption && ` · ${m.caption}`} · {formatDate(m.createdAt)}
                    </p>
                    {m.hidden && <p className="text-red-800">Gizli: {m.hiddenReason}</p>}
                    <MediaModeration companyId={c.id} mediaId={m.id} hidden={m.hidden} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {c.history.length > 0 && (
            <Card className="p-5">
              <h2 className="font-semibold">Karar geçmişi</h2>
              <ol className="mt-2 space-y-2 text-sm">
                {c.history.map((h, i) => (
                  <li key={i}>
                    <span className="font-medium">
                      {h.details?.to
                        ? VERIFICATION[h.details.to].label
                        : (HISTORY_LABELS[h.action] ?? h.action)}
                      {h.details?.type && `: ${DOCUMENT_LABELS[h.details.type]}`}
                      {h.details?.plate && `: ${formatPlate(h.details.plate)}`}
                      {h.details?.newName && `: “${h.details.oldName}” → “${h.details.newName}”`}
                      {panelArea(h.details?.path) && ` (${panelArea(h.details?.path)})`}
                      {h.details?.override && " (eksiklere rağmen)"}
                    </span>{" "}
                    <span className="text-zinc-500">
                      · {h.actor.fullName} ·{" "}
                      {h.action.startsWith("company.impersonate") ? formatDateTime(h.createdAt) : formatDate(h.createdAt)}
                    </span>
                    {h.details?.override && h.details.missing && (
                      <p className="text-amber-800">Eksikler: {h.details.missing.join(", ")}</p>
                    )}
                    {h.details?.note && <p className="text-zinc-700">Gerekçe: {h.details.note}</p>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">Yetkili kişi</h2>
              <Link href={`/yonetim/kullanicilar/${c.owner.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                Hesabı yönet
              </Link>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <Row label="Ad soyad" value={c.owner.fullName} />
              <div>
                <dt className="text-zinc-500">Telefon</dt>
                <dd>
                  <a href={`tel:${c.owner.phone}`} className="font-medium text-brand-700 hover:underline">
                    {formatPhone(c.owner.phone)}
                  </a>
                </dd>
              </div>
              {c.owner.email && <Row label="E-posta" value={c.owner.email} />}
              <Row label="Hesap açılışı" value={formatDate(c.owner.createdAt)} />
              <div>
                <dt className="text-zinc-500">Son görülme</dt>
                <dd className="mt-0.5">
                  <LastSeen at={c.owner.lastSeenAt} />
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-zinc-600">
              {c.quoteCount} teklif · {c.bookingCount} iş
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">Kredi</h2>
              <Link href={`/yonetim/krediler?firma=${c.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                Tüm hareketler
              </Link>
            </div>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{formatCredits(credits.balance)}</p>
            {credits.recent.items.length > 0 ? (
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {credits.recent.items.slice(0, 5).map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block font-medium text-slate-900">{CREDIT_TYPE_LABELS[t.type]}</span>
                      <span className="block text-xs text-slate-500">
                        {formatDate(t.createdAt)}
                        {t.note && ` · ${t.note}`}
                      </span>
                    </span>
                    <span className={`shrink-0 font-semibold tabular-nums ${t.amount > 0 ? "text-green-700" : "text-slate-900"}`}>
                      {signedCredits(t.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-600">Henüz hareket yok.</p>
            )}
            <div className="mt-4 border-t border-slate-200 pt-4">
              <CreditAdjust companyId={c.id} />
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="font-semibold">Karar</h2>
            {c.verificationStatus === "REJECTED" && c.verificationNote && (
              <p className="mt-2 text-sm text-zinc-700">Son ret gerekçesi: {c.verificationNote}</p>
            )}
            <div className="mt-3">
              <CompanyDecision companyId={c.id} status={c.verificationStatus} missing={missing} />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

/**
 * Onay için gerekenlerin tek bakışta özeti (araç bilgi için, zorunlu değil). Firma belge eksikken de onaya gönderebildiği için
 * (2026-12-07) yönetici hangisinin hiç yüklenmediğini, hangisinin kendi onayını beklediğini burada görür.
 */
function ApprovalChecklist({ c }: { c: AdminCompanyDetail }) {
  const docs = c.requirements.map((r) => ({
    key: r.type,
    label: DOCUMENT_LABELS[r.type],
    state: REQUIREMENT_STATES[r.state],
    missing: r.state === "MISSING" || r.state === "REJECTED" || r.state === "EXPIRED",
  }));
  const vehicleState = c.verifiedCount > 0 ? "VERIFIED" : c.vehicles.some((v) => v.status === "PENDING") ? "PENDING" : c.vehicles.length ? "REJECTED" : null;
  const rows = [
    ...docs,
    {
      key: "vehicle",
      label: "Araç (isteğe bağlı)",
      state: vehicleState ? VEHICLE_STATES[vehicleState] : REQUIREMENT_STATES.MISSING,
      // Araç 2026-12-15'ten beri onay için gerekmez: eksik sayılmaz
      missing: false,
    },
  ];
  const missing = rows.filter((r) => r.missing);
  return (
    <Card className={`p-5 ${missing.length ? "ring-2 ring-amber-300" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Onay için gerekenler</h2>
        <span className="text-sm text-zinc-600">
          {c.reviewRequestedAt ? `Onaya gönderdi: ${formatDate(c.reviewRequestedAt)}` : "Henüz onaya göndermedi"}
        </span>
      </div>
      {missing.length > 0 && (
        <p role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Firmanın yüklemesi gereken {missing.length} eksik var:</strong> {missing.map((r) => r.label).join(", ")}.
          {c.reviewRequestedAt && " Firma eksikle onaya gönderdi; yükledikçe burada görünür."}
        </p>
      )}
      <ul className="mt-3 divide-y divide-zinc-100 text-sm">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-3 py-2">
            <span className={r.missing ? "font-medium text-zinc-900" : "text-zinc-700"}>{r.label}</span>
            <Badge tone={r.missing && r.state.tone === "neutral" ? "warning" : r.state.tone}>{r.state.label}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-zinc-500">{label}</dt>
      <dd className={`font-medium text-zinc-900 ${mono ? "font-mono tracking-wide" : ""}`}>{value}</dd>
    </div>
  );
}
