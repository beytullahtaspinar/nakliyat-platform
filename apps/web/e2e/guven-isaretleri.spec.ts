import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_CODE } from "./dogrulama";

// Yeni firmada güven işaretleri: yorumu olmayan, belgesi sisteme yüklenmeden yönetimin elle onayladığı
// Uşak merkezli firma İstanbul talebine teklif verir. Müşteri "Henüz yorum yok" yerine "Yeni firma",
// "Uşak merkezli · İstanbul'a hizmet veriyor", tam belge listesi ve platform güvencesini görür.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "guven-sifre-1234";
/** Önce/sonra ekran görüntüleri için klasör (isteğe bağlı) */
const SHOTS = process.env.GUVEN_SHOTS_DIR;

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function verifiedUser(request: APIRequestContext, role: "CUSTOMER" | "COMPANY", fullName: string, phone: string) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role, fullName, phone, password: PASSWORD, email: `guven${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const { accessToken } = await reg.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  return headers;
}

test("elle onaylanan yeni firma teklif kartında güven işaretleriyle görünür", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Güven Yönetici" },
  });
  const admin = await request.post(`${API}/auth/login`, { data: { phone: adminPhone, password: PASSWORD } });
  const adminHeaders = { Authorization: `Bearer ${(await admin.json()).accessToken}` };

  const companyName = `NOVA TAŞIMACILIK ${uniqueDigits(4)}`;
  const company = await verifiedUser(request, "COMPANY", "Firma Yetkilisi", `0534${uniqueDigits(7)}`);
  const profile = await request.post(`${API}/company/profile`, {
    headers: company,
    data: { displayName: companyName, legalName: `${companyName} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "64", serviceCityCodes: ["64", "34"] },
  });
  const companyId = (await profile.json()).id;
  // Belge yüklenmeden, gerekçeyle elle onay
  const verify = await request.post(`${API}/admin/companies/${companyId}/verify`, {
    headers: adminHeaders,
    data: { overrideReason: "Belgeleri yüz yüze görüşmede inceledik." },
  });
  expect(verify.ok()).toBeTruthy();

  const customerPhone = `0532${uniqueDigits(7)}`;
  const customer = await verifiedUser(request, "CUSTOMER", "Güven Müşteri", customerPhone);
  const created = await request.post(`${API}/requests`, {
    headers: customer,
    data: {
      fromCityCode: "34", fromDistrict: "kadikoy", fromAddress: "Güven Sok. No:1", fromFloor: 1, fromHasElevator: false,
      toCityCode: "34", toDistrict: "uskudar", toAddress: "Güven Sok. No:2", toFloor: 2, toHasElevator: true,
      homeType: "TWO_PLUS_ONE", moveDate: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
    },
  });
  expect(created.ok()).toBeTruthy();
  const requestId = (await created.json()).id;
  const quote = await request.post(`${API}/company/requests/${requestId}/quotes`, {
    headers: company,
    data: { priceTry: 24000, crewSize: 2, vehicleType: "KAMYONET", includesAssembly: true },
  });
  expect(quote.ok()).toBeTruthy();

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(customerPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/hesabim$/);
  await page.goto(`/hesabim/talepler/${requestId}`);
  await expect(page.getByText(companyName)).toBeVisible();

  if (SHOTS) {
    await page.locator("#teklifler").screenshot({ path: path.join(SHOTS, `teklif-karti-${testInfo.project.name}.png`) });
  }

  const card = page.locator("#teklifler li").filter({ hasText: companyName });
  await expect(card.getByText("Uşak merkezli · İstanbul'a hizmet veriyor")).toBeVisible();
  await expect(card.getByText("Yeni firma", { exact: true })).toBeVisible();
  await expect(card.getByText(/ayından beri platformda$/)).toBeVisible();
  await expect(card.getByText("Henüz yorum yok")).toHaveCount(0);
  await expect(card.getByRole("list", { name: "Firma rozetleri" }).getByText("Belgeleri onaylı")).toBeVisible();
  const approved = card.getByRole("list", { name: "Ekibimizce onaylananlar" });
  await expect(approved.getByText("K3/L1 yetki belgesi", { exact: true })).toBeVisible();
  await expect(approved.getByText("Vergi levhası", { exact: true })).toBeVisible();
  // Ticaret sicil artık zorunlu değil
  await expect(approved.getByText("Ticaret sicil kaydı", { exact: true })).toHaveCount(0);
  // Araç onaylanmadığı için araç sayısı yazmaz
  await expect(approved.getByText(/onaylı araç/)).toHaveCount(0);
  await expect(page.getByText("Teklif veren her firmanın belgeleri ekibimizce incelenip onaylandı.")).toBeVisible();
  await expectAccessible(page);
});
