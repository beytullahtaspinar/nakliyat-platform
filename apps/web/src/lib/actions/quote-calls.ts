"use server";

import { apiFetch } from "@/lib/api";
import { getAccessToken } from "@/lib/session";

/** "Ara" düğmesine basış istatistiğe yazılır; hata aramayı engellemez, sessizce yutulur */
export async function recordQuoteCall(quoteId: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) return;
  try {
    await apiFetch(`/quotes/${encodeURIComponent(quoteId)}/calls`, { method: "POST", token, body: { channel: "web" } });
  } catch {
    // İstatistik kaydı kaybolsa da arama sürer
  }
}
