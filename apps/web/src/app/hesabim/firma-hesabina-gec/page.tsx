import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader, PanelSection } from "@/components/panel/panel-bits";
import { apiFetch, type RoleChangeCheck } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { COMPANY } from "@/lib/legal";
import { getAccessToken, getCurrentUser, homeFor, isImpersonating } from "@/lib/session";
import { ConvertForm } from "./convert-form";

export const metadata: Metadata = { title: "Firma hesabına geç" };

/**
 * Yanlışlıkla "Taşınacağım" seçip kaydolan nakliyat firması, aynı telefon ve e-postayla açtığı hesabı
 * firma hesabına çevirir. Hesap zaten oturumla kanıtlı; müşteri verisi varsa API izin vermez ve nedenini söyler.
 */
export default async function ConvertToCompanyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/giris?next=/hesabim/firma-hesabina-gec");
  if (user.role !== "CUSTOMER") redirect(homeFor(user.role));
  const impersonating = await isImpersonating();
  const check = await apiFetch<RoleChangeCheck>("/auth/me/company-conversion", { token: (await getAccessToken())! });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nakliyat firmasıyım"
        description="Yanlışlıkla taşınma (müşteri) hesabı açtıysan yeni hesap açmana gerek yok, bu hesabı firma hesabına çevirebilirsin."
      />

      <PanelSection id="ne-olur" title="Çevirince ne olur?">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          <li>
            Telefon numaran ({formatPhone(user.phone)}), e-postan ve şifren aynı kalır; aynı bilgilerle giriş yaparsın.
          </li>
          <li>Firma panelinde kayıt adımları açılır: firma adı, hizmet bölgen, belgeler ve araç.</li>
          <li>Onaydan sonra bölgendeki taşıma taleplerine teklif verebilirsin.</li>
          <li>Bu hesapla artık taşınma talebi açamazsın. Kendi taşınman için ayrı bir numarayla hesap açabilirsin.</li>
        </ul>
      </PanelSection>

      <PanelSection id="cevir" title="Hesabını çevir">
        {impersonating ? (
          <p className="text-sm text-slate-600">Yönetici görünümündeyken hesap türü değiştirilemez.</p>
        ) : check.allowed ? (
          <ConvertForm draftRequests={check.draftRequests} />
        ) : (
          <div className="space-y-3 text-sm">
            <p className="font-medium text-slate-900">Bu hesap şu an firma hesabına çevrilemiyor:</p>
            <ul className="list-disc space-y-1.5 pl-5 text-slate-700">
              {check.blockers.map((b) => (
                <li key={b.code}>{b.message}</li>
              ))}
            </ul>
            <p className="text-slate-600">
              {check.blockers.some((b) => b.code === "ACTIVE_REQUESTS") && (
                <>
                  <Link href="/hesabim" className="font-medium text-brand-700 underline">
                    Taleplerine git
                  </Link>
                  {" · "}
                </>
              )}
              Yardım için{" "}
              <a href={`mailto:${COMPANY.supportEmail}`} className="font-medium text-brand-700 underline">
                {COMPANY.supportEmail}
              </a>
            </p>
          </div>
        )}
      </PanelSection>
    </div>
  );
}
