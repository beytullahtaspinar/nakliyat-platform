"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import type { CompanySetup } from "@/lib/api";
import { SETUP_BASE, SETUP_STEP_META, setupHref } from "@/lib/company-setup";

/**
 * Panelin her sayfasının üstünde kayıt durumu: eksik adım varsa belirgin "Kaydını tamamla" şeridi,
 * gönderildiyse "inceleniyor", reddedildiyse gerekçe. Sihirbazın kendi sayfalarında gösterilmez.
 */
export function SetupStrip({ setup }: { setup: CompanySetup }) {
  const pathname = usePathname();
  if (pathname.startsWith(SETUP_BASE) || setup.status === "VERIFIED" || setup.status === "NO_PROFILE") return null;

  if (setup.status === "IN_REVIEW") {
    return (
      <div role="status" className="mt-4 flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-950 sm:flex-row sm:items-center">
        <p className="min-w-0 flex-1">
          <strong>Başvurun inceleniyor.</strong>{" "}
          {setup.missingForApproval.length
            ? `Onay için eksiklerin var: ${setup.missingForApproval.join(", ")}. Hazır olduğunda yükle.`
            : "Bölgendeki talepleri şimdiden görebilirsin; onaydan sonra teklif verebileceksin."}
        </p>
        <Link href={setupHref(setup.missingForApproval.length ? setup.current : "onay")} className="font-semibold text-brand-800 underline">
          {setup.missingForApproval.length ? "Eksikleri yükle" : "Durumu gör"}
        </Link>
      </div>
    );
  }

  if (setup.status === "REJECTED") {
    return (
      <div role="status" className="mt-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center">
        <p className="min-w-0 flex-1">
          <strong>Firma başvurun onaylanmadı.</strong> {setup.verificationNote ? `Gerekçe: ${setup.verificationNote}. ` : ""}
          Düzeltip yeniden gönderebilirsin.
        </p>
        <ButtonLink href={setupHref("onay")} variant="primary" className="min-h-12 w-full sm:w-auto">
          Düzelt ve gönder
        </ButtonLink>
      </div>
    );
  }

  const percent = Math.round((setup.doneCount / setup.total) * 100);
  const ready = setup.status === "READY";
  return (
    <section
      aria-labelledby="kaydini-tamamla"
      className="mt-4 rounded-xl border-2 border-accent-400 bg-accent-50 p-4 shadow-sm sm:flex sm:items-center sm:gap-5"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="kaydini-tamamla" className="text-lg font-bold text-slate-900">
            {ready ? "Son adım: onaya gönder" : "Kaydını tamamla"}
          </h2>
          <span className="shrink-0 text-sm font-semibold text-slate-900">
            {setup.doneCount}/{setup.total} tamamlandı
          </span>
        </div>
        <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-white">
          <div className="h-full rounded-full bg-accent-500" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-sm text-slate-700">
          {ready
            ? "Her şey hazır. Onaya gönder, ekibimiz kontrol edip firmanı onaylasın."
            : setup.current === "bolge"
              ? "Sıradaki adım: Hizmet bölgen. Hizmet verdiğin illeri seç; o illerdeki talepleri gör ve teklif ver."
              : `Sıradaki adım: ${SETUP_STEP_META[setup.current].title}. Kayıt bitmeden teklif veremezsin.`}
          {!ready && setup.canSubmit && (
            <>
              {" "}
              Belgelerin hazır değilse{" "}
              <Link href={setupHref("onay")} className="font-semibold text-slate-900 underline">
                eksiklerle onaya gönder
              </Link>
              .
            </>
          )}
        </p>
      </div>
      <ButtonLink href={setupHref(setup.current)} variant="accent" className="mt-3 min-h-12 w-full sm:mt-0 sm:w-auto">
        {ready ? "Onaya gönder" : "Devam et"}
      </ButtonLink>
    </section>
  );
}
