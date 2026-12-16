import { execFileSync } from "node:child_process";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Mobil uygulama sürümü: yönetici mağazadaki son sürümü yazıp "Yeni sürüm mağazada" anahtarını açar,
 * uygulamanın sorduğu uç (GET /v1/app-versions/check) eski sürüme uyarı döner.
 * Ayar tek kayıt olduğu için kaydetme yalnızca masaüstü projesinde çalışır.
 */
const PASSWORD = "yonetici-sifre-123";
const API = "http://localhost:4000/v1";
const uniqueDigits = (n: number) => `${Date.now()}${Math.floor(Math.random() * 1e6)}`.slice(-n);

async function loginAsAdmin(page: Page) {
  const phone = `0533${uniqueDigits(7)}`;
  execFileSync("node", ["dist/create-admin.js"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, ADMIN_PHONE: phone, ADMIN_PASSWORD: PASSWORD, ADMIN_NAME: "Sürüm Yöneticisi" },
  });
  await page.goto("/giris");
  await page.getByLabel("Cep telefonu").fill(phone);
  await page.getByLabel("Şifre").fill(PASSWORD);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(/\/yonetim$/);
}

test("yönetici yeni sürümü açar, uygulama eski sürüme uyarı alır", async ({ page, request }, testInfo) => {
  await loginAsAdmin(page);
  await page.getByRole("link", { name: "Mobil uygulama sürümü" }).first().click();
  await expect(page).toHaveURL(/\/yonetim\/mobil-surum$/);
  const firma = page.getByRole("form", { name: /Evden Eve Nakliyat Firma/ });
  await expect(firma).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`))).toEqual([]);

  test.skip(testInfo.project.name !== "masaustu", "Ayar tek kayıt: kaydetme yalnızca masaüstünde");

  const android = firma.getByRole("group", { name: "Android (Google Play)" });
  // Zorunlu sürüm mağazadakinden büyük olamaz
  await android.getByLabel("Mağazadaki son sürüm").fill("1.2.0");
  await android.getByLabel("Zorunlu en düşük sürüm (isteğe bağlı)").fill("1.3.0");
  await firma.getByRole("button", { name: "Kaydet" }).click();
  await expect(firma.getByRole("alert")).toContainText("büyük olamaz");

  await android.getByLabel("Zorunlu en düşük sürüm (isteğe bağlı)").fill("1.1.0");
  await android.getByRole("checkbox", { name: /Yeni sürüm mağazada/ }).check();
  await firma.getByLabel(/Yenilikler/).fill("Teklif artık tek ekranda.");
  await firma.getByRole("button", { name: "Kaydet" }).click();
  await expect(firma.getByRole("status")).toContainText("Kaydedildi");

  const check = async (version: string) =>
    (await (await request.get(`${API}/app-versions/check?app=firma&platform=android&version=${version}`)).json()) as { status: string };
  expect((await check("1.2.0")).status).toBe("current");
  expect((await check("1.1.5")).status).toBe("optional");
  expect((await check("1.0.0")).status).toBe("required");
  // iOS anahtarı kapalı: uyarı yok
  expect((await (await request.get(`${API}/app-versions/check?app=firma&platform=ios&version=1.0.0`)).json()).status).toBe("current");

  await page.reload();
  await expect(android.getByLabel("Mağazadaki son sürüm")).toHaveValue("1.2.0");

  // Kapat: sonraki testler ve canlı benzeri ortam etkilenmesin
  await android.getByRole("checkbox", { name: /Yeni sürüm mağazada/ }).uncheck();
  await android.getByLabel("Zorunlu en düşük sürüm (isteğe bağlı)").fill("");
  await firma.getByRole("button", { name: "Kaydet" }).click();
  await expect(firma.getByRole("status")).toContainText("Kaydedildi");
  expect((await check("1.0.0")).status).toBe("current");
});
