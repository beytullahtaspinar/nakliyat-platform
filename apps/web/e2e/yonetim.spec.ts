import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { uploadRequiredDocuments } from "./belgeler";

// Yönetim: bekleyen firmayı inceler ve onaylar. Admin hesabı, canlıdaki gibi komut satırından açılır.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "yonetici-sifre-123";

/** Telefonda sayfa yana kaymaz: geniş tablolar kendi kutusunda kayar */
async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test("yönetici bekleyen firmayı inceler ve onaylar", async ({ page, request }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });

  // Onay bekleyen bir firma
  const companyName = `Deneme Nakliyat ${uniqueDigits(5)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Firma Yetkilisi", phone: `0534${uniqueDigits(7)}`, password: PASSWORD },
  });
  expect(reg.ok()).toBeTruthy();
  const { accessToken } = await reg.json();
  const profile = await request.post(`${API}/company/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: {
      displayName: companyName,
      legalName: `${companyName} Ltd. Şti.`,
      taxNumber: uniqueDigits(10).replace(/^0/, "1"),
      k3LicenseNumber: "K3.34.123456",
      cityCode: "34",
      serviceCityCodes: ["34"],
    },
  });
  expect(profile.ok()).toBeTruthy();
  await uploadRequiredDocuments(request, accessToken);

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);
  await expect(page.getByRole("heading", { level: 1, name: "Pano" })).toBeVisible();
  // Yönetim paneli tanıtım sitesinin menüsünü ve altbilgisini göstermez
  await expect(page.getByRole("link", { name: "Teklif al" })).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);

  // Onay bekleyen belgeler ayrı listede, firmaya göre aranır
  await page.getByRole("navigation", { name: "Yönetim" }).getByRole("link", { name: /^Belgeler/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Belgeler" })).toBeVisible();
  await page.getByRole("search").getByRole("searchbox").fill(companyName);
  await page.getByRole("search").getByRole("button", { name: "Ara", exact: true }).click();
  await expect(page.getByRole("link", { name: companyName, exact: true })).toHaveCount(2);
  await expect(page.getByText("Yeni belge")).toHaveCount(2);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);

  await page.getByRole("navigation", { name: "Yönetim" }).getByRole("link", { name: /^Firmalar/ }).click();
  // İlk ve varsayılan sekme "Tümü"
  await expect(page.getByRole("navigation", { name: "Firma durumu" }).getByRole("link", { name: "Tümü" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("search").getByRole("searchbox").fill(companyName);
  await page.getByRole("search").getByRole("button", { name: "Ara", exact: true }).click();
  await expectAccessible(page);
  // Her satırda görünür "Düzenle" düğmesi doğrudan düzenleme sayfasını açar
  await expect(page.getByRole("link", { name: `${companyName} bilgilerini düzenle`, exact: true })).toHaveAttribute(
    "href",
    /\/yonetim\/firmalar\/[\w-]+\/duzenle$/,
  );
  await page.getByRole("link", { name: companyName, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(companyName);
  await expect(page.getByText("K3.34.123456")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);

  // Bilgileri düzenle: başlıkta belirgin düğme, kimlik kartında da düğme
  await expect(page.getByRole("link", { name: "Bilgileri düzenle", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Firma bilgilerini düzenle", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Firma bilgilerini düzenle" })).toBeVisible();
  await expect(page.getByLabel("Ticari unvan")).toHaveValue(`${companyName} Ltd. Şti.`);
  await page.getByRole("link", { name: `← ${companyName}` }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(companyName);

  // Zorunlu belgeler onaylanmadan firma onaylanamaz; araç isteğe bağlı, eksik sayılmaz
  await expect(page.getByRole("button", { name: "Firmayı onayla" })).toHaveCount(0);
  await expect(page.getByText(/Onay için önce şunlar onaylanmalı/)).toContainText("K3 veya L1 yetki belgesi");
  await expect(page.getByText(/Onay için önce şunlar onaylanmalı/)).not.toContainText("araç");
  // Belgeler önce (2), araç en sonda (1)
  for (let i = 0; i < 2; i++) {
    await page.getByRole("button", { name: "Onayla", exact: true }).first().click();
    await page.getByRole("button", { name: "Evet, onayla" }).click();
    // Onay bitince belgenin onay formu kapanır; bir sonrakine ancak o zaman geçilir
    await expect(page.getByRole("button", { name: "Evet, onayla" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Onayla", exact: true })).toHaveCount(2 - i);
  }
  // Belgeler tamam: araç henüz onaylanmamışken de firma onaylanabilir
  await expect(page.getByText(/Onay için önce şunlar onaylanmalı/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Firmayı onayla" })).toBeVisible();
  await page.getByRole("button", { name: "Onayla", exact: true }).click();
  await page.getByRole("button", { name: "Evet, aynı; onayla" }).click();
  await expect(page.getByRole("button", { name: "Onayla", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Firmayı onayla" }).click();
  await page.getByRole("button", { name: "Evet, onayla" }).click();
  await expect(page.getByRole("status")).toContainText("Firma onaylandı");
  await expect(page.getByRole("heading", { name: "Karar geçmişi" })).toBeVisible();
  await expect(page.getByText("Onaylı", { exact: true }).first()).toBeVisible();
  const companyUrl = page.url();

  // Firma paneline şifresiz geçer; yönetimin diğer sayfalarında yine kendisidir
  await page.getByRole("button", { name: "Firma paneline geç" }).click();
  await expect(page).toHaveURL(/\/firma-paneli$/);
  const banner = page.getByRole("region", { name: "Yönetici görünümü" });
  await expect(banner).toContainText(`Yönetici olarak ${companyName} firmasının panelini görüntülüyorsun`);
  await expect(page.getByRole("complementary").getByText(companyName)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Pano" })).toBeVisible();
  // Firma panelindeyken de kimlik bilgilerini düzenlemeye tek tıkla gidilir
  await expect(banner.getByRole("link", { name: "Firma bilgilerini düzenle" })).toHaveAttribute("href", `${new URL(companyUrl).pathname}/duzenle`);
  await expectAccessible(page);
  await page.goto("/yonetim");
  await expect(page.getByRole("heading", { level: 1, name: "Pano" })).toBeVisible();
  await page.goto("/firma-paneli");
  await banner.getByRole("button", { name: "Yönetime dön" }).click();
  await expect(page).toHaveURL(companyUrl);
  await expect(page.getByText("Firma paneline geçildi")).toBeVisible();
  await page.goto("/firma-paneli");
  await expect(page).toHaveURL(/\/yonetim$/);
});

test("yönetici kullanıcının bilgilerini ve şifresini değiştirir", async ({ page, request, browser }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const customerPhone = `0536${uniqueDigits(7)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "CUSTOMER", fullName: "Eski Ad", phone: customerPhone, password: PASSWORD },
  });
  expect(reg.ok()).toBeTruthy();
  const { user } = await reg.json();

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);

  await page.goto(`/yonetim/kullanicilar/${user.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Eski Ad");
  await expectAccessible(page);
  await page.getByLabel("Ad soyad").fill("Yeni Ad Soyad");
  await page.getByRole("button", { name: "Kaydet" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Yeni Ad Soyad");

  await page.getByRole("button", { name: "Şifre oluştur" }).click();
  const newPassword = await page.getByLabel("Yeni şifre").inputValue();
  expect(newPassword).toHaveLength(12);
  await page.getByRole("button", { name: "Şifreyi değiştir" }).click();
  await expect(page.getByText(/Yeni şifre kaydedildi/)).toBeVisible();
  const userUrl = page.url();

  // Müşteri hesabına şifresiz geçer; görünüm yalnızca Hesabım sayfalarında geçerli
  await page.getByRole("button", { name: "Müşteri hesabına geç" }).click();
  await expect(page).toHaveURL(/\/hesabim$/);
  const banner = page.getByRole("region", { name: "Yönetici görünümü" });
  await expect(banner).toContainText("Yönetici olarak Yeni Ad Soyad adlı müşterinin hesabını görüntülüyorsun");
  await expect(page.getByRole("heading", { level: 1, name: "Merhaba Yeni" })).toBeVisible();
  await expectAccessible(page);
  await page.goto("/hesabim/bildirimler");
  await expect(banner).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Bildirim ayarları" })).toBeVisible();
  await page.goto("/yonetim");
  await expect(page.getByRole("heading", { level: 1, name: "Pano" })).toBeVisible();
  await page.goto("/hesabim");
  await banner.getByRole("button", { name: "Yönetime dön" }).click();
  await expect(page).toHaveURL(userUrl);
  await expect(page.getByText("Müşteri hesabına geçildi")).toBeVisible();
  await page.goto("/hesabim");
  await expect(page).toHaveURL(/\/yonetim$/);

  // Kullanıcı yeni şifreyle girer
  const context = await browser.newContext();
  const userPage = await context.newPage();
  await userPage.goto("/giris");
  await userPage.getByLabel("Cep telefonu").fill(customerPhone);
  await userPage.getByLabel("Şifre").fill(newPassword);
  await userPage.getByRole("button", { name: "Giriş yap" }).click();
  await expect(userPage).toHaveURL(/\/hesabim/);
  await context.close();
});

test("yönetim sayfaları girişsiz açılmaz", async ({ page }) => {
  await page.goto("/yonetim/firmalar");
  await expect(page).toHaveURL(/\/giris\?next=%2Fyonetim|\/giris\?next=\/yonetim/);
});

test("roller birbirinin ekranına girmez; açık oturumla giriş sayfası hesap değiştirtir", async ({ page, request }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const companyPhone = `0534${uniqueDigits(7)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Firma Yetkilisi", phone: companyPhone, password: PASSWORD },
  });
  expect(reg.ok()).toBeTruthy();

  // Firma numarası yöneticiye çevrilemez
  expect(() =>
    execFileSync("node", ["dist/create-admin.js"], {
      cwd: path.resolve(__dirname, "../../api"),
      env: { ...process.env, ADMIN_PHONE: companyPhone, ADMIN_PASSWORD: PASSWORD },
      stdio: "pipe",
    }),
  ).toThrow(/firma hesabına ait/);

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);

  // Yönetici oturumu açıkken firma girişi/kaydı yönetim paneline götürmez
  await page.goto("/giris");
  await expect(page.getByRole("heading", { level: 1, name: "Zaten giriş yapmışsın" })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Çıkış yap ve başka hesapla devam et" }).click();
  await expect(page).toHaveURL(/\/giris$/);
  await page.getByLabel("Cep telefonu").fill(companyPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/firma-paneli/);

  // Firma hesabı yönetim ve müşteri ekranlarını açamaz
  await page.goto("/yonetim");
  await expect(page).toHaveURL(/\/firma-paneli/);
  await page.goto("/hesabim");
  await expect(page).toHaveURL(/\/firma-paneli/);
  const api = await request.get(`${API}/admin/summary`, {
    headers: { Authorization: `Bearer ${(await reg.json()).accessToken}` },
  });
  expect(api.status()).toBe(403);
});

test("yönetici müşteri ve firma hesabı açar", async ({ page, request }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);

  // Müşteri
  const customerPhone = `0536${uniqueDigits(7)}`;
  const customerName = `Destek Müşterisi ${uniqueDigits(5)}`;
  await page.goto("/yonetim/kullanicilar");
  await page.getByRole("link", { name: "Müşteri ekle" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Müşteri ekle" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await page.getByLabel("Ad soyad").fill(customerName);
  await page.getByLabel("Cep telefonu").fill(customerPhone);
  await page.getByLabel(/^E-posta/).fill(`musteri${uniqueDigits(8)}@ornek.com`);
  await page.getByRole("button", { name: "Şifre oluştur" }).click();
  await expect(page.getByLabel("Şifre", { exact: false })).not.toHaveValue("");
  await page.getByLabel("Şifre", { exact: false }).fill(PASSWORD);
  await page.getByRole("button", { name: "Müşteri hesabını aç" }).click();
  await expect(page).toHaveURL(/\/yonetim\/kullanicilar\/[^/?]+\?yeni=1$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(customerName);
  await expect(page.getByText("Müşteri hesabı açıldı.")).toBeVisible();
  await expect(page.getByText("Hesap yönetimden açıldı")).toBeVisible();
  const customerLogin = await request.post(`${API}/auth/login`, { data: { phone: customerPhone, password: PASSWORD } });
  expect(customerLogin.ok()).toBeTruthy();
  expect((await customerLogin.json()).user).toMatchObject({ role: "CUSTOMER", verified: true });

  // Aynı numarayla ikinci hesap açılmaz; yazılanlar kaybolmaz
  await page.goto("/yonetim/kullanicilar/yeni");
  await page.getByLabel("Ad soyad").fill("İkinci Hesap");
  await page.getByLabel("Cep telefonu").fill(customerPhone);
  await page.getByLabel(/^E-posta/).fill(`ikinci${uniqueDigits(8)}@ornek.com`);
  await page.getByLabel("Şifre", { exact: false }).fill(PASSWORD);
  await page.getByRole("button", { name: "Müşteri hesabını aç" }).click();
  await expect(page.getByText("Bu telefon numarasıyla kayıtlı bir hesap var")).toBeVisible();
  await expect(page.getByLabel("Ad soyad")).toHaveValue("İkinci Hesap");

  // Firma
  const companyName = `Panelden Nakliyat ${uniqueDigits(5)}`;
  await page.goto("/yonetim/firmalar");
  await page.getByRole("link", { name: "Firma ekle" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Firma ekle" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await page.getByLabel("Yetkilinin adı soyadı").fill("Firma Yetkilisi");
  await page.getByLabel("Cep telefonu").fill(`0534${uniqueDigits(7)}`);
  await page.getByLabel(/^E-posta/).fill(`firma${uniqueDigits(8)}@ornek.com`);
  await page.getByLabel("Şifre", { exact: false }).fill(PASSWORD);
  await page.getByLabel("Görünen ad").fill(companyName);
  await page.getByLabel("Ticari unvan").fill(`${companyName} Ltd. Şti.`);
  await page.getByLabel("Vergi numarası").fill(uniqueDigits(10).replace(/^0/, "1"));
  await page.getByLabel("Merkez il").selectOption({ label: "İzmir" });
  await page.getByRole("button", { name: "Firmayı kaydet" }).click();
  await expect(page).toHaveURL(/\/yonetim\/firmalar\/[^/?]+\?yeni=1$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(companyName);
  await expect(page.getByText("Firma açıldı ve onay bekliyor.")).toBeVisible();
  await expect(page.getByText("Firma yönetimden açıldı")).toBeVisible();
  await expectAccessible(page);
});

test("yönetici hesabı siler", async ({ page, request }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const customerPhone = `0536${uniqueDigits(7)}`;
  const customerName = `Silinecek Müşteri ${uniqueDigits(5)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "CUSTOMER", fullName: customerName, phone: customerPhone, password: PASSWORD },
  });
  expect(reg.ok()).toBeTruthy();
  const { user } = await reg.json();

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);

  await page.goto(`/yonetim/kullanicilar/${user.id}`);
  await page.getByRole("button", { name: "Hesabı sil" }).click();
  await expect(page.getByText("kalıcı olarak silinecek")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Evet, kalıcı olarak sil" }).click();
  await expect(page).toHaveURL(/\/yonetim\/kullanicilar\?silindi=1/);
  await expect(page.getByRole("status")).toHaveText("Hesap silindi.");
  await expect(page.getByRole("link", { name: customerName })).toHaveCount(0);

  const login = await request.post(`${API}/auth/login`, { data: { phone: customerPhone, password: PASSWORD } });
  expect(login.status()).toBe(401);
});

test("yönetici dönem seçerek istatistikleri görür", async ({ page }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);

  await page.getByRole("navigation", { name: "Yönetim" }).getByRole("link", { name: "İstatistikler" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "İstatistikler" })).toBeVisible();
  const periods = page.getByRole("navigation", { name: "Dönem" });
  await expect(periods.getByRole("link", { name: "Son 30 gün" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Dönüşüm hunisi" })).toBeVisible();
  // Telefonda sayfa yana kaymaz (yatay kayan yönetim menüsü dahil)
  await expectNoHorizontalScroll(page);
  await expect(page.getByRole("img", { name: /^Yeni talep: 30 günde toplam/ })).toBeVisible();
  await expectAccessible(page);

  await periods.getByRole("link", { name: "Son 7 gün" }).click();
  await expect(page).toHaveURL(/donem=7/);
  await expect(page.getByRole("img", { name: /^Verilen teklif: 7 günde toplam/ })).toBeVisible();
  await page.getByText("Günlük sayıları tablo olarak göster").click();
  await expect(page.getByRole("row")).not.toHaveCount(0);
  await expectAccessible(page);
});

test("yönetici zorunlu belgesi eksik firmayı gerekçe yazarak onaylar", async ({ page, request }) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Firma Yetkilisi", phone: `0534${uniqueDigits(7)}`, password: PASSWORD },
  });
  const { accessToken } = await reg.json();
  const companyName = `Eksik Belgeli ${uniqueDigits(5)}`;
  const profile = await request.post(`${API}/company/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: {
      displayName: companyName,
      legalName: `${companyName} Ltd. Şti.`,
      taxNumber: uniqueDigits(10).replace(/^0/, "1"),
      cityCode: "34",
      serviceCityCodes: ["34"],
    },
  });
  expect(profile.ok()).toBeTruthy();
  const { id } = await profile.json();

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);
  await page.goto(`/yonetim/firmalar/${id}`);

  await expect(page.getByRole("button", { name: "Firmayı onayla" })).toHaveCount(0);
  await expect(page.getByText(/Onay için önce şunlar onaylanmalı/)).toContainText("K3 veya L1 yetki belgesi");
  await page.getByRole("button", { name: "Eksiklere rağmen onayla" }).click();
  await page.getByLabel("Eksiklere rağmen onay gerekçesi").fill("Belgeleri e-postayla gönderdi, bu hafta yükleyecek.");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Yine de onayla" }).click();
  await expect(page.getByRole("status")).toContainText("Firma onaylandı");
  // Karar geçmişinde eksikler ve gerekçe görünür; gerekçe firmaya gösterilmez
  await expect(page.getByText("(eksiklere rağmen)")).toBeVisible();
  await expect(page.getByText(/Eksikler: K3 veya L1 yetki belgesi, Vergi levhası/)).toBeVisible();
  await expect(page.getByText("Gerekçe: Belgeleri e-postayla gönderdi, bu hafta yükleyecek.")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  const own = await request.get(`${API}/company/profile`, { headers: { Authorization: `Bearer ${accessToken}` } });
  expect(await own.json()).toMatchObject({ verificationStatus: "VERIFIED", verificationNote: null });
});

test("yönetim menüsü gruplu; geniş ekranda gruplar kapanır ve hatırlanır", async ({ page }, testInfo) => {
  const adminPhone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: adminPhone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Test Yönetici" },
  });
  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(adminPhone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);
  const nav = page.getByRole("navigation", { name: "Yönetim" });
  await expect(nav.getByRole("link", { name: "Arama motorları" })).toBeVisible();
  await expectAccessible(page);
  if (testInfo.project.name === "mobil") return; // Telefonda şerit: gruplar ayraç olarak görünür, kapanmaz

  const group = nav.getByRole("button", { name: "İçerik ve SEO" });
  await expect(group).toHaveAttribute("aria-expanded", "true");
  await group.click();
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "Blog" })).toBeHidden();
  await page.reload();
  await expect(nav.getByRole("link", { name: "Blog" })).toBeHidden();
  // Seçili sayfanın grubu hep açık
  await page.goto("/yonetim/blog");
  await expect(nav.getByRole("link", { name: "Blog" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "İçerik ve SEO" })).toBeDisabled();
  await page.goto("/yonetim");
  await nav.getByRole("button", { name: "İçerik ve SEO" }).click();
  await expect(nav.getByRole("link", { name: "Blog" })).toBeVisible();
  await expectAccessible(page);
});
