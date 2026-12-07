import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { citySlug, resolveLocalPage, type LocalPage } from "@nakliyat/locations";
import { estimatePrice, type PriceEstimate } from "@nakliyat/pricing";
import { JsonLd } from "@/components/json-ld";
import { Breadcrumbs } from "@/components/local/breadcrumbs";
import { CoverImage, imageObjectJsonLd } from "@/components/local/cover-image";
import { Faq } from "@/components/local/faq";
import { LinkGrid } from "@/components/local/link-grid";
import { LocalCompanies } from "@/components/local/local-companies";
import { PromoImage, showPromoImage } from "@/components/local/promo-image";
import { LatestReviews } from "@/components/reviews/latest-reviews";
import { Stars } from "@/components/reviews/stars";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";
import {
  breadcrumbs,
  faq,
  intro,
  priceFactors,
  relatedLinks,
  requestHref,
} from "@/lib/local-content";
import {
  getIndexableLocalPages,
  currentYear,
  isIndexable,
  localPageDescription,
  localPageMetaTitle,
  localPageTitle,
} from "@/lib/local-seo";
import { getLocalCompanies } from "@/lib/local-companies";
import { getLocalPageContent, getLocalPageCover } from "@/lib/local-page-content";
import { CITY_RATING_SCHEMA_MIN, getCityRating, getLocalReviews, type CityRating } from "@/lib/latest-reviews";
import { getLocalStats } from "@/lib/local-stats";
import { formatDate } from "@/lib/format";
import { DEFAULT_INPUT, calculatorHref, formatTry } from "@/lib/pricing";
import { loadPricingModel } from "@/lib/pricing-model";
import { HOME_TYPES, homeTypeLabel } from "@/lib/request-options";
import { BLOG_PROSE } from "@/lib/blog/prose";
import { formatRating } from "@/lib/reviews";
import { SERVICE_LINKS } from "@/lib/service-pages";
import { DEFAULT_OG_IMAGES, SITE_URL } from "@/lib/site";
import type { LatestReview } from "@/lib/api";
import type { BlogImage } from "@/lib/blog/api";

// Dizine açık sayfalar derlemede üretilir; diğerleri ilk ziyarette üretilip önbelleğe alınır.
export const dynamicParams = true;
export const revalidate = 86400;

export function generateStaticParams() {
  return getIndexableLocalPages().map((page) => ({ slug: page.slug }));
}

type Props = { params: Promise<{ slug: string }> };

async function loadPage(params: Props["params"]): Promise<LocalPage> {
  const { slug } = await params;
  const page = resolveLocalPage(slug);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await loadPage(params);
  const custom = await getLocalPageContent(page.slug);
  const title = custom?.seoTitle ?? localPageMetaTitle(page);
  const description = custom?.seoDescription ?? localPageDescription(page);
  return {
    title,
    description,
    alternates: { canonical: `/${page.slug}` },
    openGraph: { title, description, url: `/${page.slug}`, type: "website", locale: "tr_TR", images: DEFAULT_OG_IMAGES },
    robots: isIndexable(page) ? { index: true, follow: true } : { index: false, follow: true },
  };
}

/** Fiyat tablosundaki en düşük ve en yüksek tahmin: yanıt motorları ve Google için sayısal fiyat aralığı */
function offerJsonLd(rows: { estimate: PriceEstimate }[]) {
  if (rows.length === 0) return undefined;
  return {
    "@type": "AggregateOffer",
    priceCurrency: "TRY",
    lowPrice: Math.min(...rows.map((r) => r.estimate.minTry)),
    highPrice: Math.max(...rows.map((r) => r.estimate.maxTry)),
    description: "Ev tipine göre tahmini fiyat aralığı; kesin fiyatı firmalar teklifle verir.",
  };
}

function serviceJsonLd(page: LocalPage, rows: { estimate: PriceEstimate }[], cover: BlogImage | null) {
  const area =
    page.kind === "route"
      ? [page.from, page.to].map((c) => ({ "@type": "City", name: c.name }))
      : page.kind === "district"
        ? {
            "@type": "AdministrativeArea",
            name: page.district.name,
            containedInPlace: { "@type": "City", name: page.city.name },
          }
        : { "@type": "City", name: page.city.name };
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: localPageTitle(page),
    serviceType: page.kind === "route" ? "Şehirler arası evden eve nakliyat" : "Evden eve nakliyat",
    description: localPageDescription(page),
    url: `${SITE_URL}/${page.slug}`,
    areaServed: area,
    provider: { "@id": `${SITE_URL}/#organization` },
    offers: offerJsonLd(rows),
    ...(cover && { image: imageObjectJsonLd(cover, SITE_URL) }),
  };
}

/**
 * İl sayfasının puanı: platform üzerinden o ilde yapılan taşımaların gerçek puanları, sayfada da görünür.
 * Google yıldızları Service için göstermez; Product için gösterebilir. Az değerlendirmeyle verilmez.
 */
function ratingJsonLd(page: LocalPage, rating: CityRating, reviews: LatestReview[]) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: localPageTitle(page),
    description: localPageDescription(page),
    url: `${SITE_URL}/${page.slug}`,
    brand: { "@id": `${SITE_URL}/#organization` },
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: rating.average,
      ratingCount: rating.count,
      bestRating: 5,
      worstRating: 1,
    },
    review: reviews.map((r) => ({
      "@type": "Review",
      author: { "@type": "Person", name: r.authorName },
      datePublished: r.createdAt.slice(0, 10),
      reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      ...(r.comment && { reviewBody: r.comment }),
    })),
  };
}

/** Ev tipine göre tahmini fiyatlar: hesaplayıcının varsayılan girdileri (2. kat, asansörlü, ortalama eşya) */
async function priceTable(page: LocalPage) {
  const { settings, calibration, updatedAt } = await loadPricingModel();
  const distanceKm = page.kind === "route" ? page.distanceKm : undefined;
  const rows: { label: string; estimate: PriceEstimate }[] = HOME_TYPES.filter((t) => t.value !== "OFFICE").map((t) => ({
    label: t.label,
    estimate: estimatePrice({ ...DEFAULT_INPUT, homeType: t.value, distanceKm }, settings, calibration),
  }));
  return { rows, updatedAt };
}

export default async function LocalLandingPage({ params }: Props) {
  const page = await loadPage(params);
  const [custom, stats, companies, reviews, prices, rating, cityCover] = await Promise.all([
    getLocalPageContent(page.slug),
    getLocalStats(page),
    getLocalCompanies(page),
    getLocalReviews(page),
    priceTable(page),
    page.kind === "city" ? getCityRating(page.city.code) : null,
    page.kind === "district" ? getLocalPageCover(citySlug(page.city)) : null,
  ]);
  // İlçenin kendi fotoğrafı yoksa ilin kapak fotoğrafı gösterilir (atıfıyla). Yapısal veriye ve site haritasına
  // yalnızca sayfanın kendi kapağı girer: aynı il fotoğrafı ilçelerde tekrar görsel sonucu olarak bildirilmez.
  const cover = custom?.cover ?? cityCover;
  const year = currentYear();
  const source = prices.rows[0]?.estimate;
  // Yönetimden yazılan metin otomatik metnin yerine geçer; boş alanlar otomatik kalır
  const introParagraphs = custom?.intro ? custom.intro.split(/\n\s*\n/) : [intro(page)];
  const faqItems = custom?.faq.length ? custom.faq : faq(page);
  // İlçe sayfasında da il geneli: firmalar il bazında hizmet verir
  const promo = showPromoImage({ indexable: isIndexable(page), hasOwnCover: Boolean(custom?.cover) });
  const place =
    page.kind === "route" ? `${page.from.name} - ${page.to.name}` : page.kind === "district" ? page.district.name : page.city.name;
  const region = page.kind === "route" ? `${page.from.name} - ${page.to.name} arasında` : `${page.city.name} ilinde`;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <Breadcrumbs items={breadcrumbs(page)} />

      <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">
        {custom?.heading ?? localPageTitle(page)}
      </h1>
      {rating && page.kind === "city" && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-zinc-700">
          <Stars value={rating.average} />
          <span>
            <strong className="font-semibold">{formatRating(rating.average)}</strong> / 5 ·{" "}
            {rating.count.toLocaleString("tr-TR")} değerlendirme
          </span>
          <span className="text-sm text-zinc-600">({page.city.name} taşımalarında firmalara verilen puanlar)</span>
        </p>
      )}
      {introParagraphs.map((text) => (
        <p key={text} className="mt-4 text-lg text-zinc-700">
          {text}
        </p>
      ))}

      <ButtonLink href={requestHref(page)} size="lg" className="mt-6">
        Ücretsiz teklif al
      </ButtonLink>

      {cover && <CoverImage image={cover} />}

      <section className="mt-12">
        <h2 className="text-2xl font-semibold">
          {localPageTitle(page)} fiyatları {year}
        </h2>
        <p className="mt-2 text-zinc-600">
          {page.kind === "route" ? `${page.distanceKm} km şehirler arası taşıma için` : "Şehir içi taşıma için"} ev tipine göre
          tahmini fiyat aralığı: ortalama eşya, iki adreste de 2. kat ve asansörlü bina, paketleme ve montaj hariç.
          {source?.source === "platform"
            ? ` Platformdaki ${source.samples} anlaşmanın fiyatlarıyla ayarlandı.`
            : " Tahmindir; kesin fiyatı firmalar eşyanızı görerek verir."}
          {prices.updatedAt && ` Katsayılar ${formatDate(prices.updatedAt)} tarihinde güncellendi.`}
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="py-2">Ev tipi</th>
                <th scope="col" className="py-2">Tahmini fiyat</th>
              </tr>
            </thead>
            <tbody>
              {prices.rows.map((r) => (
                <tr key={r.label} className="border-t border-zinc-200">
                  <td className="py-2">{r.label}</td>
                  <td className="py-2">
                    {formatTry(r.estimate.minTry)} - {formatTry(r.estimate.maxTry)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {stats && (
        <section className="mt-12">
          <h2 className="text-2xl font-semibold">
            {page.kind === "route"
              ? `${page.from.name} - ${page.to.name} taşımalarında gerçek teklifler`
              : `${page.city.name} içi taşımalarda gerçek teklifler`}
          </h2>
          <p className="mt-2 text-zinc-600">
            Son {stats.days} günde{page.kind === "district" ? ` ${page.city.name} genelinde` : ""} {stats.requestCount} taşıma
            talebine doğrulanmış firmalardan {stats.quoteCount} teklif geldi. Tabloda her ev tipi için tekliflerin ortadaki
            yarısının aralığı ve ortanca teklif var; en düşük ve en yüksek uç teklifler aralığa girmez.
          </p>
          <div
            className="mt-4 overflow-x-auto"
            tabIndex={0}
            role="region"
            aria-label="Ev tipine göre platformdaki gerçek teklifler"
          >
            <table className="w-full min-w-[28rem] text-left text-sm">
              <thead>
                <tr>
                  <th scope="col" className="py-2">Ev tipi</th>
                  <th scope="col" className="py-2">Tekliflerin çoğu</th>
                  <th scope="col" className="py-2">Ortanca</th>
                  <th scope="col" className="py-2">Teklif</th>
                </tr>
              </thead>
              <tbody>
                {stats.priceRanges.map((r) => (
                  <tr key={r.homeType} className="border-t border-zinc-200">
                    <td className="py-2">{homeTypeLabel(r.homeType)}</td>
                    <td className="py-2">
                      {formatTry(r.p25)} - {formatTry(r.p75)}
                    </td>
                    <td className="py-2">{formatTry(r.median)}</td>
                    <td className="py-2">
                      {r.quoteCount} teklif, {r.companyCount} firma
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <LocalCompanies
        title={`${region} hizmet veren doğrulanmış firmalar`}
        items={companies.items}
        total={companies.total}
      />

      {reviews.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl font-semibold">
            {page.kind === "route" ? `${page.from.name} - ${page.to.name} taşınan müşterilerin yorumları` : `${page.city.name} taşımalarından son yorumlar`}
          </h2>
          <p className="mt-2 text-zinc-600">
            Firmayla platform üzerinden anlaşıp taşınması tamamlanan müşterilerin yorumları.
          </p>
          <LatestReviews reviews={reviews} wide={false} className="mt-4" />
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Nasıl çalışır?</h2>
        {promo && <PromoImage place={place} />}
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-zinc-700 dark:text-zinc-300">
          <li>Nereden, nereye, ev tipi, kat ve tarih bilgilerini girin.</li>
          <li>Bölgede hizmet veren doğrulanmış firmalar size teklif göndersin.</li>
          <li>Fiyatı, hizmet kapsamını, puanı ve yorumları karşılaştırıp seçin.</li>
          <li>Taşınma sonrası deneyiminizi puanlayın, sonraki müşterilere yol gösterin.</li>
        </ol>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-semibold">Fiyatı etkileyen etkenler</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-zinc-700 dark:text-zinc-300">
          {priceFactors(page).map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <Link
          href={page.kind === "route" ? calculatorHref(page.from.code, page.to.code) : calculatorHref(page.city.code, page.city.code)}
          className="mt-4 inline-flex items-center gap-1.5 py-1 font-semibold text-brand-700 hover:underline"
        >
          Tahmini fiyatı hesapla <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </section>

      {custom?.html && (
        // İçerik renderContent ile temizlendi: yalnızca izin verilen etiket ve nitelikler kalır
        <section className={BLOG_PROSE} dangerouslySetInnerHTML={{ __html: custom.html }} />
      )}

      <Faq items={faqItems} />

      {relatedLinks(page).map((group) => (
        <LinkGrid key={group.title} title={group.title} links={group.links} />
      ))}
      <LinkGrid title="Hizmetler" links={SERVICE_LINKS} />

      <JsonLd data={serviceJsonLd(page, prices.rows, custom?.cover ?? null)} />
      {rating && rating.count >= CITY_RATING_SCHEMA_MIN && <JsonLd data={ratingJsonLd(page, rating, reviews)} />}
    </main>
  );
}
