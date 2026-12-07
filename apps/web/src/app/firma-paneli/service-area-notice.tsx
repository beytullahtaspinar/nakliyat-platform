"use client";

import { usePathname } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { MapPinIcon } from "@/components/ui/icons";
import { SETUP_BASE, regionHref } from "@/lib/company-setup";

/** Uyarının gösterilmediği sayfalar: sihirbazın kendisi ve hizmet illerinin de seçildiği profil formu */
const HIDDEN_ON = [SETUP_BASE, "/firma-paneli/profil"];

/**
 * Hizmet illerini seçmemiş firmaya panelin üstünde belirgin uyarı: yalnızca merkez ilinin taleplerini görüyor.
 * Tek tıkla sihirbazın bölge adımı açılır, kaydedince firma bulunduğu sayfaya döner. Firma yalnızca merkez
 * ilini seçip kaydederse de uyarı kalkar (serviceAreaSetAt dolar).
 */
export function ServiceAreaNotice({ cityName, verified }: { cityName: string | null; verified: boolean }) {
  const pathname = usePathname();
  if (HIDDEN_ON.some((base) => pathname.startsWith(base))) return null;
  const where = cityName ? `yalnızca ${cityName}` : "yalnızca merkez ilinin";
  return (
    <section
      aria-labelledby="hizmet-illeri-uyari"
      className="mt-4 flex flex-col gap-3 rounded-xl border-2 border-accent-400 bg-accent-50 p-4 shadow-sm sm:flex-row sm:items-center sm:gap-5"
    >
      <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-accent-500 text-brand-950 sm:flex">
        <MapPinIcon />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="hizmet-illeri-uyari" className="text-lg font-bold text-slate-900">
          Hizmet verdiğin illeri seç, talepleri kaçırma
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          Şu an {where} talepleri sana geliyor. İş aldığın illeri seç; o illerden çıkan ve o illere giden taşıma
          taleplerini <strong className="font-semibold text-slate-900">Gelen talepler</strong> sayfasında gör
          {verified ? " ve hemen teklif ver." : ", onaydan sonra teklif ver."}
        </p>
      </div>
      <ButtonLink href={regionHref(pathname)} variant="accent" className="min-h-12 w-full shrink-0 sm:w-auto">
        Hizmet illerini seç
      </ButtonLink>
    </section>
  );
}
