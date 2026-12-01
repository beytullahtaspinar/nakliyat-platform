import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_CODE } from "./dogrulama";

// Giriş ve kayıtta "Taşınacağım" / "Nakliyat firmasıyım" ayrımı: kayıtta hesap türü seçilmeden form
// açılmaz, girişte yanlış tür seçilirse kişi kendi paneline girer ve nedenini görür.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "giris-kayit-123";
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

async function verifiedUser(request: APIRequestContext, role: "CUSTOMER" | "COMPANY", phone: string) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role, fullName: "Giriş Denemesi", phone, password: PASSWORD, email: `gk${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
}

const accountType = (page: Page) => page.getByRole("navigation", { name: "Hesap türü" });

test("kayıtta önce hesap türü seçilir, seçime göre form ve metin değişir", async ({ page }, testInfo) => {
  await page.goto("/kayit");
  await expect(page.getByRole("heading", { level: 1, name: "Kayıt ol" })).toBeVisible();
  // Tür seçilmeden form yok
  await expect(page.getByLabel("Cep telefonu")).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, "1-kayit-secim", testInfo.project.name);

  await page.getByRole("link", { name: /Nakliyat firmasıyım/ }).click();
  await expect(page).toHaveURL(/\/kayit\?rol=firma$/);
  await expect(page.getByRole("heading", { name: "Firma hesabı aç", exact: true })).toBeVisible();
  await expect(accountType(page).getByRole("link", { name: /Nakliyat firmasıyım/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByLabel("Yetkili adı soyadı")).toBeVisible();
  await expect(page.getByRole("button", { name: "Firma hesabı oluştur", exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "2-firma-kaydi", testInfo.project.name);

  // Üstteki kartla müşteri kaydına geçilir
  await accountType(page).getByRole("link", { name: /Taşınacağım/ }).click();
  await expect(page).toHaveURL(/\/kayit\?rol=musteri$/);
  await expect(page.getByRole("heading", { name: "Taşınma hesabı aç", exact: true })).toBeVisible();
  await expect(page.getByLabel("Ad soyad")).toBeVisible();
  await expect(page.getByRole("button", { name: "Kayıt ol", exact: true })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "3-musteri-kaydi", testInfo.project.name);
});

test("kayıtlı numarayla kayıt olmaya çalışana giriş yolu gösterilir", async ({ page, request }) => {
  const phone = `0539${uniqueDigits(7)}`;
  await verifiedUser(request, "COMPANY", phone);
  await page.goto("/kayit?rol=firma");
  await page.getByLabel("Yetkili adı soyadı").fill("Tekrar Deneme");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("E-posta").fill(`baska${phone}@test.local`);
  await page.getByLabel("Şifre").fill("guvenli-sifre-123");
  await page.getByLabel(/Kullanım koşullarını kabul ediyorum/).check();
  await page.getByRole("button", { name: "Firma hesabı oluştur", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "zaten kayıtlı" })).toBeVisible();
  await expect(page.getByText("Bu bilgilerle açılmış bir hesabın var.").getByRole("link", { name: "Giriş yap", exact: true })).toHaveAttribute(
    "href",
    "/giris?rol=firma",
  );
});

test("girişte seçim yoksa hesap kendi paneline gider; firma girişi ayrı görünür", async ({ page, request }, testInfo) => {
  const phone = `0541${uniqueDigits(7)}`;
  await verifiedUser(request, "COMPANY", phone);

  await page.goto("/giris");
  await expect(accountType(page).locator('[aria-current="page"]')).toHaveCount(0);
  await expectAccessible(page);
  await shot(page, "4-giris", testInfo.project.name);

  await page.goto("/giris?rol=firma");
  await expect(page.getByRole("heading", { name: "Firma paneline giriş", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Firma hesabı aç", exact: true })).toHaveAttribute("href", "/kayit?rol=firma");
  await expectAccessible(page);
  await shot(page, "5-firma-girisi", testInfo.project.name);

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await expect(page).toHaveURL(/\/firma-paneli$/);
});

test("müşteri hesabıyla firma girişi seçilirse hesabıma girer ve nedenini görür", async ({ page, request }, testInfo) => {
  const phone = `0542${uniqueDigits(7)}`;
  await verifiedUser(request, "CUSTOMER", phone);

  await page.goto("/giris?rol=firma");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap", exact: true }).click();
  await expect(page).toHaveURL(/\/hesabim\?giris=farkli-hesap$/);
  await expect(page.getByRole("status").filter({ hasText: "Bu hesap bir taşınma (müşteri) hesabı" })).toBeVisible();
  await expectAccessible(page);
  await shot(page, "6-yanlis-tur-uyarisi", testInfo.project.name);
});

test("telefon menüsünde ve geniş ekran başlığında firma girişi bağlantısı var", async ({ page, isMobile }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  if (isMobile) await page.getByRole("button", { name: "Menü" }).click();
  await expect(header.getByRole("link", { name: "Firma girişi", exact: true }).last()).toBeVisible();
  await expect(header.getByRole("link", { name: "Firma girişi", exact: true }).last()).toHaveAttribute("href", "/giris?rol=firma");
});
