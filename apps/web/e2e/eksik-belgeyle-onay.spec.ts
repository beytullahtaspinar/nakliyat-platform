import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Belgeleri ve aracı henüz hazır olmayan firma, firma bilgisi ve bölgeyle onaya gönderir; yönetim eksikleri görür.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "eksik-belge-sifre-123";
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

test("eksik belgeyle onaya gönderme: firma gönderir, yönetim eksikleri görür", async ({ browser, request }, testInfo) => {
  test.setTimeout(90_000);
  const project = testInfo.project.name === "mobil" ? "mobil" : "masaustu";
  const phone = `0535${uniqueDigits(7)}`;
  const companyName = `Eksik Belge Nakliyat ${uniqueDigits(5)}`;
  const reg = await request.post(`${API}/auth/register`, { data: { role: "COMPANY", fullName: "Mehmet Kaya", phone, password: PASSWORD } });
  expect(reg.ok()).toBeTruthy();
  const token = (await reg.json()).accessToken as string;
  const profile = await request.post(`${API}/company/profile`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      displayName: companyName,
      legalName: `${companyName} Ltd. Şti.`,
      taxNumber: uniqueDigits(10).replace(/^0/, "1"),
      cityCode: "35",
      serviceCityCodes: ["35", "45"],
    },
  });
  expect(profile.ok()).toBeTruthy();
  const companyId = (await profile.json()).id as string;

  const page = await (await browser.newContext(testInfo.project.use)).newPage();
  await login(page, phone);
  await expect(page).toHaveURL(/\/firma-paneli$/);
  const strip = page.getByRole("region", { name: "Kaydını tamamla" });
  await expect(strip.getByText("Sıradaki adım: Belgelerin.")).toBeVisible();
  await strip.getByRole("link", { name: "eksiklerle onaya gönder" }).click();

  await expect(page).toHaveURL(/\/kayit\/onay$/);
  await expect(page.getByText("Eksiklerin olsa da gönderebilirsin.")).toBeVisible();
  await check(page, "sonra-1-onay-eksikli", project);
  await page.getByRole("button", { name: "Eksiklerle onaya gönder" }).click();

  await expect(page.getByRole("status").getByText("Başvurun inceleniyor")).toBeVisible();
  await expect(page.getByText(/Onay için eksiklerin var: K3 veya L1 yetki belgesi, Vergi levhası\./)).toBeVisible();
  await expect(page.getByRole("link", { name: "Belgeleri yükle" })).toBeVisible();
  await check(page, "sonra-2-inceleniyor-eksikli", project);

  await page.goto("/firma-paneli");
  const status = page.getByRole("status").filter({ hasText: "Başvurun inceleniyor." });
  await expect(status).toContainText("Onay için eksiklerin var");
  await expect(status.getByRole("link", { name: "Eksikleri yükle" })).toHaveAttribute("href", "/firma-paneli/kayit/belgeler");
  await shot(page, "sonra-3-pano-inceleniyor-eksikli", project);
  await page.close();

  // Yönetim: listede "Onaya gönderdi" ve eksik belgeler, ayrıntıda "Onay için gerekenler"
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const admin = await (await browser.newContext(testInfo.project.use)).newPage();
  await login(admin, adminPhone);
  await expect(admin).toHaveURL(/\/yonetim$/);
  await admin.goto(`/yonetim/firmalar?q=${encodeURIComponent(companyName)}`);
  const row = admin.getByRole("row").filter({ hasText: companyName });
  await expect(row.getByText("Onaya gönderdi")).toBeVisible();
  await expect(row.getByText(/Eksik belge: K3 veya L1 yetki belgesi/)).toBeVisible();
  await shot(admin, "sonra-4-yonetim-liste", project);

  await admin.goto(`/yonetim/firmalar/${companyId}`);
  await expect(admin.getByRole("heading", { name: "Onay için gerekenler" })).toBeVisible();
  await expect(admin.getByText("Firmanın yüklemesi gereken 2 eksik var:")).toBeVisible();
  await expect(admin.getByText(/Onaya gönderdi: /)).toBeVisible();
  await check(admin, "sonra-5-yonetim-firma", project);
});
