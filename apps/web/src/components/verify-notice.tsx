import Link from "next/link";
import type { AuthUser } from "@/lib/api";
import { verificationPath } from "@/lib/session";
import { getVerificationStatus } from "@/lib/verification-status";
import { VerifyBanner } from "./verification/verify-banner";

/**
 * Hesap doğrulanmadıysa panelin en üstünde belirgin kart: "Şimdi doğrula" kodu gönderme ve girme
 * penceresini sayfadan ayrılmadan açar. Durum okunamazsa doğrulama sayfasına bağlantı kalır.
 */
export async function VerifyNotice({ user, returnTo }: { user: AuthUser; returnTo: string }) {
  if (user.verified) return null;
  const status = await getVerificationStatus();
  const company = user.role === "COMPANY";
  if (!status) {
    return (
      <div role="status" className="mt-4 rounded-xl border-2 border-accent-400 bg-accent-50 px-4 py-3 text-sm text-slate-900">
        <strong>{company ? "Teklif verebilmek için" : "Talebinin firmalara gitmesi için"} hesabını doğrula.</strong>{" "}
        <Link href={verificationPath(returnTo)} className="font-semibold underline">
          Şimdi doğrula
        </Link>
      </div>
    );
  }
  return <VerifyBanner status={status} company={company} returnTo={returnTo} />;
}
