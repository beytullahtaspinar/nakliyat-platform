import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { PROVIDER_LABELS, SIGNUP_COOKIE } from "@/lib/oauth";
import { getCurrentUser, homeFor, safeNext } from "@/lib/session";
import { ROLE_COPY, RoleBanner, RoleChoice, RolePicker, roleFromParams, roleHref } from "@/components/auth/role-picker";
import { CompleteForm } from "./complete-form";

export const metadata: Metadata = {
  title: "Kaydı tamamla",
  robots: { index: false, follow: false },
};

type Pending = {
  provider: "GOOGLE" | "APPLE";
  fullName: string | null;
  email: string | null;
};

/** Google / Apple ile gelen ve hesabı olmayan kişiden telefon ve rol istenir */
export default async function CompleteSignupPage({ searchParams }: PageProps<"/kayit/tamamla">) {
  const params = await searchParams;
  const next = safeNext(params.next as string | undefined);
  const role = roleFromParams(params.rol, next) ?? (next ? "CUSTOMER" : null);
  const user = await getCurrentUser();
  if (user) redirect(next ?? homeFor(user.role));

  const token = (await cookies()).get(SIGNUP_COOKIE)?.value;
  const pending = token
    ? await apiFetch<Pending>("/auth/oauth/pending", {
        method: "POST",
        body: { signupToken: token },
      }).catch(() => null)
    : null;

  const hrefs = {
    CUSTOMER: roleHref("/kayit/tamamla", "CUSTOMER", next),
    COMPANY: roleHref("/kayit/tamamla", "COMPANY", next),
  };

  return (
    <main data-panel className="mx-auto w-full max-w-md flex-1 px-4 py-12">
      <h1 className="text-2xl font-semibold tracking-tight">Kaydı tamamla</h1>
      {!pending ? (
        <p className="mt-4 text-sm text-zinc-700">
          Kayıt süresi doldu.{" "}
          <Link href="/kayit" className="font-medium text-brand-700 hover:underline">
            Kayıt sayfasına dön
          </Link>{" "}
          ve tekrar dene.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-zinc-600">
            {PROVIDER_LABELS[pending.provider.toLowerCase()]} hesabınla devam ediyorsun
            {pending.email ? (
              <>
                {" "}
                (<strong>{pending.email}</strong>)
              </>
            ) : null}
            . {role ? "Son olarak telefonunu ekle." : "Hesap türünü seç."}
          </p>
          {!role ? (
            <div className="mt-6">
              <RoleChoice hrefs={hrefs} />
            </div>
          ) : (
            <>
              <div className="mt-6">
                <RolePicker active={role} hrefs={hrefs} />
              </div>
              <div className="mt-4">
                <RoleBanner
                  role={role}
                  title={ROLE_COPY[role].register}
                  text={
                    role === "COMPANY"
                      ? "Firma bilgilerini ve belgelerini bir sonraki adımda gireceksin."
                      : ROLE_COPY.CUSTOMER.registerText
                  }
                />
              </div>
              <div className="mt-6">
                <CompleteForm key={role} role={role} next={next} fullName={pending.fullName ?? ""} />
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}
