import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_CODE } from "./dogrulama";

// E-postasını doğrulamamış (onaylı) firma: panelin üstünde gözden kaçmayan turuncu kart çıkar, "Şimdi doğrula"
// kodu sayfadan ayrılmadan pencerede ister. Teklif formunda düğme "Doğrula ve teklif ver" olur; kod girilince
// teklif yazılanlar kaybolmadan kendiliğinden gönderilir.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "dogrula-sifre-1234";
/** Ekran görüntüleri için klasör (isteğe bağlı) */
const SHOTS = process.env.HESAP_DOGRULAMA_SHOTS_DIR;

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function register(request: APIRequestContext, role: "CUSTOMER" | "COMPANY", fullName: string, phone: string, verify: boolean) {
  const reg = await request.post(`${API}/auth/register`, {
    data: { role, fullName, phone, password: PASSWORD, email: `dogrula${phone}@test.local`, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  if (verify) expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  return headers;
}

function createAdmin() {
  const phone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: phone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Doğrulama Yönetici" },
  });
  return phone;
}

test("doğrulanmamış firma kartı görür, teklifini pencerede kodu girerek gönderir", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const mobile = testInfo.project.name === "mobil";
  // Her proje kendi ilinde: paralel testlerin talepleri karışmasın
  const area = mobile ? { code: "73", from: "cizre", to: "idil" } : { code: "81", from: "akcakoca", to: "golyaka" };

  const admin = await request.post(`${API}/auth/login`, { data: { phone: createAdmin(), password: PASSWORD } });
  const adminHeaders = { Authorization: `Bearer ${(await admin.json()).accessToken}` };

  const companyPhone = `0534${uniqueDigits(7)}`;
  const companyName = `Doğrula Nakliyat ${uniqueDigits(5)}`;
  const company = await register(request, "COMPANY", "Firma Yetkilisi", companyPhone, false);
  const profile = await request.post(`${API}/company/profile`, {
    headers: company,
    data: { displayName: companyName, legalName: `${companyName} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: area.code, serviceCityCodes: [area.code] },
  });
  expect(profile.ok()).toBeTruthy();
  const verify = await request.post(`${API}/admin/companies/${(await profile.json()).id}/verify`, {
    headers: adminHeaders,
    data: { overrideReason: "Belgeleri yüz yüze görüşmede inceledik." },
  });
  expect(verify.ok()).toBeTruthy();

  const customer = await register(request, "CUSTOMER", "Doğrula Müşteri", `0532${uniqueDigits(7)}`, true);
  const created = await request.post(`${API}/requests`, {
    headers: customer,
    data: {
      fromCityCode: area.code, fromDistrict: area.from, fromAddress: "Doğrula Sok. No:1", fromFloor: 1, fromHasElevator: true,
      toCityCode: area.code, toDistrict: area.to, toAddress: "Doğrula Sok. No:2", toFloor: 1, toHasElevator: true,
      homeType: "TWO_PLUS_ONE", moveDate: new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10),
    },
  });
  expect(created.ok()).toBeTruthy();
  const requestId = (await created.json()).id as string;

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(companyPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/firma-paneli$/);

  // Panelin en üstünde belirgin kart
  const banner = page.getByRole("region", { name: "Teklif vermek için önce hesabını doğrula" });
  await expect(banner).toBeVisible();
  // Kayıtta kod zaten gönderildi: kart bunu söyler, pencere doğrudan kod alanıyla açılır
  await expect(banner.getByText(`dogrula${companyPhone}@test.local adresine 6 haneli bir kod gönderdik, kodu bu sayfada girersin`, { exact: false })).toBeVisible();
  await expectAccessible(page);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `1-pano-kart-${testInfo.project.name}.png`) });

  // "Şimdi doğrula" kodu sayfadan ayrılmadan pencerede ister
  await banner.getByRole("button", { name: "Şimdi doğrula" }).click();
  const dialog = page.getByRole("dialog", { name: "Hesabını doğrula" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Doğrulama kodu")).toBeVisible();
  await expect(page).toHaveURL(/\/firma-paneli$/);
  await expectAccessible(page);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `2-dogrulama-penceresi-${testInfo.project.name}.png`) });
  await dialog.getByRole("button", { name: "Kapat" }).click();
  await expect(dialog).toBeHidden();

  // Teklif formu: düğme "Doğrula ve teklif ver"; yazılanlar kaybolmaz
  await page.goto(`/firma-paneli/talepler/${requestId}`);
  await expect(page.getByTestId("quote-verify-hint")).toBeVisible();
  await page.getByLabel("Toplam fiyat (TL, KDV dahil)").fill("17500");
  await page.getByLabel("Araç").selectOption("KAMYON");
  const submit = page.getByRole("button", { name: "Doğrula ve teklif ver" });
  await submit.click();
  const quoteDialog = page.getByRole("dialog", { name: "Teklifin gitmeden önce hesabını doğrula" });
  await expect(quoteDialog).toBeVisible();
  await expect(quoteDialog.getByText(`dogrula${companyPhone}@test.local adresine 6 haneli bir kod gönderdik`, { exact: false })).toBeVisible();
  // Hatalı kod pencerede uyarı verir, teklif gitmez
  await quoteDialog.getByLabel("Doğrulama kodu").fill("000000");
  await expect(quoteDialog.getByText(/Kod hatalı/)).toBeVisible();
  await expect(quoteDialog.getByLabel("Doğrulama kodu")).toBeVisible();
  await expectAccessible(page);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `3-teklifte-kod-${testInfo.project.name}.png`) });

  await quoteDialog.getByLabel("Doğrulama kodu").fill(TEST_CODE);
  await expect(quoteDialog).toBeHidden();
  await expect(page.getByText("Teklifin müşteriye gönderildi.")).toBeVisible();
  await expect(page.getByTestId("verify-banner")).toHaveCount(0);
  await expect(page.getByLabel("Toplam fiyat (TL, KDV dahil)")).toHaveValue("17500");
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `4-teklif-gonderildi-${testInfo.project.name}.png`) });

  // API'de de teklif var
  const detail = await request.get(`${API}/company/requests/${requestId}`, { headers: company });
  expect((await detail.json()).myQuote?.priceTry).toBeTruthy();
});
