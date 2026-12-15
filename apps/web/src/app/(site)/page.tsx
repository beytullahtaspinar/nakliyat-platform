import type { Metadata } from "next";
import Link from "next/link";
import { citySlug, getCities, getCityByCode, getDistanceKm, routeSlug } from "@nakliyat/locations";
import { estimatePrice } from "@nakliyat/pricing";
import { ButtonLink, buttonClass } from "@/components/ui/button";
import { Badge, Card, SectionHeading } from "@/components/ui/card";
import {
  ArrowRightIcon,
  CheckIcon,
  CompareIcon,
  MapPinIcon,
  ShieldCheckIcon,
  StarIcon,
  TruckIcon,
  WalletIcon,
} from "@/components/ui/icons";
import { Faq, type FaqItem } from "@/components/local/faq";
import { JsonLd } from "@/components/json-ld";
import { StoreBadges } from "@/components/store-badges";
import { LatestReviews } from "@/components/reviews/latest-reviews";
import { HOME_MIN_REVIEWS, LATEST_REVIEW_LIMIT, getLatestReviews } from "@/lib/latest-reviews";
import { HUB_PATH } from "@/lib/local-content";
import { mobileAppJsonLd } from "@/lib/mobile-apps";
import { LAUNCH_CITIES, currentYear } from "@/lib/local-seo";
import { COMPANY_SIGNUP_PATH, MARKETING_PAGES } from "@/lib/marketing";
import { DEFAULT_INPUT, PRICE_CALCULATOR_PATH, formatTry } from "@/lib/pricing";
import { loadPricingModel } from "@/lib/pricing-model";
import { HOME_TYPES } from "@/lib/request-options";
import { loadSearchVerification, verificationMetadata } from "@/lib/site-settings";
import { BRAND_PROMISE, BRAND_SLOGAN, DEFAULT_OG_IMAGES, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

// Paylaşım kartında da marka sloganı görünsün (kök düzendeki openGraph başlık taşımaz, alt sayfalara sızmasın)
// Arama sonucu başlığı ana kelimeyle başlar ("evden eve nakliyat", "fiyat teklifi"); sloganlar H1 ve paylaşım kartında kalır
const baseMetadata: Metadata = {
  title: { absolute: `Evden Eve Nakliyat Fiyat Teklifi Al ve Karşılaştır | ${SITE_NAME}` },
  description:
    "Evden eve nakliyat için tek talep, çok teklif: taşınma bilgilerini bir kez gir, K3 belgeli firmaların fiyat tekliflerini karşılaştır, sana uygun olanı seç. Ücretsiz.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    url: "/",
    siteName: SITE_NAME,
    title: `${BRAND_SLOGAN} | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    images: DEFAULT_OG_IMAGES,
  },
};

// Arama motoru doğrulama kodları (yönetim > Arama motorları) yalnızca ana sayfada: Google, Bing ve Yandex orada arar
export async function generateMetadata(): Promise<Metadata> {
  return { ...baseMetadata, verification: verificationMetadata(await loadSearchVerification()) };
}

const selectClass =
  "mt-1.5 block w-full rounded-xl border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900 " +
  "focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-600/15 " +
  "dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

const BENEFITS = [
  {
    icon: ShieldCheckIcon,
    title: "Doğrulanmış firmalar",
    text: "Teklif veren her firmanın K3 veya L1 yetki belgesi ve firma bilgileri incelenir.",
  },
  {
    icon: WalletIcon,
    title: "Ücretsiz, bağlayıcı değil",
    text: "Teklif almak ücretsizdir. Beğenmezsen hiçbirini kabul etmek zorunda değilsin.",
  },
  {
    icon: CompareIcon,
    title: "Tek ekranda karşılaştır",
    text: "Fiyatı, hizmet kapsamını ve firma puanını yan yana gör, kararını kolay ver.",
  },
  {
    icon: MapPinIcon,
    title: "81 ilde hizmet",
    text: "İl içi, ilçe arası ya da şehirler arası; Türkiye'nin her yerinden talep oluştur.",
  },
];

const STEPS = [
  {
    title: "Tek talep",
    text: "Nereden, nereye, ev tipi, kat ve tarih bilgilerini bir kez gir. İki dakika sürer.",
  },
  {
    title: "Çok teklif",
    text: "Bölgende hizmet veren doğrulanmış firmalar talebine özel fiyat teklifi gönderir.",
  },
  {
    title: "Doğru seçim",
    text: "Teklifleri fiyat, kapsam ve puana göre karşılaştır, sana uyanı tek tıkla kabul et.",
  },
];

const VERIFICATION = [
  "K3 yetki belgesi kontrolü",
  "Vergi ve firma bilgisi doğrulaması",
  "Yalnızca işi tamamlanan müşterilerden puan",
  "Teklif fiyat geçmişinin kaydı",
];

/** Fiyat özetinde gösterilen ev tipleri ve şehirler arası örnek güzergâh (/evden-eve-nakliyat ile aynı) */
const PRICE_HOME_TYPES = ["ONE_PLUS_ONE", "TWO_PLUS_ONE", "THREE_PLUS_ONE", "FOUR_PLUS_ONE"] as const;
const EXAMPLE_FROM = getCityByCode("34")!;
const EXAMPLE_TO = getCityByCode("06")!;
const EXAMPLE_KM = getDistanceKm(EXAMPLE_FROM, EXAMPLE_TO)!;

/** Lansman illeri arasında en çok aranan güzergâhlar: ilk il ile diğerleri, iki yönde */
const POPULAR_ROUTES = LAUNCH_CITIES.slice(1, 4).flatMap((to) => [
  { href: `/${routeSlug(LAUNCH_CITIES[0], to)}`, label: `${LAUNCH_CITIES[0].name} - ${to.name}` },
  { href: `/${routeSlug(to, LAUNCH_CITIES[0])}`, label: `${to.name} - ${LAUNCH_CITIES[0].name}` },
]);

/** Ana sayfa SSS: kısa, alıntılanabilir yanıtlar (FAQPage yapısal verisiyle) */
function homeFaq(year: number, twoPlusOne: { min: number; max: number }): FaqItem[] {
  return [
    {
      question: "Evden eve nakliyat teklifi almak ücretli mi?",
      answer:
        "Hayır. Taşınma talebi oluşturmak ve firmalardan fiyat teklifi almak ücretsizdir. Gelen tekliflerden hiçbirini kabul etmek zorunda değilsiniz.",
    },
    {
      question: `${year} yılında evden eve nakliyat ne kadar tutar?`,
      answer: `Asansörlü binalar arasında, ortalama eşyalı bir 2+1 ev için şehir içi taşımanın tahmini fiyatı ${formatTry(twoPlusOne.min)} ile ${formatTry(twoPlusOne.max)} arasındadır. Kesin fiyatı eşya miktarı, kat ve asansör durumu, mesafe ve ek hizmetler belirler; firmalar bunları görerek teklif verir.`,
    },
    {
      question: "Platformdaki nakliyat firmaları nasıl doğrulanıyor?",
      answer:
        "Her firmanın K3 veya L1 yetki belgesi ve vergi levhası, eklediyse taşımada kullandığı araçlar yayına alınmadan önce incelenir. Yetki belgesinin süresi dolan firma teklif veremez.",
    },
    {
      question: "Teklifi kabul ettikten sonra ne oluyor?",
      answer:
        "Seçtiğiniz firmayla taşınma ayrıntılarını platform üzerinden mesajlaşarak netleştirirsiniz. Taşınma tamamlandığında firmayı puanlar ve yorum yazarsınız; puanlar yalnızca gerçekten taşınan müşterilerden gelir.",
    },
  ];
}

// Son yorumlar bölümü saatte bir (yorum gelince hemen, 'firmalar' etiketiyle) yenilenir
export const revalidate = 3600;

export default async function Home() {
  const cities = getCities();
  const [latest, { settings, calibration }] = await Promise.all([getLatestReviews(), loadPricingModel()]);
  const year = currentYear();
  const priceRows = PRICE_HOME_TYPES.map((homeType) => ({
    label: HOME_TYPES.find((t) => t.value === homeType)!.label,
    local: estimatePrice({ ...DEFAULT_INPUT, homeType }, settings, calibration),
    intercity: estimatePrice({ ...DEFAULT_INPUT, homeType, distanceKm: EXAMPLE_KM }, settings, calibration),
  }));
  const twoPlusOne = priceRows[1].local;

  return (
    <main className="flex-1">
      {/* Karşılama */}
      <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 to-white dark:from-brand-950/60 dark:to-zinc-950">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_28rem_at_90%_-10%,var(--color-brand-200),transparent_70%)] opacity-60 dark:bg-[radial-gradient(40rem_28rem_at_90%_-10%,var(--color-brand-800),transparent_70%)] dark:opacity-40"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pt-8 pb-10 sm:gap-12 sm:px-6 sm:pt-16 sm:pb-12 lg:grid-cols-[1.15fr_1fr] lg:pt-24 lg:pb-16">
          <div>
            <Badge tone="brand">
              <ShieldCheckIcon className="h-3.5 w-3.5" /> K3 belgeli, doğrulanmış firmalar
            </Badge>
            {/* Ana kelime H1'in ilk satırında; marka sloganı görsel başlık olarak kalır */}
            <h1 className="mt-4 text-[2.15rem] font-extrabold leading-[1.1] text-zinc-900 sm:mt-5 sm:text-5xl lg:text-[3.4rem] dark:text-white">
              <span className="mb-2 block text-base font-bold tracking-normal text-accent-700 sm:mb-3 sm:text-lg">
                Evden eve nakliyat fiyat teklifi
              </span>
              Evden Eve Taşınmanın <span className="text-brand-700 dark:text-brand-300">Yeni Yolu</span>
            </h1>
            <p className="mt-4 text-xl font-bold text-zinc-800 sm:mt-5 sm:text-2xl dark:text-zinc-100">
              Tek Talep. Çok Teklif. <span className="text-accent-700">Doğru Seçim.</span>
            </p>
            <p className="mt-3 max-w-xl text-base text-zinc-600 sm:mt-4 sm:text-lg dark:text-zinc-300">
              <strong className="font-semibold text-zinc-800 dark:text-zinc-100">{BRAND_PROMISE}</strong> Taşınma
              bilgilerini bir kez gir, 81 ilde K3 belgeli nakliyat firmalarının tekliflerini yan yana görüp en uygununu seç.
            </p>
            <ul className="mt-5 flex sm:mt-8 flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {["Ücretsiz", "Bağlayıcı değil", "81 ilde"].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <CheckIcon className="h-4 w-4 text-accent-700" /> {item}
                </li>
              ))}
            </ul>
          </div>

          <Card className="p-6 sm:p-8">
            <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Ücretsiz teklif al</h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Nereden nereye taşınacağını seç, devamını birlikte dolduralım.
            </p>
            <form action="/talep-olustur" method="get" className="mt-6 space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Nereden</span>
                <select name="nereden" className={selectClass} defaultValue="" required>
                  <option value="" disabled>
                    İl seç
                  </option>
                  {cities.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Nereye</span>
                <select name="nereye" className={selectClass} defaultValue="" required>
                  <option value="" disabled>
                    İl seç
                  </option>
                  {cities.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className={buttonClass({ variant: "accent", size: "lg", className: "w-full" })}>
                Teklifleri görmeye başla <ArrowRightIcon className="h-5 w-5" />
              </button>
            </form>
            <p className="mt-4 text-center text-xs text-zinc-500">
              Teklif almak ücretsizdir ve seni hiçbir firmaya bağlamaz.
            </p>
          </Card>
        </div>
      </section>

      {/* Faydalar */}
      <section className="mx-auto max-w-6xl px-4 pt-4 pb-16 sm:px-6">
        <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                <Icon />
              </span>
              <h3 className="mt-4 font-bold text-zinc-900 dark:text-white">{title}</h3>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Nasıl çalışır */}
      <section id="nasil-calisir" className="scroll-mt-20 bg-zinc-50 py-20 dark:bg-zinc-900/40">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <SectionHeading
            align="center"
            eyebrow="Nasıl çalışır?"
            title="Üç adımda doğru nakliyat firması"
            description="Tek tek firma aramak, aynı bilgileri defalarca anlatmak yok."
          />
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <Card className="h-full p-7">
                  <span className="font-display text-sm font-bold text-accent-700">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-3 text-xl font-bold text-zinc-900 dark:text-white">{step.title}</h3>
                  <p className="mt-2 text-zinc-600 dark:text-zinc-400">{step.text}</p>
                </Card>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <ButtonLink href="/talep-olustur" size="lg">
              Hemen talep oluştur <ArrowRightIcon className="h-5 w-5" />
            </ButtonLink>
            <ButtonLink href={MARKETING_PAGES.howItWorks.href} size="lg" variant="ghost">
              Adım adım nasıl çalışır?
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* Fiyat özeti: arama ve yapay zekâ yanıtlarında alıntılanabilir rakamlar, ayrıntısı merkez sayfada */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <SectionHeading
              eyebrow="Fiyatlar"
              title={`Evden eve nakliyat fiyatları ${year}`}
              description={`Ev tipine göre tahmini fiyat aralığı: ortalama eşya, iki adreste de asansörlü bina, paketleme ve montaj hariç. Şehirler arası sütun ${EXAMPLE_FROM.name} - ${EXAMPLE_TO.name} (yaklaşık ${EXAMPLE_KM} km) içindir.`}
            />
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
              <Link
                href={PRICE_CALCULATOR_PATH}
                className="inline-flex items-center gap-1.5 py-1 font-semibold text-brand-700 hover:underline"
              >
                Kendi bilgilerinle fiyat hesapla <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <Link href={HUB_PATH} className="inline-flex items-center gap-1.5 py-1 font-semibold text-brand-700 hover:underline">
                Fiyatı belirleyen etkenler <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
          </div>
          <div
            className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white"
            tabIndex={0}
            role="region"
            aria-label="Ev tipine göre tahmini evden eve nakliyat fiyatları"
          >
            <table className="w-full text-left text-sm sm:text-base">
              <thead className="bg-zinc-50 text-zinc-700">
                <tr>
                  <th scope="col" className="px-3 py-3 sm:px-4 font-semibold">Ev tipi</th>
                  <th scope="col" className="px-3 py-3 sm:px-4 font-semibold">Şehir içi</th>
                  <th scope="col" className="px-3 py-3 sm:px-4 font-semibold">Şehirler arası</th>
                </tr>
              </thead>
              <tbody>
                {priceRows.map((r) => (
                  <tr key={r.label} className="border-t border-zinc-200">
                    <th scope="row" className="px-3 py-3 sm:px-4 font-semibold text-zinc-900">{r.label}</th>
                    {[r.local, r.intercity].map((range, i) => (
                      // Dar ekranda aralık iki satıra kırılır, tablo yana kaymaz
                      <td key={i} className="px-3 py-3 text-zinc-700 sm:px-4">
                        <span className="whitespace-nowrap">{formatTry(range.minTry)} -</span>{" "}
                        <span className="whitespace-nowrap">{formatTry(range.maxTry)}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Doğrulama */}
      <section className="bg-brand-900 text-white dark:bg-brand-950">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-accent-300">Güven önce gelir</p>
            <h2 className="mt-2 text-3xl font-bold sm:text-4xl">Eşyalarını kime emanet ettiğini bil</h2>
            <p className="mt-4 text-lg text-brand-100">
              Platformda teklif veren her nakliyat firması yayına alınmadan önce incelenir. Puanlar
              yalnızca o firmayla gerçekten taşınan müşterilerden gelir.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {VERIFICATION.map((item) => (
              <li
                key={item}
                className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-5 text-[0.95rem] font-medium"
              >
                <ShieldCheckIcon className="mt-0.5 h-5 w-5 shrink-0 text-accent-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Gerçek taşımalardan son yorumlar: yeterli yorum yokken bölüm çizilmez */}
      {latest.length >= HOME_MIN_REVIEWS && (
        <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
          <SectionHeading
            eyebrow="Müşteri yorumları"
            title="Gerçek taşımalardan son yorumlar"
            description="Her yorumu, firmayla platform üzerinden anlaşıp taşınması tamamlanan bir müşteri yazdı."
          />
          <LatestReviews reviews={latest.slice(0, LATEST_REVIEW_LIMIT)} className="mt-8" />
        </section>
      )}

      {/* İller */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading
            eyebrow="Türkiye geneli"
            title="Popüler illerde evden eve nakliyat"
            description="İl ve ilçe sayfalarında bölgeye özel fiyat etkenlerini ve teklif verilerini bul."
          />
          <Link
            href={HUB_PATH}
            className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline dark:text-brand-300"
          >
            81 ilin tamamı <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
        <ul className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {LAUNCH_CITIES.map((city) => (
            <li key={city.code}>
              <Link
                href={`/${citySlug(city)}`}
                className="group flex items-center justify-between rounded-2xl border border-zinc-200 bg-white p-5 transition hover:border-brand-300 hover:shadow-[var(--shadow-card)] dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-brand-700"
              >
                <span>
                  <span className="block font-display text-lg font-bold text-zinc-900 dark:text-white">
                    {city.name}
                  </span>
                  <span className="text-sm text-zinc-500">Evden eve nakliyat</span>
                </span>
                <ArrowRightIcon className="h-5 w-5 text-zinc-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
              </Link>
            </li>
          ))}
        </ul>
        <h3 className="mt-10 font-bold text-zinc-900">Popüler şehirler arası güzergâhlar</h3>
        <ul className="mt-3 flex flex-wrap gap-2">
          {POPULAR_ROUTES.map((route) => (
            <li key={route.href}>
              <Link
                href={route.href}
                className="inline-flex rounded-full border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:border-brand-300 hover:text-brand-700"
              >
                {route.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* Sık sorulan sorular (FAQPage) */}
      <div className="mx-auto max-w-3xl px-4 pb-20 sm:px-6 [&>section]:mt-0 [&_h2]:text-3xl [&_h2]:font-bold [&_h2]:text-zinc-900 sm:[&_h2]:text-4xl">
        <Faq items={homeFaq(year, { min: twoPlusOne.minTry, max: twoPlusOne.maxTry })} />
      </div>

      {/* Mobil uygulamalar (MobileApplication yapısal verisi bu sayfada) */}
      <JsonLd data={[mobileAppJsonLd("musteri"), mobileAppJsonLd("firma")]} />
      <section id="mobil-uygulama" className="scroll-mt-20 mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <SectionHeading
          eyebrow="Mobil uygulama"
          title="Taşınmanı cebinden takip et"
          description="Teklifleri, mesajları ve taşınma gününü telefonundan izle; yeni teklif gelince anında haberin olsun."
        />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <Card className="p-6">
            <h3 className="font-display text-lg font-bold text-zinc-900">Müşteri uygulaması</h3>
            <p className="mt-1.5 text-sm text-zinc-600">
              Talebini oluştur, gelen teklifleri karşılaştır, firmayla mesajlaş ve taşınmanı değerlendir.
            </p>
            <StoreBadges app="musteri" className="mt-5" />
          </Card>
          <Card className="p-6">
            <h3 className="font-display text-lg font-bold text-zinc-900">Firma uygulaması</h3>
            <p className="mt-1.5 text-sm text-zinc-600">
              Nakliyat firmaları bölgesindeki yeni talepleri anında görür, telefondan teklif verir, işlerini yönetir.
            </p>
            <StoreBadges app="firma" className="mt-5" />
          </Card>
        </div>
      </section>

      {/* Firmalar için */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="grid items-center gap-8 rounded-3xl bg-gradient-to-br from-accent-50 to-accent-100 p-8 sm:p-12 md:grid-cols-[auto_1fr_auto] dark:from-accent-950 dark:to-zinc-900">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-400 text-brand-950">
            <TruckIcon className="h-7 w-7" />
          </span>
          <div>
            <h2 className="text-2xl font-bold text-zinc-900 dark:text-white">Nakliyat firması mısın?</h2>
            <p className="mt-2 text-zinc-700 dark:text-zinc-300">
              Bölgendeki gerçek taşınma taleplerine teklif ver, iyi hizmetini puanlarla görünür kıl.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href={COMPANY_SIGNUP_PATH} variant="secondary">
              <StarIcon className="h-5 w-5 text-accent-700" /> Firma olarak katıl
            </ButtonLink>
            <ButtonLink href={MARKETING_PAGES.forCompanies.href} variant="ghost">
              Ayrıntılar
            </ButtonLink>
          </div>
        </div>
      </section>
    </main>
  );
}
