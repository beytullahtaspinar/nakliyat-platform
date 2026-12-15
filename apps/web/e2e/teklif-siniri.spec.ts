import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { seedQuotesForRequest } from "./db";
import { TEST_CODE } from "./dogrulama";

// Talep başına teklif sınırı (varsayılan 10): sınırı dolan talep firma panelinde "Teklif sınırı doldu" görünür,
// teklif formu yerine açıklama çıkar. Yönetici sınırı "Teklif ayarları" sayfasından görür ve kaydeder.
// Sınır site genelinde tek kayıt: paralel testler etkilenmesin diye yalnızca varsayılan değer (10) kaydedilir.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "sinir-sifre-1234";
/** Ekran görüntüleri için klasör (isteğe bağlı) */
const SHOTS = process.env.TEKLIF_SINIRI_SHOTS_DIR;

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function verifiedUser(request: APIRequestContext, role: "CUSTOMER" | "COMPANY", fullName: string, phone: string) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role, fullName, phone, password: PASSWORD, email: `sinir${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  return headers;
}

function createAdmin() {
  const phone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: phone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Sınır Yönetici" },
  });
  return phone;
}

async function login(page: Page, phone: string, home: RegExp) {
  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(home);
}

test("sınırı dolan talep firma panelinde 'Teklif sınırı doldu' görünür, teklif verilemez", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const mobile = testInfo.project.name === "mobil";
  const adminPhone = createAdmin();
  const admin = await request.post(`${API}/auth/login`, { data: { phone: adminPhone, password: PASSWORD } });
  const adminHeaders = { Authorization: `Bearer ${(await admin.json()).accessToken}` };

  // Her proje kendi ilinde: paralel testlerin talepleri karışmasın
  const area = mobile
    ? { code: "76", name: "Iğdır", full: "tuzluca", fullName: "Tuzluca", open: "karakoyunlu", openName: "Karakoyunlu" }
    : { code: "80", name: "Osmaniye", full: "kadirli", fullName: "Kadirli", open: "duzici", openName: "Düziçi" };

  const companyPhone = `0534${uniqueDigits(7)}`;
  const companyName = `Sınır Nakliyat ${uniqueDigits(5)}`;
  const company = await verifiedUser(request, "COMPANY", "Firma Yetkilisi", companyPhone);
  const profile = await request.post(`${API}/company/profile`, {
    headers: company,
    data: { displayName: companyName, legalName: `${companyName} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: area.code, serviceCityCodes: [area.code] },
  });
  const companyId = (await profile.json()).id;
  const verify = await request.post(`${API}/admin/companies/${companyId}/verify`, {
    headers: adminHeaders,
    data: { overrideReason: "Belgeleri yüz yüze görüşmede inceledik." },
  });
  expect(verify.ok()).toBeTruthy();

  const customer = await verifiedUser(request, "CUSTOMER", "Sınır Müşteri", `0532${uniqueDigits(7)}`);
  const open = async (toDistrict: string, days: number) => {
    const created = await request.post(`${API}/requests`, {
      headers: customer,
      data: {
        fromCityCode: area.code, fromDistrict: "merkez", fromAddress: "Sınır Sok. No:1", fromFloor: 1, fromHasElevator: true,
        toCityCode: area.code, toDistrict, toAddress: "Sınır Sok. No:2", toFloor: 1, toHasElevator: true,
        homeType: "TWO_PLUS_ONE", moveDate: new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10),
      },
    });
    expect(created.ok()).toBeTruthy();
    return (await created.json()).id as string;
  };
  const fullId = await open(area.full, 10);
  await open(area.open, 12);
  seedQuotesForRequest(fullId, 10, `+90535${uniqueDigits(5)}`);

  // API de sınırı uygular
  const refused = await request.post(`${API}/company/requests/${fullId}/quotes`, {
    headers: company,
    data: { priceTry: 18000, crewSize: 3, vehicleType: "KAMYON" },
  });
  expect(refused.status()).toBe(409);
  expect((await refused.json()).message).toBe("Bu talebe en fazla 10 firma teklif verebilir; teklif sınırı doldu");

  await login(page, companyPhone, /\/firma-paneli$/);
  await page.goto("/firma-paneli/talepler");
  await expect(page.getByRole("heading", { level: 1, name: "Gelen talepler" })).toBeVisible();
  const list = mobile ? page.getByRole("list", { name: "Gelen talepler", exact: true }) : page.getByRole("table", { name: "Gelen talepler" });
  const rowOf = (district: string) => (mobile ? list.locator(":scope > li") : list.getByRole("row")).filter({ hasText: district }).first();
  const fullRow = rowOf(area.fullName);
  const openRow = rowOf(area.openName);
  await expect(fullRow.getByText("Teklif sınırı doldu", { exact: true })).toBeVisible();
  await expect(fullRow.getByRole("link", { name: "Teklif ver", exact: true })).toHaveCount(0);
  await expect(fullRow.getByRole("link", { name: "Talebi gör", exact: true })).toBeVisible();
  await expect(openRow.getByText("Yeni", { exact: true })).toBeVisible();
  await expect(openRow.getByRole("link", { name: "Teklif ver", exact: true })).toBeVisible();
  if (mobile) {
    await expect(fullRow.getByText("10 firma teklif verdi (en fazla 10)", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  } else {
    // Teklif sütununda sayının altında son gün de yazar
    await expect(fullRow.getByRole("cell", { name: /^10 \/ 10 Son gün/ })).toBeVisible();
  }
  await expectAccessible(page);
  if (SHOTS) {
    await (mobile ? list : page.locator("main")).screenshot({ path: path.join(SHOTS, `1-gelen-talepler-${testInfo.project.name}.png`) });
  }

  await fullRow.getByRole("link", { name: "Talebi gör", exact: true }).click();
  const quoteBox = page.getByRole("region", { name: "Teklif ver" });
  await expect(quoteBox.getByText("Teklif sınırı doldu.")).toBeVisible();
  await expect(quoteBox.getByText(/en fazla 10 firma\s+teklif verebilir/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Teklif(i)? gönder/ })).toHaveCount(0);
  await expect(page.getByText(/10 firma teklif verdi \(en fazla 10\)/)).toBeVisible();
  await expectAccessible(page);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `2-talep-ayrintisi-${testInfo.project.name}.png`), fullPage: true });

  // Panoda teklif düğmesi yerine aynı işaret
  await page.goto("/firma-paneli");
  const fresh = page.getByRole("table", { name: /Teklif vermediğin talepler/ });
  if (await fresh.isVisible()) {
    await expect(fresh.getByRole("row").filter({ hasText: area.fullName }).first().getByText("Teklif sınırı doldu", { exact: true })).toBeVisible();
  }
});

test("yönetici teklif sınırını 'Teklif ayarları' sayfasında görür ve kaydeder", async ({ page }, testInfo) => {
  await login(page, createAdmin(), /\/yonetim$/);
  await page.getByRole("navigation", { name: "Yönetim" }).getByRole("link", { name: "Teklif ayarları", exact: true }).first().click();
  await expect(page).toHaveURL(/\/yonetim\/teklif-ayarlari$/);
  await expect(page.getByRole("heading", { level: 1, name: "Teklif ayarları" })).toBeVisible();
  const field = page.getByRole("spinbutton", { name: /Talep başına en fazla teklif/ });
  await expect(field).toHaveValue("10");
  await expect(page.getByText("Varsayılan: 10.", { exact: false })).toBeVisible();
  await expectAccessible(page);

  // Aralık dışı değer gönderilmez
  await field.fill("0");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  expect(await field.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);

  await field.fill("10");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Kaydedildi. Bir talebe artık en fazla 10 firma teklif verebilir.");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `3-yonetim-teklif-ayarlari-${testInfo.project.name}.png`), fullPage: true });
});
