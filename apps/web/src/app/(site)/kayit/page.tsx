import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser, safeNext } from "@/lib/session";
import { SignedInNotice } from "@/components/signed-in-notice";
import { RegisterForm } from "./register-form";
import { SocialLogin } from "@/components/social-login";
import { getOAuthProviders } from "@/lib/oauth";
import { StoreBadges } from "@/components/store-badges";
import { itunesMeta } from "@/lib/mobile-apps";
import { ROLE_COPY, RoleBanner, RoleChoice, RolePicker, roleFromParams, roleHref } from "@/components/auth/role-picker";

export async function generateMetadata({ searchParams }: PageProps<"/kayit">): Promise<Metadata> {
  const { rol } = await searchParams;
  return {
    title: "Kayıt ol",
    robots: { index: false, follow: false },
    itunes: itunesMeta(rol === "firma" ? "firma" : "musteri"),
  };
}

export default async function RegisterPage({ searchParams }: PageProps<"/kayit">) {
  const params = await searchParams;
  const next = safeNext(params.next as string | undefined);
  // Hesap türü seçilmeden form gösterilmez: firmaların müşteri, müşterilerin firma olarak kaydolması önlenir
  // Talep oluştururken gelen kişi (next başka bir sayfa) taşınacaktır
  const role = roleFromParams(params.rol, next) ?? (next ? "CUSTOMER" : null);
  const user = await getCurrentUser();
  if (user) return <SignedInNotice user={user} returnTo={role === "COMPANY" ? "/kayit?rol=firma" : "/kayit"} />;

  const hrefs = {
    CUSTOMER: roleHref("/kayit", "CUSTOMER", next),
    COMPANY: roleHref("/kayit", "COMPANY", next),
  };
  const loginHref = `/giris${role ? `?${new URLSearchParams({ rol: role === "COMPANY" ? "firma" : "musteri", ...(next && { next }) })}` : ""}`;

  if (!role) {
    return (
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:py-12">
        <h1 className="text-2xl font-semibold tracking-tight">Kayıt ol</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Önce hesap türünü seç. Taşınacaklar ve nakliyat firmaları ayrı hesap kullanır.
        </p>
        <div className="mt-6">
          <RoleChoice hrefs={hrefs} />
        </div>
        <p className="mt-8 text-center text-sm text-zinc-600">
          Zaten hesabın var mı?{" "}
          <Link href="/giris" className="font-medium text-blue-700 hover:underline">
            Giriş yap
          </Link>
        </p>
      </main>
    );
  }

  const copy = ROLE_COPY[role];
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Kayıt ol</h1>
      <div className="mt-4">
        <RolePicker active={role} hrefs={hrefs} />
      </div>
      <div className="mt-6 space-y-4">
        <RoleBanner role={role} title={copy.register} text={copy.registerText} />
        <SocialLogin providers={await getOAuthProviders()} next={next} role={role} />
        <RegisterForm key={role} role={role} next={next} loginHref={loginHref} />
      </div>
      <div className="mt-10 border-t border-zinc-200 pt-6">
        <p className="text-sm text-zinc-600">
          {role === "COMPANY"
            ? "Kayıt ve belgeleri burada tamamla; talepleri ve tekliflerini firma uygulamasından da takip edebilirsin."
            : "Taşınma talebini ve teklifleri telefonundan da takip edebilirsin."}
        </p>
        <StoreBadges app={role === "COMPANY" ? "firma" : "musteri"} size="sm" className="mt-3" />
      </div>
    </main>
  );
}
