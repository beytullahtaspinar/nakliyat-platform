import type { Metadata } from "next";
import Link from "next/link";
import { PanelShell } from "@/components/panel/panel-shell";
import { ExternalIcon } from "@/components/ui/icons";
import { apiFetch, type CompanyOverview, type CompanySetup, type UnreadMessages } from "@/lib/api";
import { cityOptions, getCompanyContext } from "@/lib/company";
import type { CompanyCreditSummary } from "@/lib/credits";
import { itunesMeta } from "@/lib/mobile-apps";
import { companyPath } from "@/lib/reviews";
import { isImpersonating } from "@/lib/session";
import { AppPrompt } from "@/components/pwa/app-prompt";
import { VerifyNotice } from "@/components/verify-notice";
import { ImpersonationBanner } from "./impersonation-banner";
import { PanelNav } from "./panel-nav";
import { NameStepForm } from "./kayit/step-forms";
import { WizardFrame } from "./kayit/wizard-frame";
import { ServiceAreaNotice } from "./service-area-notice";
import { SetupStrip } from "./setup-strip";

export const metadata: Metadata = {
  title: { default: "Firma paneli", template: "%s | Firma paneli" },
  robots: { index: false, follow: false },
  itunes: itunesMeta("firma"),
};

/**
 * Firma paneli: yönetim paneliyle aynı CRM kabuğu (sol menü, tam genişlik içerik, ince altbilgi).
 * Uyarılar (doğrulama, yönetici görünümü, uygulama hatırlatması) her sayfanın üstünde.
 */
export default async function CompanyPanelLayout({ children }: LayoutProps<"/firma-paneli">) {
  const { user, token, profile } = await getCompanyContext();
  const impersonating = await isImpersonating();
  const banner = impersonating && (
    <ImpersonationBanner companyId={profile?.id} companyName={profile?.displayName ?? user.fullName} />
  );

  if (!profile) {
    // Firma adı bile girilmemiş: panel yerine doğrudan kayıt sihirbazının 1. adımı
    const setup = await apiFetch<CompanySetup>("/company/setup", { token }).catch(() => EMPTY_SETUP);
    return (
      <PanelShell home="/firma-paneli" title="Firma paneli" subtitle={user.fullName} footer>
        {banner}
        <WizardFrame
          setup={setup}
          step="firma"
          description={
            <>
              Hoş geldin {user.fullName.split(" ")[0]}. Firmanı {setup.total} kısa adımda kaydet, onaydan sonra taleplere
              teklif ver. Kaldığın yerden istediğin zaman devam edebilirsin.
            </>
          }
        >
          <NameStepForm cities={cityOptions} />
        </WizardFrame>
      </PanelShell>
    );
  }

  // Sayaçlar yüklenemezse panel yine açılsın
  const [unread, overview, credits, setup] = await Promise.all([
    apiFetch<UnreadMessages>("/messages/unread", { token }).catch(() => null),
    apiFetch<CompanyOverview>("/company/overview", { token }).catch(() => null),
    apiFetch<CompanyCreditSummary>("/company/credits", { token }).catch(() => null),
    apiFetch<CompanySetup>("/company/setup", { token }).catch(() => null),
  ]);
  const verified = profile.verificationStatus === "VERIFIED";
  // Hizmet illerini seçmemiş firma: sihirbaz şeridi zaten "Sıradaki adım: Hizmet bölgen" diyorsa ikinci uyarı yok
  const stripAsksRegion = !!setup && (setup.status === "INCOMPLETE" || setup.status === "READY") && setup.current === "bolge";
  const askRegion = !profile.serviceAreaSetAt && !stripAsksRegion;

  return (
    <PanelShell
      home="/firma-paneli"
      title={profile.displayName}
      subtitle="Firma paneli"
      nav={
        <PanelNav
          newRequests={overview?.requests.notQuoted}
          unreadMessages={unread?.total}
          credits={!!credits && (credits.enabled || credits.balance > 0)}
        />
      }
      account={
        <>
          <p className="truncate text-sm font-medium text-slate-900">{user.fullName}</p>
          <p className="text-xs text-slate-500">Firma yetkilisi</p>
          <ul className="mt-3 space-y-1 text-sm">
            {verified && (
              <li>
                <Link href={companyPath(profile)} className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
                  Herkese açık sayfan
                  <ExternalIcon className="h-4 w-4" />
                </Link>
              </li>
            )}
            <li>
              <Link href="/" className="font-medium text-slate-600 hover:text-slate-900 hover:underline">
                Siteye git
              </Link>
            </li>
          </ul>
        </>
      }
      footer
    >
      {banner}
      {/* Uyarıların kendi üst boşluğu ilkinde sıfırlanır; hiçbiri yoksa kap yer kaplamaz */}
      <div className="mb-6 empty:hidden [&>*:first-child]:mt-0">
        <VerifyNotice user={user} returnTo="/firma-paneli" />
        {setup && <SetupStrip setup={setup} />}
        {askRegion && <ServiceAreaNotice cityName={profile.cityName} verified={verified} />}
        {verified && <VehicleReminder vehicles={overview?.vehicles} />}
        {!impersonating && <AppPrompt settingsPath="/firma-paneli/bildirimler" />}
      </div>
      {children}
    </PanelShell>
  );
}

/** Araç şartından (PR #91) önce onaylanmış firmalar onaylı kalır; onaylı aracı yoksa eklemesi hatırlatılır */
function VehicleReminder({ vehicles }: { vehicles?: CompanyOverview["vehicles"] }) {
  if (!vehicles || vehicles.verified > 0) return null;
  return (
    <div role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <strong>{vehicles.pending > 0 ? "Aracın inceleniyor." : "Aracını ekle."}</strong>{" "}
      {vehicles.pending > 0
        ? "Ruhsat ve fotoğrafları kontrol edildikten sonra bu uyarı kalkar."
        : "Firmaların yetki belgesine kayıtlı en az bir aracı olmalı. Ruhsatı ve plakası görünen önden, yandan, arkadan fotoğraflarını "}
      {vehicles.pending === 0 && (
        <>
          <Link href="/firma-paneli/araclar" className="font-semibold underline">
            Araçlar
          </Link>{" "}
          sayfasından yükle.
        </>
      )}
    </div>
  );
}

/** API'ye ulaşılamazsa ilk adım yine gösterilsin */
const EMPTY_SETUP: CompanySetup = {
  status: "NO_PROFILE",
  steps: (["firma", "bolge", "tanitim", "belgeler", "arac", "onay"] as const).map((key) => ({ key, done: false, optional: key === "tanitim" })),
  doneCount: 0,
  total: 6,
  current: "firma",
  canSubmit: false,
  missingDocuments: [],
  missingForApproval: [],
  verificationNote: null,
  reviewRequestedAt: null,
};
