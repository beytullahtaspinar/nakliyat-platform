import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PDF_PATH, nextYear } from "./belgeler";

// Onay şartları (2026-12-15): zorunlu yalnızca K3 veya L1 yetki belgesi + vergi levhası;
// ticaret sicil ve araç isteğe bağlı. Firma araçsız kaydını tamamlar, yönetim araçsız onaylar.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "onay-sartlari-sifre-123";
const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);
/** Ekran görüntüleri yalnızca istenirse kaydedilir (SCREENSHOT_DIR) */
const shot = async (page: Page, name: string, project: string) => {
  if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${name}-${project}.png`, fullPage: true });
};
async function check(page: Page, name: string, project: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await shot(page, name, project);
}
async function login(page: Page, phone: string) {
  await page.goto("/giris");
  await page.getByLabel(/Cep telefonu/).fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
}

test("K3 veya L1 + vergi levhasıyla, araçsız ve ticaret sicilsiz firma onaylanır", async ({ browser, page, request }, testInfo) => {
  test.setTimeout(120_000);
  const project = testInfo.project.name === "mobil" ? "mobil" : "masaustu";
  const phone = `0535${uniqueDigits(7)}`;
  const companyName = `Araçsız Nakliyat ${uniqueDigits(5)}`;
  const reg = await request.post(`${API}/auth/register`, { data: { role: "COMPANY", fullName: "Mehmet Kaya", phone, password: PASSWORD } });
  expect(reg.ok()).toBeTruthy();
  const { accessToken } = await reg.json();
  const profile = await request.post(`${API}/company/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { displayName: companyName, legalName: `${companyName} Ltd. Şti.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "35", serviceCityCodes: ["35"] },
  });
  expect(profile.ok()).toBeTruthy();
  const { id } = await profile.json();

  // Belgeler adımı: iki zorunlu belge, ticaret sicil isteğe bağlı
  await login(page, phone);
  await expect(page).toHaveURL(/\/firma-paneli/);
  await page.goto("/firma-paneli/kayit/belgeler");
  const k3 = page.getByRole("region", { name: "K3 veya L1 yetki belgesi" });
  await expect(k3.getByText("ikisinden biri yeterli")).toBeVisible();
  // Sihirbaz yalnızca iki zorunlu belgeyi ister; ticaret sicil burada yok
  await expect(page.getByText("İki zorunlu belgeyi")).toBeVisible();
  await expect(page.getByRole("region", { name: "Ticaret sicil gazetesi / faaliyet belgesi" })).toHaveCount(0);
  await check(page, "1-belgeler-bos", project);
  await k3.getByLabel(/^Dosya/).setInputFiles(PDF_PATH);
  await k3.getByLabel("Geçerlilik bitişi").fill(nextYear());
  await k3.getByRole("button", { name: "Yükle" }).click();
  await expect(k3.getByText("İnceleniyor")).toBeVisible();
  const tax = page.getByRole("region", { name: "Vergi levhası" });
  await tax.getByLabel(/^Dosya/).setInputFiles(PDF_PATH);
  await tax.getByRole("button", { name: "Yükle" }).click();
  await expect(tax.getByText("İnceleniyor")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Belgelerin yüklendi." })).toBeVisible();
  await check(page, "2-belgeler-yuklendi", project);
  await page.getByRole("link", { name: "Devam et" }).click();

  // Araç adımı isteğe bağlı: atlanır
  await expect(page).toHaveURL(/\/kayit\/arac$/);
  await expect(page.getByText("Adım 5/6 · isteğe bağlı")).toBeVisible();
  await check(page, "3-arac-istege-bagli", project);
  await page.getByRole("link", { name: "Bu adımı sonra yap →" }).click();

  // Onaya gönder: eksik yok
  await expect(page).toHaveURL(/\/kayit\/onay$/);
  await expect(page.getByText("Eksiklerin olsa da gönderebilirsin.")).toHaveCount(0);
  await check(page, "4-onaya-gonder", project);
  await page.getByRole("button", { name: "Onaya gönder", exact: true }).click();
  await expect(page.getByRole("status").getByText("Başvurun inceleniyor")).toBeVisible();
  await expect(page.getByText(/Onay için eksiklerin var/)).toHaveCount(0);
  await check(page, "5-inceleniyor", project);

  // Yönetim: iki belgeyi onaylar, araç beklemeden firmayı onaylar
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const adminContext = await browser.newContext(testInfo.project.use);
  const admin = await adminContext.newPage();
  await login(admin, adminPhone);
  await expect(admin).toHaveURL(/\/yonetim$/);
  await admin.goto(`/yonetim/firmalar/${id}`);
  await expect(admin.getByText(/Onay için önce şunlar onaylanmalı/)).toContainText("K3 veya L1 yetki belgesi, Vergi levhası");
  await expect(admin.getByText("Araç (isteğe bağlı)")).toBeVisible();
  await check(admin, "6-yonetim-onay-oncesi", project);
  for (let i = 0; i < 2; i++) {
    await admin.getByRole("button", { name: "Onayla", exact: true }).first().click();
    await admin.getByRole("button", { name: "Evet, onayla" }).click();
    await expect(admin.getByRole("button", { name: "Evet, onayla" })).toHaveCount(0);
    await expect(admin.getByRole("button", { name: "Onayla", exact: true })).toHaveCount(1 - i);
  }
  await expect(admin.getByText(/Onay için önce şunlar onaylanmalı/)).toHaveCount(0);
  await admin.getByRole("button", { name: "Firmayı onayla" }).click();
  await admin.getByRole("button", { name: "Evet, onayla" }).click();
  await expect(admin.getByRole("status")).toContainText("Firma onaylandı");
  await expect(admin.getByText("(eksiklere rağmen)")).toHaveCount(0);
  await check(admin, "7-yonetim-onaylandi", project);
  await adminContext.close();

  // Firma paneli: onaylı, "Aracını ekle" uyarısı yok; Araçlar sayfası isteğe bağlı olduğunu söyler
  await page.goto("/firma-paneli");
  await expect(page.getByText("Aracını ekle.")).toHaveCount(0);
  await check(page, "8-firma-paneli-onayli", project);
  await page.goto("/firma-paneli/belgeler");
  await expect(page.getByText("Zorunlu belgelerinin hepsi onaylandı.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Ticaret sicil gazetesi / faaliyet belgesi" }).getByText("İsteğe bağlı")).toBeVisible();
  await check(page, "9-belgeler-onayli", project);
  await page.goto("/firma-paneli/araclar");
  await expect(page.getByRole("heading", { name: "Araçların (isteğe bağlı)" })).toBeVisible();
  await check(page, "10-araclar", project);

  // Firmalar için sayfası: istenen belgeler
  await page.goto("/firmalar-icin");
  const docs = page.getByRole("heading", { name: "İstenen belgeler" });
  await docs.scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { name: "K3 veya L1 yetki belgesi", exact: true })).toBeVisible();
});
