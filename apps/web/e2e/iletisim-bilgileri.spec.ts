import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ageVerificationCodes } from "./db";
import { TEST_CODE } from "./dogrulama";

// Firma profilinde e-posta ve telefon: görünür; e-posta yeni adrese gelen kodla değişir, o zamana kadar eskisi geçerli.
// Playwright API'sinde SMS sağlayıcısı yok (canlıdaki gibi): telefon değişikliği kapalı, destek yolu gösterilir.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "iletisim-sifre-123";
const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);
const shot = async (page: Page, name: string, project: string) => {
  if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${name}-${project}.png`, fullPage: true });
};
async function check(page: Page, name: string, project: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  await shot(page, name, project);
}

test("firma profili: e-posta ve telefon görünür, e-posta kodla değişir", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  const project = testInfo.project.name === "mobil" ? "mobil" : "masaustu";
  const phone = `0535${uniqueDigits(7)}`;
  const oldEmail = `firma${phone}@test.local`;
  const newEmail = `yeni${phone}@test.local`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Zeynep Ak", phone, email: oldEmail, password: PASSWORD },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  expect((await request.post(`${API}/auth/verification/email/confirm`, { headers, data: { code: TEST_CODE } })).ok()).toBeTruthy();
  const name = `İletişim Nakliyat ${uniqueDigits(5)}`;
  const profile = await request.post(`${API}/company/profile`, {
    headers,
    data: { displayName: name, legalName: `${name} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "06", serviceCityCodes: ["06"] },
  });
  expect(profile.ok()).toBeTruthy();

  await page.goto("/giris");
  await page.getByLabel(/Cep telefonu/).fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/firma-paneli$/);
  await page.goto("/firma-paneli/profil");

  const contact = page.getByRole("region", { name: "İletişim bilgileri" });
  await expect(contact.getByText(oldEmail)).toBeVisible();
  await expect(contact.getByText("Doğrulandı")).toBeVisible();
  await expect(contact.getByText(phone.replace(/^(\d{4})(\d{3})(\d{2})(\d{2})$/, "$1 $2 $3 $4"))).toBeVisible();
  // SMS doğrulaması yokken telefon değişikliği kapalı, destek yolu yazılı
  await expect(contact.getByText(/SMS doğrulaması açıldığında numaranı buradan kendin değiştirip/)).toBeVisible();
  await expect(contact.getByRole("button", { name: "Değiştir" })).toHaveCount(1);
  await check(page, "sonra-1-firma-profili-iletisim", project);

  ageVerificationCodes(`+90${phone.slice(1)}`);
  await contact.getByRole("button", { name: "Değiştir" }).click();
  const form = contact.getByRole("form", { name: "Yeni e-posta adresi" });
  await form.getByLabel("Yeni e-posta adresin").fill(newEmail);
  await form.getByRole("button", { name: "Kod gönder" }).click();
  await expect(contact.getByText(/için 6 haneli kodu gönderdik/)).toBeVisible();
  await expect(contact.getByText(`Kodu girene kadar ${oldEmail} geçerli kalır.`)).toBeVisible();
  // Kod onaylanmadan hesap eski adreste
  await page.reload();
  await expect(contact.getByText(oldEmail).first()).toBeVisible();
  await expect(contact.getByText(newEmail)).toBeVisible();
  await check(page, "sonra-2-eposta-kod-bekliyor", project);

  // 6 hane girilince form kendiliğinden gönderilir
  await contact.getByLabel("Doğrulama kodu").fill(TEST_CODE);
  await expect(contact.getByRole("status").filter({ hasText: `E-posta adresin ${newEmail} olarak güncellendi` })).toBeVisible();
  await expect(contact.getByText(oldEmail)).toHaveCount(0);
  await check(page, "sonra-3-eposta-degisti", project);

  // Bildirim ayarlarında doğrulanmış adres yalnızca gösterilir, değişiklik profile yönlendirir
  await page.goto("/firma-paneli/bildirimler");
  await expect(page.getByText(newEmail)).toBeVisible();
  await expect(page.getByRole("link", { name: "Adresi değiştir" })).toHaveAttribute("href", "/firma-paneli/profil#iletisim");
});
