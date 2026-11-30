import type { Metadata } from "next";
import { getAdminContext } from "@/lib/admin";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "../admin-bits";
import { QuoteSettingsForm, type QuoteSettings } from "./settings-form";

export const metadata: Metadata = { title: { absolute: "Teklif ayarları | Yönetim" } };

/** Teklif kuralları: şimdilik bir talebe en fazla kaç firmanın teklif verebileceği */
export default async function AdminQuoteSettingsPage() {
  const { token } = await getAdminContext();
  const view = await apiFetch<{ settings: QuoteSettings; defaults: QuoteSettings; updatedAt: string | null }>("/admin/quote-settings", {
    token,
  });
  return (
    <>
      <PageHeader
        title="Teklif ayarları"
        description={
          <>
            Taleplere teklif verme kuralları. Değişiklikler hemen geçerli olur ve karar geçmişine yazılır.
            {view.updatedAt && ` Son değişiklik: ${formatDateTime(view.updatedAt)}.`}
          </>
        }
      />
      <QuoteSettingsForm settings={view.settings} defaults={view.defaults} />
    </>
  );
}
