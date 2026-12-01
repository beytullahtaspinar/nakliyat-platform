import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser, homeFor, safeNext } from "@/lib/session";
import { SignedInNotice } from "@/components/signed-in-notice";
import { SocialLogin } from "@/components/social-login";
import { FormError } from "@/components/forms/fields";
import { OAUTH_ERRORS, getOAuthProviders } from "@/lib/oauth";
import { ROLE_COPY, RoleBanner, RolePicker, roleFromParams, roleHref } from "@/components/auth/role-picker";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Giriş yap",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: PageProps<"/giris">) {
  const params = await searchParams;
  const next = safeNext(params.next as string | undefined);
  // Google / Apple girişi başarısız dönerse mesaj burada gösterilir
  const error = typeof params.hata === "string" ? OAUTH_ERRORS[params.hata as keyof typeof OAUTH_ERRORS] : undefined;
  // Giriş tek formdan, hesap türü API'den gelir; seçim yalnızca metni ve yanlış seçim uyarısını belirler
  // Seçim yoksa form iki hesap türü için de çalışır; kişi hesabının paneline gider
  const role = roleFromParams(params.rol, next);
  const user = await getCurrentUser();
  if (user) {
    // Yalnızca kişinin kendi alanına dönüş otomatik; başka rolün sayfası istenmişse hesap değişikliği sorulur
    const home = homeFor(user.role);
    if (next && (next === home || next.startsWith(`${home}/`))) redirect(next);
    return <SignedInNotice user={user} returnTo={next ? `/giris?next=${encodeURIComponent(next)}` : "/giris"} />;
  }

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Giriş yap</h1>
      <p className="mt-2 text-sm text-zinc-600">Hangi hesapla giriş yapacaksın?</p>
      <div className="mt-4">
        <RolePicker
          active={role}
          hrefs={{
            CUSTOMER: roleHref("/giris", "CUSTOMER", next),
            COMPANY: roleHref("/giris", "COMPANY", next),
          }}
        />
      </div>
      <div className="mt-6 space-y-4">
        {role ? (
          <RoleBanner role={role} title={ROLE_COPY[role].login} text={ROLE_COPY[role].loginText} />
        ) : (
          <p className="text-sm text-zinc-600">
            Taşınacaklar ve nakliyat firmaları aynı ekrandan giriş yapar; hesabının türüne göre doğru sayfaya geçersin.
          </p>
        )}
        {params.sifre === "yenilendi" && (
          <p role="status" className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-900">
            Şifren değişti. Yeni şifrenle giriş yap.
          </p>
        )}
        <FormError message={error} />
        <SocialLogin providers={await getOAuthProviders()} next={next} role={role ?? undefined} />
        <LoginForm key={role ?? "hepsi"} role={role} next={next} />
      </div>
    </main>
  );
}
