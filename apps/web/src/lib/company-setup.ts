import type { CompanySetup, SetupStepKey } from "@/lib/api";

/** Kayıt sihirbazı adımlarının ekrandaki adları; sıra ve "tamam" bilgisi API'den (GET /company/setup) gelir */
export const SETUP_STEP_META: Record<SetupStepKey, { title: string; short: string; hint: string }> = {
  firma: { title: "Firma adın", short: "Firma adı", hint: "Görünen ad, unvan, vergi no, merkez il" },
  bolge: { title: "Hizmet bölgen", short: "Bölge", hint: "Seçtiğin illerin taleplerini görür, teklif verirsin" },
  tanitim: { title: "Firmanı tanıt", short: "Tanıtım", hint: "Kısa tanıtım yazısı, ekip ve araç sayısı" },
  belgeler: { title: "Belgelerin", short: "Belgeler", hint: "K3 veya L1, vergi levhası" },
  arac: { title: "Aracın", short: "Araç", hint: "İsteğe bağlı: ruhsat + plakası görünen 3 fotoğraf" },
  onay: { title: "Onaya gönder", short: "Onay", hint: "Ekibimiz kontrol edip onaylar" },
};

export const SETUP_BASE = "/firma-paneli/kayit";
export const setupHref = (key: SetupStepKey) => `${SETUP_BASE}/${key}`;

export const isSetupStep = (value: string | undefined): value is SetupStepKey =>
  !!value && value in SETUP_STEP_META;

/** Sonraki adım (son adımda yok) */
export function nextStep(setup: CompanySetup, key: SetupStepKey): SetupStepKey | null {
  const i = setup.steps.findIndex((s) => s.key === key);
  return setup.steps[i + 1]?.key ?? null;
}

export function previousStep(setup: CompanySetup, key: SetupStepKey): SetupStepKey | null {
  const i = setup.steps.findIndex((s) => s.key === key);
  return i > 0 ? setup.steps[i - 1].key : null;
}

/** Sihirbaz bitti mi: onaya gönderildi ya da onaylandı (panelde "Kaydını tamamla" şeridi yerine durum gösterilir) */
export const setupSubmitted = (setup: CompanySetup) => setup.status === "IN_REVIEW" || setup.status === "VERIFIED";

/** Hizmet ili seçimi: panel uyarılarından gelen firma kaydettikten sonra geldiği sayfaya döner */
export const regionHref = (returnTo?: string) =>
  returnTo ? `${setupHref("bolge")}?donus=${encodeURIComponent(returnTo)}` : setupHref("bolge");

/** Yalnızca panel içi dönüş adresi kabul edilir (açık yönlendirme olmasın) */
export const safePanelPath = (value: unknown): string | undefined =>
  typeof value === "string" && /^\/firma-paneli(\/[a-z0-9-]*)*$/.test(value) ? value : undefined;
