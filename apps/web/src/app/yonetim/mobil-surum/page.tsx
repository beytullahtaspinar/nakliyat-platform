import type { Metadata } from "next";
import { getAdminContext } from "@/lib/admin";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { MOBILE_APPS } from "@/lib/mobile-apps";
import { PageHeader } from "../admin-bits";
import { AppVersionForm, type AppVersionEntry } from "./version-form";

export const metadata: Metadata = { title: { absolute: "Mobil uygulama sürümü | Yönetim" } };

type View = { settings: Record<"musteri" | "firma", AppVersionEntry>; updatedAt: string | null };

/** Mağazaya yeni sürüm çıkınca uygulamadaki "Güncelle" uyarısı buradan açılır */
export default async function AdminAppVersionsPage() {
  const { token } = await getAdminContext();
  const view = await apiFetch<View>("/admin/app-versions", { token });
  return (
    <>
      <PageHeader
        title="Mobil uygulama sürümü"
        description={
          <>
            Yeni sürüm mağazada yayına girince sürüm numarasını yaz ve “Yeni sürüm mağazada” anahtarını aç: eski sürümü
            kullananlar uygulamayı açınca “Güncelle” uyarısı görür. Uyarı 1.2.0 ve sonraki sürümlerde çalışır.
            {view.updatedAt && ` Son değişiklik: ${formatDateTime(view.updatedAt)}.`}
          </>
        }
      />
      <div className="max-w-3xl space-y-6">
        {(["firma", "musteri"] as const).map((kind) => (
          <AppVersionForm key={kind} app={MOBILE_APPS[kind]} entry={view.settings[kind]} />
        ))}
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Anahtar kapalıyken hiçbir uyarı gösterilmez. Mağaza incelemesi bitmeden açma: kullanıcı mağazada yeni sürümü bulamaz.</li>
          <li>iOS ve Android incelemeleri farklı sürede biter; her platformu kendi sürümü yayına girince aç.</li>
          <li>“Zorunlu en düşük sürüm”ün altındaki uygulama, güncellenene kadar kullanılamaz. Yalnızca eski sürüm gerçekten çalışmıyorsa kullan.</li>
          <li>“Sonra” diyen kullanıcıya aynı sürüm için uyarı 3 gün sonra yeniden gösterilir.</li>
        </ul>
      </div>
    </>
  );
}
