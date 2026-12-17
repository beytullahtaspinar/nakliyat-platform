import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { seedRegionQuotes } from "./db";

/** Sayfada WCAG 2.2 AA erişilebilirlik ihlali olmamalı */
async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const summary = results.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} – ${n.failureSummary?.split("\n").at(-1)?.trim()}`));
  expect(summary, "Erişilebilirlik ihlalleri").toEqual([]);
}

/** Sayfadaki schema.org türleri (JSON-LD) */
async function jsonLdTypes(page: Page) {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.flatMap((text) => [JSON.parse(text)].flat().map((item: { "@type": string }) => item["@type"]));
}

/** Tarayıcı konsolunda hata olmamalı (PageSpeed "En İyi Uygulamalar" da bunu ölçer) */
function collectConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("ana sayfa açılır, teklif almaya yönlendirir", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: /teklif al/i }).first()).toBeVisible();
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test("il sayfası açılır ve yapısal veri içerir", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/istanbul-evden-eve-nakliyat");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("İstanbul");
  await expect(page).toHaveTitle(new RegExp(`^İstanbul Evden Eve Nakliyat Fiyatları ${new Date().getFullYear()} \\|`));
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^İstanbul'da evden eve nakliyat fiyatları;/);
  await expect(page.getByRole("heading", { name: /İstanbul Evden Eve Nakliyat fiyatları \d{4}/ })).toBeVisible();
  // Başka testler İstanbul'a teklif verdiyse "gerçek teklifler" tablosu da çıkar; fiyat tablosu ilkidir
  await expect(page.getByRole("row", { name: /2\+1 .* TL/ }).first()).toBeVisible();
  await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test("evden eve nakliyat merkez sayfası fiyat tablosu ve sık sorulan sorular içerir", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/evden-eve-nakliyat");
  await expect(page).toHaveTitle(/^Evden Eve Nakliyat Fiyatları \d{4} ve Ücretsiz Fiyat Teklifi \|/);
  await expect(page.getByRole("row", { name: /2\+1 .* TL .* TL/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "İstanbul", exact: true })).toBeVisible();
  const jsonLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t));
  expect(jsonLd.some((d) => d["@type"] === "FAQPage")).toBe(true);
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test("ana sayfa başlığı ana kelimeyle başlar", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^Evden Eve Nakliyat Fiyat Teklifi Al/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Evden eve nakliyat fiyat teklifi");
});

test("ana sayfada fiyat özeti, güzergâhlar ve SSS yapısal verisi var", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/");
  const prices = page.getByRole("region", { name: "Ev tipine göre tahmini evden eve nakliyat fiyatları" });
  await expect(prices.getByRole("row", { name: /2\+1 .* TL .* TL/ })).toBeVisible();
  // Altbilgide de aynı güzergâh bağlantısı var; burada ana içerikteki popüler güzergâhlar denetlenir
  await expect(page.getByRole("main").getByRole("link", { name: "İstanbul - Ankara", exact: true })).toHaveAttribute(
    "href",
    "/istanbul-ankara-sehirler-arasi-nakliyat",
  );
  const jsonLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t));
  expect(jsonLd.some((d) => d["@type"] === "FAQPage")).toBe(true);
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test("llms.txt tahmini fiyat tablosu içerir", async ({ request }) => {
  const res = await request.get("/llms.txt");
  expect(res.ok()).toBe(true);
  expect(await res.text()).toMatch(/\| 2\+1 \| [\d.]+ TL - [\d.]+ TL \|/);
});

test("llms.txt il ve şehirler arası sayfaları listeler", async ({ request }) => {
  const text = await (await request.get("/llms.txt")).text();
  expect(text).toContain("](https://evdenevenakliyat.app/bayburt-evden-eve-nakliyat)");
  expect(text).toContain("](https://evdenevenakliyat.app/istanbul-ankara-sehirler-arasi-nakliyat)");
});

test("il sayfası ilçelerini listeler; lansman dışı ilin ilçe bağlantıları nofollow", async ({ page }) => {
  await page.goto("/istanbul-evden-eve-nakliyat");
  const istanbul = page.getByRole("link", { name: "Kadıköy evden eve nakliyat", exact: true });
  await expect(istanbul).toHaveAttribute("href", "/istanbul-kadikoy-evden-eve-nakliyat");
  await expect(istanbul).not.toHaveAttribute("rel", /nofollow/);

  // Lansman dışı il: ilçe sayfaları dizine kapalı ama ziyaretçi için listelenir
  await page.goto("/usak-evden-eve-nakliyat");
  await expect(page.getByRole("heading", { name: "Uşak ilçelerinde evden eve nakliyat" })).toBeVisible();
  const banaz = page.getByRole("link", { name: "Banaz evden eve nakliyat", exact: true });
  await expect(banaz).toHaveAttribute("href", "/usak-banaz-evden-eve-nakliyat");
  await expect(banaz).toHaveAttribute("rel", "nofollow");

  // İlçe sayfası da ildeki diğer ilçeleri listeler ve dizine kapalı kalır
  await banaz.click();
  await expect(page).toHaveURL(/\/usak-banaz-evden-eve-nakliyat$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByRole("link", { name: "Eşme evden eve nakliyat", exact: true })).toBeVisible();
});

test("robots.txt giriş ve kayıt sayfalarını engellemez (noindex etiketi okunabilsin)", async ({ request, page }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /yonetim");
  expect(robots).not.toMatch(/Disallow: \/(giris|kayit)/);
  // Parametreli teklif/hesaplayıcı kopyaları taranmaz, parametresiz sayfalar açık kalır
  expect(robots).toContain("Disallow: /talep-olustur?");
  expect(robots).toContain("Disallow: /nakliyat-fiyat-hesaplama?");
  expect(robots).not.toMatch(/Disallow: \/(talep-olustur|nakliyat-fiyat-hesaplama)$/m);
  await page.goto("/giris");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  // Kökten "/" kanonik adresi sızmamalı
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test("bölge sayfası Service verisinde tahmini fiyat aralığı ve kurum logosu var", async ({ page }) => {
  await page.goto("/bursa-evden-eve-nakliyat");
  const jsonLd = (await page.locator('script[type="application/ld+json"]').allTextContents()).flatMap((t) => JSON.parse(t));
  const service = jsonLd.find((d) => d["@type"] === "Service");
  expect(service.offers).toMatchObject({ "@type": "AggregateOffer", priceCurrency: "TRY" });
  expect(service.offers.lowPrice).toBeLessThan(service.offers.highPrice);
  const org = jsonLd.find((d) => d["@type"] === "Organization");
  expect(org.logo.url).toMatch(/simge-512\.png$/);
});

test("app-ads.txt bulunur (mağaza uygulamaları için reklam satıcısı yok bildirimi)", async ({ request }) => {
  const res = await request.get("/app-ads.txt");
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("placeholder.example.com, placeholder, DIRECT, placeholder");
});

test("olmayan sayfa 404 ve yönlendirici içerik döner", async ({ page }) => {
  const res = await page.goto("/boyle-bir-sayfa-yok");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Aradığın sayfa bulunamadı" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ücretsiz teklif al" }).last()).toBeVisible();
  await expectAccessible(page);
});

test("giriş ve kayıt sayfaları erişilebilir", async ({ page }) => {
  for (const path of ["/giris", "/giris?rol=firma", "/kayit", "/kayit?rol=musteri", "/kayit?rol=firma", "/talep-olustur"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectAccessible(page);
  }
});

test("yasal metinler açılır, altbilgiden ulaşılır ve erişilebilir", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/");
  const legal = page.getByRole("navigation", { name: "Yasal metinler", exact: true });
  for (const [name, heading] of [
    ["Kullanım koşulları", "Kullanım Koşulları"],
    ["KVKK aydınlatma metni", "KVKK Aydınlatma Metni"],
    ["Gizlilik politikası", "Gizlilik Politikası"],
    ["Çerez politikası", "Çerez Politikası"],
    ["Açık rıza metni", "Açık Rıza Metni"],
  ]) {
    await legal.getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expectAccessible(page);
  }
  expect(errors).toEqual([]);
});

test("kayıt formu koşulların kabulünü ister, ileti izni isteğe bağlıdır", async ({ page }) => {
  await page.goto("/kayit?rol=musteri");
  await expect(page.getByLabel(/Kullanım koşullarını kabul ediyorum/)).toHaveAttribute("required", "");
  await expect(page.getByLabel(/Kampanya ve duyurulardan/)).not.toHaveAttribute("required", "");
  await expect(page.getByRole("link", { name: "KVKK aydınlatma metnini" })).toHaveAttribute("target", "_blank");
});

test("sağlık adresi çalışır", async ({ request }) => {
  const res = await request.get("/api/saglik");
  expect(res.ok()).toBe(true);
  expect(await res.json()).toMatchObject({ status: "ok" });
});

test("tanıtım sayfaları menüden ve altbilgiden açılır, yapısal veri içerir ve erişilebilir", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/");
  // Üst menü mobilde menü düğmesinin arkasında (baslik.spec.ts): bağlantıları adresinden, gezinmeyi altbilgiden doğrula
  for (const href of ["/nasil-calisir", "/firmalar-icin"]) {
    await expect(page.locator(`header nav[aria-label="Ana menü"] a[href="${href}"]`)).toHaveCount(1);
  }
  const footer = page.getByRole("contentinfo");

  await footer.getByRole("link", { name: "Nasıl çalışır?" }).click();
  await expect(page).toHaveURL(/\/nasil-calisir$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await jsonLdTypes(page)).toEqual(expect.arrayContaining(["HowTo", "FAQPage", "BreadcrumbList"]));
  await expectAccessible(page);

  await footer.getByRole("link", { name: "Neden katılmalı?" }).click();
  await expect(page).toHaveURL(/\/firmalar-icin$/);
  await expect(page.getByRole("heading", { name: "K3 veya L1 yetki belgesi", exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: /Firma olarak katıl/ }).first()).toHaveAttribute(
    "href",
    "/kayit?rol=firma",
  );
  await expectAccessible(page);

  await footer.getByRole("link", { name: "Hakkımızda" }).click();
  await expect(page).toHaveURL(/\/hakkimizda$/);
  expect(await jsonLdTypes(page)).toContain("AboutPage");
  // İşleten bilgisi gösterilir; yer tutucu kalmaz
  await expect(page.getByText(/İşleten: Mehtap Yılmaz/)).toBeVisible();
  await expect(page.getByText(/\[[^\]]+\]/)).toHaveCount(0);
  await expectAccessible(page);
  expect(errors).toEqual([]);
});

test("güzergâh sayfası platformdaki gerçek teklifleri gösterir", async ({ page }, testInfo) => {
  // Her proje kendi güzergâhını kullanır: Hakkari → Tunceli (mobil) ya da Hakkari → Van (masaüstü)
  const mobile = testInfo.project.name === "mobil";
  const to = mobile ? { code: "62", name: "Tunceli", slug: "tunceli" } : { code: "65", name: "Van", slug: "van" };
  seedRegionQuotes("30", to.code, [20000, 22000, 24000, 26000, 28000, 30000], mobile ? "+9053200095" : "+9053200096");

  await page.goto(`/hakkari-${to.slug}-sehirler-arasi-nakliyat`);
  await expect(page.getByRole("heading", { name: `Hakkari - ${to.name} taşımalarında gerçek teklifler` })).toBeVisible();
  await expect(page.getByText(/Son 90 günde 6 taşıma talebine doğrulanmış firmalardan 6 teklif geldi/)).toBeVisible();
  await expect(
    page.getByRole("row", { name: "2+1 22.500 TL - 27.500 TL 25.000 TL 6 teklif, 2 firma" }),
  ).toBeVisible();
  await expectAccessible(page);
});

test("veri yokken gerçek teklif bölümü görünmez", async ({ page }) => {
  await page.goto("/bayburt-evden-eve-nakliyat");
  await expect(page.getByRole("heading", { name: /gerçek teklifler/ })).toHaveCount(0);
});

const SERVICE_PAGES = [
  { path: "/sehirler-arasi-nakliyat", title: /^Şehirler Arası Nakliyat Fiyatları \d{4}/, table: /İstanbul - Ankara .* km .* TL/ },
  { path: "/ofis-tasima", title: /^Ofis Taşıma Fiyatları \d{4}/, table: /Orta ofis .* TL .* TL/ },
  { path: "/parca-esya-tasima", title: /^Parça Eşya Taşıma \d{4}/ },
  { path: "/asansorlu-nakliyat", title: /^Asansörlü Nakliyat Fiyatları \d{4}/, table: /2\+1 .* TL .* TL/ },
  { path: "/esya-depolama", title: /^Eşya Depolama \d{4}/ },
  { path: "/ogrenci-tasima", title: /^Öğrenci Taşıma Fiyatları \d{4}/, table: /1\+1 öğrenci evi .* TL .* TL/ },
];

for (const service of SERVICE_PAGES) {
  test(`hizmet sayfası ${service.path} açılır, SSS ve Service verisi içerir`, async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await page.goto(service.path);
    await expect(page).toHaveTitle(service.title);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${service.path}$`));
    if (service.table) await expect(page.getByRole("row", { name: service.table }).first()).toBeVisible();
    const types = await jsonLdTypes(page);
    expect(types).toEqual(expect.arrayContaining(["Service", "FAQPage", "BreadcrumbList"]));
    // Diğer hizmetlere bağlantı verir, kendine vermez
    const others = page.locator("section").filter({ has: page.getByRole("heading", { name: "Diğer hizmetler", exact: true }) });
    await expect(others.getByRole("link")).toHaveCount(SERVICE_PAGES.length - 1);
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });
}

test("hizmet sayfaları site haritasında, llms.txt'de ve il sayfasında bağlantılı", async ({ request, page }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const llms = await (await request.get("/llms.txt")).text();
  for (const { path } of SERVICE_PAGES) {
    expect(sitemap).toContain(`<loc>https://evdenevenakliyat.app${path}</loc>`);
    expect(llms).toContain(`](https://evdenevenakliyat.app${path})`);
  }
  await page.goto("/bursa-evden-eve-nakliyat");
  await expect(page.getByRole("main").getByRole("link", { name: "Ofis taşıma", exact: true })).toHaveAttribute("href", "/ofis-tasima");
});
