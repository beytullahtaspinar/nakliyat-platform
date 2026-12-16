import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { requestExpiredDaysAgo } from "./db";
import { TEST_CODE } from "./dogrulama";

// Teklif seçmeden taşınma tarihi geçen müşteriye "Taşındın mı? Hangi firmayla?" (docs/talep-suresi-ve-takip.md):
// tek dokunuşla yanıt, "platformdaki bir firmayla" yanıtında isteğe bağlı firma, yönetim istatistiği.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "tasinma-soru-1234";
/** Ekran görüntüleri için klasör (isteğe bağlı) */
const SHOTS = process.env.TASINMA_SORUSU_SHOTS_DIR;

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function verifiedUser(request: APIRequestContext, role: "CUSTOMER" | "COMPANY", fullName: string, phone: string) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role, fullName, phone, password: PASSWORD, email: `soru${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const { accessToken } = await reg.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  return headers;
}

async function login(page: Page, phone: string) {
  await page.context().clearCookies();
  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

test("teklif seçmeden taşınma günü geçen müşteri tek dokunuşla nasıl taşındığını söyler, yönetim görür", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Soru Yönetici" },
  });
  const admin = await request.post(`${API}/auth/login`, { data: { phone: adminPhone, password: PASSWORD } });
  const adminHeaders = { Authorization: `Bearer ${(await admin.json()).accessToken}` };

  const companies: { name: string; headers: Record<string, string> }[] = [];
  for (const base of ["DIŞARIDA NAKLİYAT", "YAN NAKLİYAT"]) {
    const name = `${base} ${uniqueDigits(4)}`;
    const headers = await verifiedUser(request, "COMPANY", "Firma Yetkilisi", `0534${uniqueDigits(7)}`);
    const profile = await request.post(`${API}/company/profile`, {
      headers,
      data: { displayName: name, legalName: `${name} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "34", serviceCityCodes: ["34"] },
    });
    const verify = await request.post(`${API}/admin/companies/${(await profile.json()).id}/verify`, {
      headers: adminHeaders,
      data: { overrideReason: "Belgeleri yüz yüze görüşmede inceledik." },
    });
    expect(verify.ok()).toBeTruthy();
    companies.push({ name, headers });
  }

  const customerPhone = `0532${uniqueDigits(7)}`;
  const customer = await verifiedUser(request, "CUSTOMER", "Zeynep Seçmeyen", customerPhone);
  const created = await request.post(`${API}/requests`, {
    headers: customer,
    data: {
      fromCityCode: "34", fromDistrict: "kadikoy", fromFloor: 1, fromHasElevator: false,
      toCityCode: "34", toDistrict: "uskudar", toFloor: 2, toHasElevator: true,
      homeType: "TWO_PLUS_ONE", moveDate: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10), isDateFlexible: true,
    },
  });
  const requestId = (await created.json()).id;
  for (const [i, c] of companies.entries()) {
    const quote = await request.post(`${API}/company/requests/${requestId}/quotes`, {
      headers: c.headers,
      data: { priceTry: 16000 + i * 2000, crewSize: 3, vehicleType: "KAMYONET" },
    });
    expect(quote.ok()).toBeTruthy();
  }

  // Taşınma günü gelmeden soru yok
  await login(page, customerPhone);
  await page.goto(`/hesabim/talepler/${requestId}`);
  await expect(page.getByRole("heading", { name: "Teklifler" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Taşındın mı? Hangi firmayla?" })).toHaveCount(0);

  // Esnek tarih dahil süre geçti, talep "Süresi doldu"
  requestExpiredDaysAgo(requestId, 4);
  await page.reload();
  const card = page.locator("#tasinma-sorusu");
  await expect(card.getByRole("heading", { name: "Taşındın mı? Hangi firmayla?" })).toBeVisible();
  await expect(page.getByText("Süresi doldu").first()).toBeVisible();
  if (SHOTS) await card.screenshot({ path: path.join(SHOTS, `1-musteri-soru-${testInfo.project.name}.png`) });
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `1-musteri-talep-sayfasi-${testInfo.project.name}.png`), fullPage: true });
  await expectAccessible(page);

  // Tek dokunuş: platformdaki bir firmayla → isteğe bağlı firma seçimi
  await card.getByRole("button", { name: /Platformdaki bir firmayla/ }).click();
  await expect(card.getByText("Hangi firmayla taşındın? (isteğe bağlı)")).toBeVisible();
  if (SHOTS) await card.screenshot({ path: path.join(SHOTS, `2-musteri-firma-sec-${testInfo.project.name}.png`) });
  await card.getByRole("button", { name: companies[1]!.name }).click();
  await expect(card.getByText(`(${companies[1]!.name})`)).toBeVisible();
  await expect(card.getByText("Hangi firmayla taşındın?")).toHaveCount(0);
  if (SHOTS) await card.screenshot({ path: path.join(SHOTS, `3-musteri-yanitlandi-${testInfo.project.name}.png`) });
  await expectAccessible(page);

  // Yanıt değiştirilebilir
  await card.getByRole("button", { name: "Yanıtı değiştir" }).click();
  await expect(card.getByRole("button", { name: /Platformdaki bir firmayla/ })).toHaveAttribute("aria-pressed", "true");

  // Yönetim: talep ayrıntısında yanıt, istatistikte dağılım ve firma
  const adminPage = await page.context().newPage();
  await login(adminPage, adminPhone);
  await adminPage.goto(`/yonetim/talepler/${requestId}`);
  await expect(adminPage.getByText(`Platformdaki bir firmayla · ${companies[1]!.name}`)).toBeVisible();
  await adminPage.goto("/yonetim/istatistikler?donem=7");
  const section = adminPage.locator("section").filter({ has: adminPage.getByRole("heading", { name: "Teklif seçmeyenler nasıl taşındı?" }) });
  await expect(section.getByText("Platform dışı anlaşma oranı")).toBeVisible();
  await expect(section.getByRole("link", { name: companies[1]!.name })).toBeVisible();
  if (SHOTS) await section.screenshot({ path: path.join(SHOTS, `4-yonetim-istatistik-${testInfo.project.name}.png`) });
  await expectAccessible(adminPage);
});
