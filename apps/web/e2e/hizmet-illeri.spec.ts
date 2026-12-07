import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { uploadRequiredDocuments } from "./belgeler";
import { TEST_CODE } from "./dogrulama";

// Hizmet illerini seçmemiş (yalnızca merkez ilinin taleplerini gören) firmaya panelde belirgin uyarı ve
// tek tıkla il seçimi; kaydedince geldiği sayfaya döner, uyarı kalkar.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "hizmet-ili-1234";
const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);
const shot = async (page: Page, name: string, project: string) => {
  if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${name}-${project}.png`, fullPage: true });
};

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("hizmet illerini seçmemiş onaylı firma uyarıyı görür, illerini seçer, uyarı kalkar", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const project = testInfo.project.name === "mobil" ? "mobil" : "masaustu";
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "İl Yönetici" },
  });
  const admin = await request.post(`${API}/auth/login`, { data: { phone: adminPhone, password: PASSWORD } });
  const adminHeaders = { Authorization: `Bearer ${(await admin.json()).accessToken}` };

  // Sihirbazın 1. adımı gibi yalnızca merkez il gönderilir: hizmet illeri seçilmemiş sayılır
  const phone = `0536${uniqueDigits(7)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Kemal Kaya", phone, password: PASSWORD, email: `il${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  const token = (await reg.json()).accessToken as string;
  const company = { Authorization: `Bearer ${token}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers: company, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  const created = await request.post(`${API}/company/profile`, {
    headers: company,
    data: { displayName: `İl Seçimi Nakliyat ${uniqueDigits(5)}`, legalName: `İl Seçimi Taşımacılık ${uniqueDigits(5)}`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "35" },
  });
  expect(created.ok()).toBeTruthy();
  const companyId = (await created.json()).id as string;
  await uploadRequiredDocuments(request, token);
  const detail = await (await request.get(`${API}/admin/companies/${companyId}`, { headers: adminHeaders })).json();
  for (const doc of detail.documents) {
    expect((await request.post(`${API}/admin/companies/${companyId}/documents/${doc.id}/approve`, { headers: adminHeaders })).ok()).toBeTruthy();
  }
  for (const vehicle of detail.vehicles) {
    expect((await request.post(`${API}/admin/companies/${companyId}/vehicles/${vehicle.id}/approve`, { headers: adminHeaders })).ok()).toBeTruthy();
  }
  expect((await request.post(`${API}/admin/companies/${companyId}/verify`, { headers: adminHeaders })).ok()).toBeTruthy();

  await page.goto("/giris");
  await page.getByLabel(/Cep telefonu/).fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/firma-paneli$/);
  await shot(page, "1-pano", project);
  await page.goto("/firma-paneli/talepler");
  await shot(page, "2-gelen-talepler", project);

  // Gelen talepler: uyarı, boş listede açıklama ve "Hizmet illerin" bağlantısı
  const notice = page.getByRole("region", { name: "Hizmet verdiğin illeri seç, talepleri kaçırma" });
  await expect(notice).toBeVisible();
  await expect(notice.getByText("Şu an yalnızca İzmir talepleri sana geliyor.", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hizmet illerin (1)" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);

  // Pano: aynı uyarı, tek tıkla bölge adımı; kaydedince panoya döner
  await page.goto("/firma-paneli");
  await expect(notice).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await notice.getByRole("link", { name: "Hizmet illerini seç" }).click();
  await expect(page).toHaveURL(/\/firma-paneli\/kayit\/bolge\?donus=%2Ffirma-paneli$/);
  await expect(page.getByText("Talepler sana hizmet illerine göre gelir.")).toBeVisible();
  // Sihirbaz sayfasında uyarı tekrar edilmez
  await expect(notice).toHaveCount(0);
  const region = page.getByRole("form", { name: "Hizmet bölgesi" });
  await region.getByRole("checkbox", { name: "Manisa" }).check();
  await region.getByRole("checkbox", { name: "Aydın" }).check();
  await expectAccessible(page);
  await shot(page, "3-il-secimi", project);
  await region.getByRole("button", { name: "Kaydet", exact: true }).click();

  await expect(page).toHaveURL(/\/firma-paneli$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pano" })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await page.goto("/firma-paneli/talepler");
  await expect(page.getByRole("link", { name: "Hizmet illerin (3)" })).toBeVisible();
  await expect(notice).toHaveCount(0);
  await shot(page, "4-gelen-talepler-secildi", project);
});
