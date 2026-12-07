"use server";

import { revalidatePath } from "next/cache";
import { ApiError, apiFetch, type ContactVerification } from "@/lib/api";
import { getAccessToken } from "@/lib/session";

export type ContactFormState = { error?: string; notice?: string; done?: boolean };

const ENDPOINTS = {
  "email-send": "/auth/verification/email/send",
  "email-confirm": "/auth/verification/email/confirm",
  "phone-change-send": "/auth/verification/phone/change/send",
  "phone-change-confirm": "/auth/verification/phone/change/confirm",
} as const;

/**
 * Hesap ve firma profilindeki iletişim bilgisi değişikliği: yeni adrese/numaraya kod gönder, kodu onayla.
 * Kod onaylanana kadar eski e-posta ve telefon geçerli kalır. path: yenilenecek sayfa.
 */
export async function contactStep(path: string, _prev: ContactFormState, formData: FormData): Promise<ContactFormState> {
  const token = await getAccessToken();
  if (!token) return { error: "Oturumun sona ermiş, lütfen tekrar giriş yap." };
  const intent = String(formData.get("intent")) as keyof typeof ENDPOINTS;
  if (!(intent in ENDPOINTS)) return { error: "Geçersiz işlem." };

  const body =
    intent === "email-send"
      ? { email: String(formData.get("email") ?? "").trim() }
      : intent === "phone-change-send"
        ? { phone: String(formData.get("phone") ?? "").trim() }
        : { code: String(formData.get("code") ?? "").replace(/\D/g, "") };

  let status: ContactVerification;
  try {
    status = await apiFetch<ContactVerification>(ENDPOINTS[intent], { method: "POST", token, body });
  } catch (err) {
    return { error: err instanceof ApiError ? err.message : "İşlem tamamlanamadı, lütfen tekrar dene." };
  }
  revalidatePath(path);
  switch (intent) {
    case "email-send":
      return { notice: `Kodu ${status.emailCodeSentTo} adresine gönderdik.` };
    case "email-confirm":
      return { done: true, notice: `E-posta adresin ${status.email} olarak güncellendi ve doğrulandı.` };
    case "phone-change-send":
      return { notice: "Kodu yeni numarana gönderdik." };
    case "phone-change-confirm":
      return { done: true, notice: "Telefon numaran güncellendi ve doğrulandı." };
  }
}
