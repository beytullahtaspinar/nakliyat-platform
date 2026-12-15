import { cache } from "react";
import { apiFetch, type ContactVerification } from "@/lib/api";
import { getAccessToken } from "@/lib/session";

/** Oturumdaki kullanıcının e-posta/telefon doğrulama durumu; aynı istekte panel ve sayfa paylaşır. */
export const getVerificationStatus = cache(async (): Promise<ContactVerification | null> => {
  const token = await getAccessToken();
  if (!token) return null;
  try {
    return await apiFetch<ContactVerification>("/auth/verification", { token });
  } catch {
    return null;
  }
});
