import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader, PanelSection } from "@/components/panel/panel-bits";
import { ContactSettings } from "@/components/contact-settings";
import { apiFetch, type ContactVerification } from "@/lib/api";
import { COMPANY } from "@/lib/legal";
import { getAccessToken, getCurrentUser, homeFor, isImpersonating, verificationPath } from "@/lib/session";
import { NameForm, PasswordForm } from "./account-forms";

export const metadata: Metadata = { title: "Hesap bilgileri" };

export default async function AccountDetailsPage({ searchParams }: PageProps<"/hesabim/hesap">) {
  const user = await getCurrentUser();
  if (!user) redirect("/giris?next=/hesabim/hesap");
  if (user.role !== "CUSTOMER") redirect(homeFor(user.role));
  // Yönetici görünümünde ad ve şifre değiştirilemez (API de reddeder)
  const impersonating = await isImpersonating();
  const { sifre } = await searchParams;
  const contact = await apiFetch<ContactVerification>("/auth/verification", { token: (await getAccessToken())! });

  return (
    <div className="space-y-6">
      <PageHeader title="Hesap bilgileri" description="Adın, iletişim bilgilerin ve giriş şifren" />

      <PanelSection id="kisisel" title="Kişisel bilgiler">
        {impersonating ? (
          <p className="text-sm text-slate-700">
            <span className="font-medium text-slate-900">Ad soyad:</span> {user.fullName}
          </p>
        ) : (
          <NameForm fullName={user.fullName} />
        )}
      </PanelSection>

      <PanelSection
        id="iletisim"
        title="İletişim bilgileri"
        description="Girişte ve bildirimlerde kullanılır. Değiştirirsen yeni bilgiyi kodla doğrularsın, o zamana kadar eskisi geçerli kalır."
      >
        <ContactSettings
          status={contact}
          path="/hesabim/hesap"
          impersonating={impersonating}
          supportEmail={COMPANY.supportEmail}
          verifyHref={verificationPath("/hesabim/hesap")}
        />
      </PanelSection>

      <PanelSection
        id="sifre"
        title="Giriş şifresi"
        description={
          user.hasPassword
            ? "Şifreni değiştirdiğinde diğer cihazlardaki oturumların kapanır."
            : "Hesabını Google ya da Apple ile açtın; şifren yok."
        }
      >
        {impersonating ? (
          <p className="text-sm text-slate-600">Yönetici görünümündeyken şifre değiştirilemez.</p>
        ) : user.hasPassword ? (
          <PasswordForm changed={sifre === "degisti"} />
        ) : (
          <p className="text-sm text-slate-700">
            Telefon numaran ya da e-postanla da giriş yapmak istersen{" "}
            <Link href="/sifre-sifirla" className="font-medium text-brand-700 underline">
              e-postana kod gönderip şifre belirle
            </Link>
            .
          </p>
        )}
      </PanelSection>

      <PanelSection
        id="firma-hesabi"
        title="Nakliyat firmasıyım"
        description="Yanlışlıkla taşınma hesabı açtıysan bu hesabı firma hesabına çevirip firma kaydına devam edebilirsin."
        actions={
          <Link
            href="/hesabim/firma-hesabina-gec"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Firma hesabına çevir
          </Link>
        }
      />

      <PanelSection
        id="hesap-silme"
        title="Hesabı sil"
        description="Hesabın ve kişisel verilerin kalıcı olarak silinir. Planlanmış bir taşıman varsa iş bitince silebilirsin."
        actions={
          <Link
            href="/hesap-silme"
            className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50"
          >
            Hesabımı sil
          </Link>
        }
      />
    </div>
  );
}
