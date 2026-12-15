import type { Metadata } from "next";
import { ContactSettings } from "@/components/contact-settings";
import { PageHeader, PanelSection } from "@/components/panel/panel-bits";
import { apiFetch, type ContactVerification } from "@/lib/api";
import { cityOptions, getCompanyContext } from "@/lib/company";
import { COMPANY } from "@/lib/legal";
import { isImpersonating, verificationPath } from "@/lib/session";
import { ProfileForm } from "../profile-form";

export const metadata: Metadata = { title: "Firma profili" };

const PATH = "/firma-paneli/profil";

export default async function CompanyProfilePage() {
  const { profile, token } = await getCompanyContext();
  if (!profile) return null;
  const [contact, impersonating] = await Promise.all([
    apiFetch<ContactVerification>("/auth/verification", { token }),
    isImpersonating(),
  ]);
  return (
    <>
      <PageHeader
        title="Firma profili"
        description="Görünen ad, vergi numarası, K3/L1 belge numarası, hizmet illerin ve iletişim bilgilerin. Vergi ya da K3/L1 numarası değişirse firman yeniden incelenir; ad değişikliği yönetim onayından sonra yayına girer."
      />
      <PanelSection id="firma-bilgileri" title="Firma bilgileri">
        {/* Onay kararı ya da ad değişikliği sonrası form yeni değerlerle baştan kurulur */}
        <ProfileForm
          key={[profile.verificationStatus, profile.displayName, profile.nameChange?.pending?.newName].join("|")}
          cities={cityOptions}
          profile={profile}
        />
      </PanelSection>
      <PanelSection
        id="iletisim"
        title="İletişim bilgileri"
        className="mt-6"
        description="Girişte, bildirimlerde ve teklifin kabul edilince müşteriyle iletişimde kullanılır; herkese açık sayfanda görünmez. Değiştirirsen yeni bilgiyi kodla doğrularsın, o zamana kadar eskisi geçerli kalır."
      >
        <ContactSettings
          status={contact}
          path={PATH}
          impersonating={impersonating}
          supportEmail={COMPANY.supportEmail}
          verifyHref={verificationPath(PATH)}
        />
      </PanelSection>
    </>
  );
}
