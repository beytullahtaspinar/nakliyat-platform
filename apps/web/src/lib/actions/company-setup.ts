"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/api";
import { safePanelPath, setupHref } from "@/lib/company-setup";
import { getAccessToken, getCurrentUser } from "@/lib/session";

export type SetupFormState = { error?: string; saved?: boolean };

const text = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim();

async function companyToken(): Promise<string> {
  const user = await getCurrentUser();
  if (!user || user.role !== "COMPANY") {
    throw new ApiError(401, "Oturumun sona ermiş, lütfen tekrar giriş yap.");
  }
  return (await getAccessToken())!;
}

const failure = (err: unknown, fallback: string): SetupFormState => ({
  error: err instanceof ApiError ? err.message : fallback,
});

/** 1. adım: firma kaydı ad, unvan, vergi no ve merkez ille açılır; hizmet illeri sonraki adımda */
export async function createCompanyBasics(_prev: SetupFormState, formData: FormData): Promise<SetupFormState> {
  const body = {
    displayName: text(formData, "displayName"),
    legalName: text(formData, "legalName"),
    taxNumber: text(formData, "taxNumber").replace(/\s/g, ""),
    cityCode: text(formData, "cityCode"),
  };
  try {
    await apiFetch("/company/profile", { method: "POST", token: await companyToken(), body });
  } catch (err) {
    return failure(err, "Firma bilgileri kaydedilemedi.");
  }
  revalidatePath("/firma-paneli", "layout");
  redirect(setupHref("bolge"));
}

/** 2. adım: merkez il ve hizmet illeri */
export async function saveCompanyRegion(_prev: SetupFormState, formData: FormData): Promise<SetupFormState> {
  const cityCode = text(formData, "cityCode");
  const body = {
    cityCode,
    serviceCityCodes: [...new Set([cityCode, ...formData.getAll("serviceCityCodes").map(String)])],
  };
  try {
    await apiFetch("/company/profile", { method: "PATCH", token: await companyToken(), body });
  } catch (err) {
    return failure(err, "Hizmet bölgen kaydedilemedi.");
  }
  revalidatePath("/firma-paneli", "layout");
  // Panel uyarısından gelen firma (çoğu zaman onaylı) sihirbaza devam etmez, geldiği sayfaya döner
  redirect(safePanelPath(formData.get("donus")) ?? setupHref("tanitim"));
}

/** Son adım: onaya gönder (reddedilen firma düzeltip yeniden gönderir) */
export async function submitCompanyForReview(): Promise<SetupFormState> {
  try {
    await apiFetch("/company/setup/submit", { method: "POST", token: await companyToken() });
  } catch (err) {
    return failure(err, "Onaya gönderilemedi, birazdan tekrar dene.");
  }
  revalidatePath("/firma-paneli", "layout");
  return { saved: true };
}
