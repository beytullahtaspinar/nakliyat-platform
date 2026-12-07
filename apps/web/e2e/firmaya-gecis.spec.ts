import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_CODE } from "./dogrulama";

// Yanlışlıkla "Taşınacağım" seçip kaydolan firma: aynı hesabı firma hesabına çevirir (kendisi ya da yönetici).
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "firmaya-gecis-123";
/** Ekran görüntüsü klasörü verilirse sayfalar kaydedilir (PR'daki görseller için) */
const SHOTS = process.env.SHOT_DIR;

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function shot(page: Page, name: string, projectName: string) {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${name}-${projectName === "mobil" ? "mobil" : "masaustu"}.png`, fullPage: true });
}

/** Doğrulanmış müşteri hesabı; erişim anahtarı başlığını döner */
async function verifiedCustomer(request: APIRequestContext, phone: string) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "CUSTOMER", fullName: "Kemal Yanlışkayıt", phone, password: PASSWORD, email: `fg${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  return headers;
}

async function login(page: Page, phone: string, url = "/giris") {
  await page.goto(url);
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();
}

test("firma girişinde müşteri hesabıyla gelen kişi hesabını firmaya çevirir, kayıt sihirbazı açılır", async ({ page, request }, testInfo) => {
  const phone = `0532${uniqueDigits(7)}`;
  await verifiedCustomer(request, phone);

  await login(page, phone, "/giris?rol=firma");
  await expect(page).toHaveURL(/\/hesabim\?giris=farkli-hesap$/);
  const notice = page.getByRole("status").filter({ hasText: "Bu hesap bir taşınma (müşteri) hesabı" });
  await expect(notice).toBeVisible();
  await expectAccessible(page);
  await shot(page, "1-yanlis-tur-uyarisi", testInfo.project.name);

  await notice.getByRole("link", { name: "Firma hesabına çevir", exact: true }).click();
  await expect(page).toHaveURL(/\/hesabim\/firma-hesabina-gec$/);
  await expect(page.getByRole("heading", { level: 1, name: "Nakliyat firmasıyım" })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "2-firma-hesabina-gec", testInfo.project.name);

  // Onay kutusu işaretlenmeden gönderilmez
  const submit = page.getByRole("button", { name: "Firma hesabına çevir ve devam et" });
  await submit.click();
  await expect(page).toHaveURL(/\/hesabim\/firma-hesabina-gec$/);
  await page.getByLabel(/nakliyat firması hesabı olacağını/).check();
  await submit.click();

  await expect(page).toHaveURL(/\/firma-paneli$/);
  await expect(page.getByText(/Hoş geldin Kemal/)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Firma adın" })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "3-firma-kayit-sihirbazi", testInfo.project.name);

  // Müşteri hesabı sayfaları artık firma paneline yönlendirir
  await page.goto("/hesabim");
  await expect(page).toHaveURL(/\/firma-paneli$/);
});

test("yayında talebi olan müşteri çeviremez, nedenini görür", async ({ page, request }, testInfo) => {
  const phone = `0532${uniqueDigits(7)}`;
  const headers = await verifiedCustomer(request, phone);
  const moveDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
  const created = await request.post(`${API}/requests`, {
    headers,
    data: {
      fromCityCode: "35", fromDistrict: "karsiyaka", fromAddress: "Deneme Sok. No:1", fromFloor: 1, fromHasElevator: false,
      toCityCode: "06", toDistrict: "cankaya", toAddress: "Deneme Sok. No:2", toFloor: 2, toHasElevator: true,
      homeType: "TWO_PLUS_ONE", moveDate,
    },
  });
  expect(created.ok()).toBeTruthy();

  await login(page, phone);
  await expect(page).toHaveURL(/\/hesabim$/);
  await page.goto("/hesabim/hesap");
  await page.getByRole("link", { name: "Firma hesabına çevir", exact: true }).click();
  await expect(page.getByText("Bu hesap şu an firma hesabına çevrilemiyor:")).toBeVisible();
  await expect(page.getByText(/Önce Taleplerim sayfasından iptal etmelisin/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Firma hesabına çevir ve devam et" })).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, "4-cevrilemiyor", testInfo.project.name);
});

test("firma kaydında numara müşteri hesabında kayıtlıysa çevirme yolu anlatılır", async ({ page, request }) => {
  const phone = `0532${uniqueDigits(7)}`;
  await verifiedCustomer(request, phone);
  await page.goto("/kayit?rol=firma");
  await page.getByLabel("Yetkili adı soyadı").fill("Kemal Yanlışkayıt");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("E-posta").fill(`fg-yeni${phone}@test.local`);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.locator('input[name="kvkk"]').check();
  await page.getByRole("button", { name: "Firma hesabı oluştur", exact: true }).click();
  await expect(page.getByText(/hesabını firma hesabına\s+çevirebilirsin/)).toBeVisible();
});

test("yönetici müşteri hesabını firma hesabına çevirir", async ({ page, request }, testInfo) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const phone = `0532${uniqueDigits(7)}`;
  await verifiedCustomer(request, phone);
  const userId = (
    await (
      await request.post(`${API}/auth/login`, { data: { login: phone, password: PASSWORD } })
    ).json()
  ).user.id as string;

  await login(page, adminPhone);
  await expect(page).toHaveURL(/\/yonetim$/);
  await page.goto(`/yonetim/kullanicilar/${userId}`);
  const card = page.locator("div", { has: page.getByRole("heading", { name: "Hesap türü", exact: true }) }).last();
  await card.getByRole("button", { name: "Firma hesabına çevir" }).click();
  await card.getByRole("button", { name: "Evet, çevir" }).click();
  await expect(card.getByRole("status")).toContainText("Hesap firma hesabına çevrildi");
  await page.reload();
  await expect(page.getByText(/Firma · kayıt/)).toBeVisible();
  await expect(page.getByText("Hesap türü değişti (Müşteri → Firma)")).toBeVisible();
  await expectAccessible(page);
  await shot(page, "5-yonetim-hesap-turu", testInfo.project.name);
});
