import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_CODE } from "./dogrulama";

// Teklifle açılan iletişim (kullanıcı kararı 2026-12-16): firma talebe teklif verince müşteri firmanın yetkili adını
// ve telefonunu, firma da müşterinin adını ve telefonunu görür; açık adres yine kabulden sonra açılır.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "iletisim-sifre-1234";
/** Ekran görüntüleri için klasör (isteğe bağlı) */
const SHOTS = process.env.ILETISIM_SHOTS_DIR;

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);
/** "05321234567" → "0532 123 45 67" (sitedeki yazım) */
const spaced = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7, 9)} ${p.slice(9)}`;

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function verifiedUser(request: APIRequestContext, role: "CUSTOMER" | "COMPANY", fullName: string, phone: string) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role, fullName, phone, password: PASSWORD, email: `iletisim${phone}@test.local`, termsVersion: "2026-10-01" },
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

test("teklif verilince müşteri ve firma birbirinin telefonunu görür, adres gizli kalır", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "İletişim Yönetici" },
  });
  const admin = await request.post(`${API}/auth/login`, { data: { phone: adminPhone, password: PASSWORD } });
  const adminHeaders = { Authorization: `Bearer ${(await admin.json()).accessToken}` };

  const companyName = `ARA TAŞIMACILIK ${uniqueDigits(4)}`;
  const companyPhone = `0534${uniqueDigits(7)}`;
  const company = await verifiedUser(request, "COMPANY", "Kemal Yetkili", companyPhone);
  const profile = await request.post(`${API}/company/profile`, {
    headers: company,
    data: { displayName: companyName, legalName: `${companyName} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "34", serviceCityCodes: ["34"] },
  });
  const companyId = (await profile.json()).id;
  const verify = await request.post(`${API}/admin/companies/${companyId}/verify`, {
    headers: adminHeaders,
    data: { overrideReason: "Belgeleri yüz yüze görüşmede inceledik." },
  });
  expect(verify.ok()).toBeTruthy();

  const customerPhone = `0532${uniqueDigits(7)}`;
  const customer = await verifiedUser(request, "CUSTOMER", "Ayşe Taşınan", customerPhone);
  const created = await request.post(`${API}/requests`, {
    headers: customer,
    data: {
      fromCityCode: "34", fromDistrict: "kadikoy", fromAddress: "Gizli Sok. No:7", fromFloor: 1, fromHasElevator: false,
      toCityCode: "34", toDistrict: "uskudar", toAddress: "Gizli Sok. No:8", toFloor: 2, toHasElevator: true,
      homeType: "TWO_PLUS_ONE", moveDate: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
    },
  });
  expect(created.ok()).toBeTruthy();
  const requestId = (await created.json()).id;

  // Teklif vermeden önce firma müşteriyi görmez
  await login(page, companyPhone);
  await page.goto(`/firma-paneli/talepler/${requestId}`);
  await expect(page.getByText("Teklif verdiğinde müşterinin adı ve telefonu açılır")).toBeVisible();
  await expect(page.getByText(spaced(customerPhone))).toHaveCount(0);

  const quote = await request.post(`${API}/company/requests/${requestId}/quotes`, {
    headers: company,
    data: { priceTry: 18000, crewSize: 3, vehicleType: "KAMYONET" },
  });
  expect(quote.ok()).toBeTruthy();

  // Firma: talep ayrıntısında müşteri adı, telefonu ve Ara düğmesi; açık adres yok
  await page.reload();
  const contact = page.locator("#musteri-iletisim");
  await expect(contact.getByText("Ayşe Taşınan")).toBeVisible();
  await expect(contact.getByRole("link", { name: spaced(customerPhone) })).toHaveAttribute("href", `tel:+90${customerPhone.slice(1)}`);
  await expect(contact.getByRole("link", { name: "Ayşe Taşınan adlı kişiyi ara" })).toBeVisible();
  await expect(page.getByText("Gizli Sok.")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `firma-talep-${testInfo.project.name}.png`), fullPage: true });
  await expectAccessible(page);

  // Firma: Tekliflerim listesinde müşteri sütunu
  await page.goto("/firma-paneli/teklifler");
  await expect(page.getByRole("link", { name: spaced(customerPhone) })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `firma-tekliflerim-${testInfo.project.name}.png`), fullPage: true });

  // Müşteri: teklif kartında firma yetkilisi ve telefonu
  await login(page, customerPhone);
  await page.goto(`/hesabim/talepler/${requestId}`);
  const card = page.locator("#teklifler li").filter({ hasText: companyName });
  await expect(card.getByText("Kemal Yetkili")).toBeVisible();
  await expect(card.getByRole("link", { name: spaced(companyPhone) })).toHaveAttribute("href", `tel:+90${companyPhone.slice(1)}`);
  await expect(card.getByRole("link", { name: "Kemal Yetkili adlı kişiyi ara" })).toBeVisible();
  if (SHOTS) await page.locator("#teklifler").screenshot({ path: path.join(SHOTS, `musteri-teklif-${testInfo.project.name}.png`) });
  await expectAccessible(page);

  // "Ara" basışı istatistiğe yazılır (tel: bağlantısı tarayıcıda açılmaz, kayıt yine gider)
  const recorded = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(`/hesabim/talepler/${requestId}`));
  await card.getByRole("link", { name: "Kemal Yetkili adlı kişiyi ara" }).click();
  await recorded;
  await expect
    .poll(async () => {
      const res = await request.get(`${API}/admin/stats?days=7`, { headers: adminHeaders });
      return (await res.json()).calls.current.byCustomer;
    })
    .toBeGreaterThan(0);

  // tel: bağlantısına basılan sekme yarım kalmış gezinmede kalabilir; yönetim yeni sekmede açılır
  const adminPage = await page.context().newPage();
  await login(adminPage, adminPhone);
  await adminPage.goto("/yonetim/istatistikler?donem=7");
  const calls = adminPage.locator("section").filter({ has: adminPage.getByRole("heading", { name: "Telefonla arama" }) });
  await expect(calls.getByText("Müşteri firmayı aradı")).toBeVisible();
  if (SHOTS) await calls.screenshot({ path: path.join(SHOTS, `yonetim-aramalar-${testInfo.project.name}.png`) });
  await expectAccessible(adminPage);
});
