import { getCityByCode, getDistanceKm, type LocalPage } from "@nakliyat/locations";
import { estimatePrice } from "@nakliyat/pricing";
import { BLOG_PATH, categoryPath, getBlogIndex, postPath } from "@/lib/blog/api";
import { currentYear, getIndexableLocalPages, localPageMetaTitle } from "@/lib/local-seo";
import { DEFAULT_INPUT, formatTry } from "@/lib/pricing";
import { loadPricingModel } from "@/lib/pricing-model";
import { HOME_TYPES } from "@/lib/request-options";
import { SERVICE_PAGES, servicePath } from "@/lib/service-pages";
import { SITE_URL } from "@/lib/site";


// Blog bölümü yazı yayınlanınca yönetimden yenilenir (lib/actions/blog.ts)
export const revalidate = 900;

/**
 * llms.txt: yapay zekâ modelleri için site özeti (llmstxt.org). Sabit bölüm + blogdaki yazılar
 * (başlık, adres ve özet), böylece yanıt motorları güncel rehberleri kaynak gösterebilir.
 */
const INTRO = `# evdenevenakliyat.app

> Evden Eve Taşınmanın Yeni Yolu. Tek Talep. Çok Teklif. Doğru Seçim. Türkiye genelinde evden eve ve şehirler arası nakliyat için doğrulanmış firma, fiyat verisi ve taşınma rehberi platformu. Müşteri taşınma bilgilerini bir kez girer, firmalar fiyat ve hizmet kapsamıyla teklif verir, müşteri puanlara ve yorumlara bakarak seçer.

## Nasıl çalışır

- Müşteri nereden, nereye, ev tipi, kat, asansör durumu ve tarih bilgisini girer.
- Sistem tahmini eşya hacmini (m³), ekip sayısını ve süreyi hesaplar.
- Hizmet bölgesindeki doğrulanmış firmalar teklif verir.
- Müşteri teklifleri fiyat, kapsam (paketleme, montaj, sigorta), firma puanı ve tamamlanan iş sayısına göre karşılaştırır.
- Taşınma sonrası yalnızca gerçek müşteriler yorum yazabilir.

## Firma doğrulama

Platformdaki firmalardan Ulaştırma ve Altyapı Bakanlığı K3 veya L1 yetki belgesi ile vergi levhası istenir. Belgeler tek tek incelenir; zorunlu belgeleri onaylanmayan ya da yetki belgesinin süresi dolan firma teklif veremez.

## Gizlilik

Talebi gören firmalar müşterinin adını, telefonunu ve açık adresini görmez. Bir firma teklif verdiğinde müşterinin adı ve telefonu o firmaya açılır, müşteri de firmanın telefonunu görür; bir talebe sınırlı sayıda firma teklif verebilir. Açık adres yalnızca müşterinin kabul ettiği teklifin sahibi firmayla paylaşılır. Platform bir nakliyat firması değil, aracıdır: taşıma hizmeti ve ödeme, müşteri ile seçtiği firma arasında yürütülür.

## Mobil uygulamalar

- Müşteri uygulaması (Evden Eve Nakliyat): [Google Play](https://play.google.com/store/apps/details?id=app.evdenevenakliyat.musteri), [App Store](https://apps.apple.com/tr/app/evden-eve-nakliyat-app/id6821929870)
- Firma uygulaması (Evden Eve Nakliyat Firma): [Google Play](https://play.google.com/store/apps/details?id=app.evdenevenakliyat.firma), [App Store](https://apps.apple.com/tr/app/evden-eve-nakliyat-firma/id6821928977)

## Sayfalar

- [Ana sayfa](https://evdenevenakliyat.app/)
- [Nasıl çalışır: adım adım teklif alma](https://evdenevenakliyat.app/nasil-calisir)
- [Nakliyat fiyat hesaplama: ev tipi, eşya miktarı, kat ve mesafeye göre tahmini fiyat aralığı ve ev tipine göre örnek fiyat tablosu](https://evdenevenakliyat.app/nakliyat-fiyat-hesaplama)
- [Nakliyat firmaları için: katılım ve doğrulama](https://evdenevenakliyat.app/firmalar-icin)
- [Hakkımızda: platformun ilkeleri](https://evdenevenakliyat.app/hakkimizda)
- [Evden eve nakliyat fiyatları ve ücretsiz fiyat teklifi (81 il)](https://evdenevenakliyat.app/evden-eve-nakliyat)
`;

/**
 * Dizine açık il ve şehirler arası sayfalar: her birinde tahmini fiyat tablosu, firmalar, yorumlar ve SSS var.
 * İlçe sayfaları çok sayıda olduğu için listelenmez; il sayfasından bağlantılıdır.
 */
function regionSection() {
  const pages = getIndexableLocalPages();
  const year = currentYear();
  const link = (page: LocalPage) => `- [${localPageMetaTitle(page)}](${SITE_URL}/${page.slug})`;
  return [
    "## Hizmetler",
    "",
    ...SERVICE_PAGES.map((p) => `- [${p.metaTitle(year)}](${SITE_URL}${servicePath(p.slug)}): ${p.description(year)}`),
    "",
    "## İllere göre evden eve nakliyat fiyatları",
    "",
    ...pages.filter((p) => p.kind === "city").map(link),
    "",
    "## Şehirler arası nakliyat fiyatları",
    "",
    ...pages.filter((p) => p.kind === "route").map(link),
    "",
  ];
}

/** Markdown bağlantı metninde köşeli parantez bozulmasın */
const plain = (text: string) => text.replace(/[\[\]]/g, "").replace(/\s+/g, " ").trim();

/** Yanıt motorları sayısal veriyi kaynak gösterir: hesaplayıcının katsayılarıyla ev tipine göre tahmini fiyatlar */
async function priceSection() {
  const { settings, calibration, updatedAt } = await loadPricingModel();
  const from = getCityByCode("34")!;
  const to = getCityByCode("06")!;
  const km = getDistanceKm(from, to)!;
  const range = (homeType: (typeof HOME_TYPES)[number]["value"], distanceKm?: number) => {
    const e = estimatePrice({ ...DEFAULT_INPUT, homeType, distanceKm }, settings, calibration);
    return `${formatTry(e.minTry)} - ${formatTry(e.maxTry)}`;
  };
  return [
    `## Evden eve nakliyat fiyatları ${currentYear()} (tahmini)`,
    "",
    `Ortalama eşya, iki adreste 2. kat ve asansörlü bina, paketleme ve montaj hariç. Şehirler arası: ${from.name} - ${to.name} (${km} km).${updatedAt ? ` Katsayıların güncellenme tarihi: ${updatedAt.slice(0, 10)}.` : ""} Kaynak ve hesaplayıcı: ${SITE_URL}/nakliyat-fiyat-hesaplama`,
    "",
    "| Ev tipi | Şehir içi | Şehirler arası |",
    "|---|---|---|",
    ...HOME_TYPES.filter((t) => t.value !== "OFFICE").map((t) => `| ${t.label} | ${range(t.value)} | ${range(t.value, km)} |`),
    "",
  ];
}

export async function GET() {
  const [{ posts, categories }, prices] = await Promise.all([getBlogIndex(), priceSection()]);
  const lines = [
    INTRO,
    ...prices,
    ...regionSection(),
    "## Taşınma rehberi (blog)",
    "",
    `- [Tüm yazılar](${SITE_URL}${BLOG_PATH}): evden eve nakliyat fiyatları, taşınma hazırlığı ve firma seçimi rehberleri`,
    `- [Yeni yazılar (RSS)](${SITE_URL}${BLOG_PATH}/rss.xml)`,
    ...categories.map((c) => `- [${plain(c.name)}](${SITE_URL}${categoryPath(c)})${c.description ? `: ${plain(c.description)}` : ""}`),
  ];
  const indexable = posts.filter((p) => !p.noindex).slice(0, 100);
  if (indexable.length > 0) {
    lines.push("", "### Yazılar", "");
    for (const post of indexable) lines.push(`- [${plain(post.title)}](${SITE_URL}${postPath(post)}): ${plain(post.excerpt)}`);
  }
  return new Response(`${lines.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
