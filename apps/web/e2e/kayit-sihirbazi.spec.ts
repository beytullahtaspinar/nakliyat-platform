import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PDF_PATH, nextYear, uploadVehicle } from "./belgeler";

// Firma kayıt sihirbazı: firma adı bile girilmemiş hesap, panelde adım adım kaydını tamamlayıp onaya gönderir.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "sihirbaz-sifre-123";
const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);
/** Ekran görüntüleri yalnızca istenirse kaydedilir (SCREENSHOT_DIR) */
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
async function check(page: Page, name: string, project: string) {
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await shot(page, name, project);
}

test("firma kaydı sihirbazı: adım adım kayıt, kaldığı yerden devam, onaya gönder", async ({ page, request }, testInfo) => {
  test.setTimeout(120_000);
  const project = testInfo.project.name === "mobil" ? "mobil" : "masaustu";
  const phone = `0535${uniqueDigits(7)}`;
  const companyName = `Sihirbaz Nakliyat ${uniqueDigits(5)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Ayşe Demir", phone, password: PASSWORD },
  });
  expect(reg.ok()).toBeTruthy();
  const token = (await reg.json()).accessToken as string;

  // İlk giriş: panel yerine doğrudan 1. adım
  await page.goto("/giris");
  await page.getByLabel(/Cep telefonu/).fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/firma-paneli$/);
  await expect(page.getByRole("heading", { level: 1, name: "Firma adın" })).toBeVisible();
  await expect(page.getByText("0/6 tamamlandı")).toBeVisible();
  const steps = page.getByRole("list", { name: "Kayıt adımları" });
  await expect(steps.locator('[aria-current="step"]')).toContainText("Firma adı");
  // Firma kaydı açılmadan diğer adımlara geçilmez
  await expect(steps.getByRole("link")).toHaveCount(0);
  await check(page, "sonra-1-firma-adi", project);

  const form = page.getByRole("form", { name: "Firma adı" });
  await form.getByLabel("Firma adın").fill(companyName);
  await form.getByLabel("Ticari unvan").fill(`${companyName} Ltd. Şti.`);
  await form.getByLabel("Vergi numarası").fill(uniqueDigits(10).replace(/^0/, "1"));
  await form.getByLabel("Merkez il").selectOption({ label: "İzmir" });
  await form.getByRole("button", { name: "Kaydet ve devam et" }).click();

  // 2. adım: hizmet bölgesi, merkez il seçili ve kaldırılamaz
  await expect(page).toHaveURL(/\/firma-paneli\/kayit\/bolge$/);
  await expect(page.getByRole("heading", { level: 1, name: "Hizmet bölgen" })).toBeVisible();
  await expect(page.getByText("1/6 tamamlandı")).toBeVisible();
  const region = page.getByRole("form", { name: "Hizmet bölgesi" });
  await expect(region.getByRole("checkbox", { name: "İzmir" })).toBeDisabled();
  await region.getByRole("checkbox", { name: "Manisa" }).check();
  await expect(region.getByText("2 il seçili")).toBeVisible();
  await check(page, "sonra-2-bolge", project);
  await region.getByRole("button", { name: "Kaydet ve devam et" }).click();

  // 3. adım: tanıtım (isteğe bağlı)
  await expect(page).toHaveURL(/\/kayit\/tanitim$/);
  await expect(page.getByRole("heading", { level: 1, name: "Firmanı tanıt" })).toBeVisible();
  await expect(page.getByText("Adım 3/6 · isteğe bağlı")).toBeVisible();
  await page.getByLabel("Tanıtım yazısı").fill("2010'dan beri İzmir ve Manisa'da evden eve nakliyat yapıyoruz. Asansörlü araç ve deneyimli ekip.");
  await check(page, "sonra-3-tanitim", project);
  await page.getByRole("button", { name: "Kaydet ve devam et" }).click();

  // 4. adım: belgeler
  await expect(page).toHaveURL(/\/kayit\/belgeler$/);
  await expect(page.getByText("3/6 tamamlandı")).toBeVisible();
  await check(page, "sonra-4-belgeler", project);
  const k3 = page.getByRole("region", { name: "K3 veya L1 yetki belgesi" });
  await k3.getByLabel(/^Dosya/).setInputFiles(PDF_PATH);
  await k3.getByLabel("Geçerlilik bitişi").fill(nextYear());
  await k3.getByRole("button", { name: "Yükle" }).click();
  await expect(k3.getByText("İnceleniyor")).toBeVisible();

  // Yarıda bırakıp panele dönen firma "Kaydını tamamla" şeridini görür ve kaldığı yerden devam eder
  await page.goto("/firma-paneli");
  const strip = page.getByRole("region", { name: "Kaydını tamamla" });
  await expect(strip.getByText("3/6 tamamlandı")).toBeVisible();
  await expect(strip.getByText("Sıradaki adım: Belgelerin.")).toBeVisible();
  await check(page, "sonra-5-pano-serit", project);
  await strip.getByRole("link", { name: "Devam et" }).click();
  await expect(page).toHaveURL(/\/kayit\/belgeler$/);
  for (const name of ["Vergi levhası"]) {
    const doc = page.getByRole("region", { name });
    await doc.getByLabel(/^Dosya/).setInputFiles(PDF_PATH);
    await doc.getByRole("button", { name: "Yükle" }).click();
    await expect(doc.getByText("İnceleniyor")).toBeVisible();
  }
  await expect(page.getByRole("status").filter({ hasText: "Belgelerin yüklendi." })).toBeVisible();
  await page.getByRole("link", { name: "Devam et" }).click();

  // 5. adım: araç formu (araç akışının ayrıntısı araclar.spec.ts'te; burada API ile eklenir)
  await expect(page).toHaveURL(/\/kayit\/arac$/);
  await expect(page.getByRole("form", { name: "Araç ekle" })).toBeVisible();
  await expect(page.getByText("Adım 5/6 · isteğe bağlı")).toBeVisible();
  await check(page, "sonra-6-arac", project);
  await uploadVehicle(request, token);
  await page.reload();
  await expect(page.getByText("Aracın eklendi.")).toBeVisible();
  await page.getByRole("link", { name: "Devam et" }).click();

  // 6. adım: onaya gönder
  await expect(page).toHaveURL(/\/kayit\/onay$/);
  await expect(page.getByText("5/6 tamamlandı")).toBeVisible();
  await check(page, "sonra-7-onaya-gonder", project);
  await page.getByRole("button", { name: "Onaya gönder" }).click();
  await expect(page.getByRole("status").getByText("Başvurun inceleniyor")).toBeVisible();
  await expect(page.getByText("6/6 tamamlandı")).toBeVisible();
  await check(page, "sonra-8-inceleniyor", project);

  // Panelde şerit yerine inceleme durumu
  await page.goto("/firma-paneli");
  await expect(page.getByRole("region", { name: "Kaydını tamamla" })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Başvurun inceleniyor." })).toBeVisible();
  await shot(page, "sonra-9-pano-inceleniyor", project);
});
