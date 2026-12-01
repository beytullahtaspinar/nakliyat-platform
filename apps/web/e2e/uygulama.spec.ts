import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Telefona kurulum (manifest, servis işçisi) ve bu cihazda anlık bildirimi açma/kapama.
const API = `http://localhost:${process.env.API_PORT ?? 4000}/v1`;
const PASSWORD = "uygulama-sifre-123";
const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

test("uygulama bildirimi ve simgeler sunulur", async ({ request }) => {
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.ok()).toBeTruthy();
  const body = await manifest.json();
  expect(body).toMatchObject({ short_name: "Nakliyat", start_url: "/uygulama", display: "standalone", lang: "tr" });
  for (const icon of body.icons) expect((await request.get(icon.src)).ok()).toBeTruthy();

  const sw = await request.get("/sw.js");
  expect(sw.ok()).toBeTruthy();
  expect(sw.headers()["cache-control"]).toContain("no-cache");
  expect((await request.get("/cevrimdisi.html")).ok()).toBeTruthy();
  expect((await request.get("/apple-icon.png")).ok()).toBeTruthy();

  // Oturum yoksa açılış adresi ana sayfaya gider
  const start = await request.get("/uygulama", { maxRedirects: 0 });
  expect(start.status()).toBe(307);
  expect(start.headers().location).toBe("/");
});

/** Tarayıcının push servisi ve bildirim izni yerine sahtesi: test push servisine bağlanmaz. */
async function fakePushService(page: Page) {
  await page.addInitScript(() => {
    let current: unknown = null;
    const make = (applicationServerKey: ArrayBuffer) => {
      const sub = {
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${Math.random().toString(36).slice(2)}`,
        options: { applicationServerKey, userVisibleOnly: true },
        toJSON() {
          return { endpoint: this.endpoint, keys: { p256dh: "BTest-p256dh", auth: "test-auth" } };
        },
        async unsubscribe() {
          current = null;
          return true;
        },
      };
      return sub;
    };
    // Başsız Chromium izin verilse de Notification.permission'ı "denied" gösterebiliyor
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Notification.requestPermission = async () => "granted";
    PushManager.prototype.getSubscription = async () => current as PushSubscription | null;
    PushManager.prototype.subscribe = async (options?: PushSubscriptionOptionsInit) => {
      const key = options?.applicationServerKey as Uint8Array;
      current = make(key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer);
      return current as PushSubscription;
    };
  });
}

test("firma bu cihazda anlık bildirimi açıp kapatır", async ({ page, request, context, browserName }) => {
  test.skip(browserName !== "chromium");
  await context.grantPermissions(["notifications"]);
  await fakePushService(page);

  const phone = `0535${uniqueDigits(7)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "COMPANY", fullName: "Push Yetkilisi", phone, password: PASSWORD, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const headers = { Authorization: `Bearer ${(await reg.json()).accessToken}` };
  const name = `Push Nakliyat ${uniqueDigits(5)}`;
  expect(
    (
      await request.post(`${API}/company/profile`, {
        headers,
        data: { displayName: name, legalName: `${name} Ltd.`, taxNumber: uniqueDigits(10).replace(/^0/, "1"), cityCode: "06", serviceCityCodes: ["06"] },
      })
    ).ok(),
  ).toBeTruthy();

  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/giris"));
  await page.goto("/firma-paneli");

  // Panelde hatırlatma, oradan ayarlara
  await expect(page.getByText("Yeni talepleri anında gör.")).toBeVisible();
  await page.getByRole("link", { name: "tarayıcı bildirimlerini" }).click();
  await expect(page.getByRole("heading", { name: "Uygulama ve anlık bildirimler" })).toBeVisible();
  // Ana ekrana ekleme yerine mağaza uygulaması (firma uygulaması rozetleri)
  await expect(page.getByRole("heading", { name: "Uygulamayı indir" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Firma uygulamasını Google Play/ })).toHaveAttribute("href", /app\.evdenevenakliyat\.firma/);
  await expect(page.getByRole("link", { name: /Firma uygulamasını App Store/ })).toHaveAttribute("href", /id6821928977/);
  await expect(page.getByText("Ana ekrana ekle", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: "Anlık bildirim" }).first()).toBeChecked();

  await page.getByRole("button", { name: "Tarayıcı bildirimlerini aç" }).click();
  await expect(page.getByText("Bu tarayıcıda bildirimler açıldı.")).toBeVisible();
  const prefs = async () => (await (await request.get(`${API}/notifications/preferences`, { headers })).json()).push.devices;
  expect(await prefs()).toBe(1);

  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);

  await page.getByRole("button", { name: "Kapat", exact: true }).click();
  await expect(page.getByText("Bu tarayıcıda bildirimler kapatıldı.")).toBeVisible();
  expect(await prefs()).toBe(0);

  // Yeniden aç, çıkış yapınca cihaz kaydı silinsin
  await page.getByRole("button", { name: "Tarayıcı bildirimlerini aç" }).click();
  await expect(page.getByText("Bu tarayıcıda bildirimler açıldı.")).toBeVisible();
  expect(await prefs()).toBe(1);
  // Telefonda çıkış başlıktaki menüde
  if (await page.getByRole("button", { name: "Menü" }).isVisible()) await page.getByRole("button", { name: "Menü" }).click();
  await page.getByRole("button", { name: "Çıkış" }).click();
  await expect(page).toHaveURL("/");
  await expect.poll(prefs).toBe(0);
});

test("müşteri bildirimlerde müşteri uygulamasını görür, uygulamanın içinde görmez", async ({ page, request, browser }) => {
  const phone = `0536${uniqueDigits(7)}`;
  const reg = await request.post(`${API}/auth/register`, {
    data: { role: "CUSTOMER", fullName: "Uygulama Müşterisi", phone, password: PASSWORD, termsVersion: "2026-10-01" },
  });
  expect(reg.ok()).toBeTruthy();
  const login = async (p: Page) => {
    await p.goto("/giris");
    await p.getByLabel("Cep telefonu").fill(phone);
    await p.getByLabel("Şifre").fill(PASSWORD);
    await p.getByRole("button", { name: "Giriş yap" }).click();
    await p.waitForURL((url) => !url.pathname.startsWith("/giris"));
  };

  await login(page);
  await page.goto("/hesabim/bildirimler");
  await expect(page.getByRole("heading", { name: "Uygulamayı indir" })).toBeVisible();
  const play = page.getByRole("link", { name: /^Evden Eve Nakliyat uygulamasını Google Play/ });
  await expect(play).toHaveAttribute("href", /app\.evdenevenakliyat\.musteri/);
  await expect(page.getByRole("heading", { name: "Tarayıcıda bildirim al" })).toBeVisible();
  await expect(page.getByText("Ana ekrana ekle", { exact: false })).toHaveCount(0);

  // Android WebView (uygulamanın içi): indirme önerileri gizlenir, tarayıcı bildirimi bölümü kalır
  const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36";
  const context = await browser.newContext({ userAgent: ua });
  const inApp = await context.newPage();
  await login(inApp);
  await inApp.goto("/hesabim/bildirimler");
  await expect(inApp.getByRole("heading", { name: "Uygulama ve anlık bildirimler" })).toBeVisible();
  await expect(inApp.getByRole("heading", { name: "Uygulamayı indir" })).toHaveCount(0);
  await inApp.goto("/hesabim");
  await expect(inApp.getByRole("heading", { name: "Taleplerini telefondan takip et" })).toHaveCount(0);
  await context.close();
});
