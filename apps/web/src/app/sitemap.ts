import type { MetadataRoute } from "next";
import { apiFetch, type Paginated, type PublicCompanyListItem } from "@/lib/api";
import { BLOG_PATH, authorPath, categoryPath, getBlogIndex, postPath } from "@/lib/blog/api";
import { HUB_PATH } from "@/lib/local-content";
import { LEGAL_LINKS } from "@/lib/legal";
import { getIndexableLocalPages } from "@/lib/local-seo";
import { getLocalCompanies } from "@/lib/local-companies";
import { HOME_MIN_REVIEWS, LATEST_REVIEW_LIMIT, getLatestReviews, getLocalReviews } from "@/lib/latest-reviews";
import type { LatestReview } from "@/lib/api";
import { getLocalPageUpdates } from "@/lib/local-page-content";
import { loadPricingModel } from "@/lib/pricing-model";
import { MARKETING_LINKS } from "@/lib/marketing";
import { COMPANY_CACHE_TAG, companyPath } from "@/lib/reviews";
import { SERVICE_PAGES, servicePath } from "@/lib/service-pages";
import { SITE_URL } from "@/lib/site";

// Firma listesi saatte bir yenilenir
export const revalidate = 3600;

/** Arama motoruna açık firma sayfaları (yorumu olan ya da tanıtımı dolu). API'ye ulaşılamazsa boş. */
async function indexableCompanies(): Promise<PublicCompanyListItem[]> {
  try {
    const { items } = await apiFetch<Paginated<PublicCompanyListItem>>("/companies?indexable=true&limit=1000", {
      revalidate,
      tags: [COMPANY_CACHE_TAG],
    });
    return items;
  } catch {
    return [];
  }
}

/** Blog: yazı varsa liste, yazılar (kapak görseliyle), kategoriler ve yazarlar. Dizine kapalı yazılar listelenmez. */
async function blogEntries(): Promise<MetadataRoute.Sitemap> {
  const { posts, categories, authors } = await getBlogIndex();
  const indexable = posts.filter((p) => !p.noindex);
  if (indexable.length === 0) return [];
  return [
    { url: `${SITE_URL}${BLOG_PATH}`, lastModified: indexable[0].lastModified, changeFrequency: "daily", priority: 0.7 },
    ...indexable.map((post) => ({
      url: `${SITE_URL}${postPath(post)}`,
      lastModified: post.lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.7,
      ...(post.cover && { images: [`${SITE_URL}${post.cover.src}`] }),
    })),
    ...categories.map((category) => ({
      url: `${SITE_URL}${categoryPath(category)}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    ...authors.map((author) => ({
      url: `${SITE_URL}${authorPath(author)}`,
      lastModified: author.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
  ];
}

const latest = (...dates: (string | null | undefined)[]) =>
  dates.filter((d): d is string => !!d).sort().at(-1);

/** Yorumun sayfada görünen hâlinin son değiştiği an: yazılması, düzenlenmesi ya da firma yanıtı */
const reviewModified = (r: LatestReview) => latest(r.createdAt, r.editedAt, r.companyReplyAt);

// Yalnızca dizine açık sayfalar listelenir
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Bölge sayfası, yönetimden düzenlenince ya da fiyat tablosu (katsayılar) değişince güncellenmiş sayılır
  const [updates, pricing] = await Promise.all([getLocalPageUpdates(), loadPricingModel()]);
  const localModified = (slug: string) => latest(updates.get(slug)?.updatedAt, pricing.updatedAt);
  const localPages = getIndexableLocalPages();
  // İl/ilçe/güzergâh sayfası, gösterdiği firma kartları ya da yorumlar değişince de güncellenmiş sayılır.
  // Sayfadaki seçimle aynı fonksiyonlar kullanılır; ikisi de tek (önbellekli) API yanıtını paylaşır.
  const localDataModified = await Promise.all(
    localPages.map(async (page) => {
      const [companies, reviews] = await Promise.all([getLocalCompanies(page), getLocalReviews(page)]);
      return latest(...companies.items.map((c) => c.updatedAt), ...reviews.map(reviewModified));
    }),
  );
  // Ana sayfa en yeni yorumları gösterir (yeterli yorum varsa)
  const homeReviews = (await getLatestReviews()).slice(0, LATEST_REVIEW_LIMIT);
  const homeModified = latest(
    pricing.updatedAt,
    ...(homeReviews.length >= HOME_MIN_REVIEWS ? homeReviews.map(reviewModified) : []),
  );
  const localImages = (slug: string) => {
    const src = updates.get(slug)?.coverSrc;
    return src ? { images: [`${SITE_URL}${src}`] } : {};
  };
  return [
    { url: SITE_URL, lastModified: homeModified, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}${HUB_PATH}`, lastModified: localModified(HUB_PATH.slice(1)), changeFrequency: "monthly", priority: 0.9 },
    ...SERVICE_PAGES.map((page) => ({
      url: `${SITE_URL}${servicePath(page.slug)}`,
      lastModified: localModified(page.slug),
      changeFrequency: "monthly" as const,
      priority: 0.8,
      ...localImages(page.slug),
    })),
    ...MARKETING_LINKS.map((link) => ({ url: `${SITE_URL}${link.href}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    ...localPages.map((page, i) => ({
      url: `${SITE_URL}/${page.slug}`,
      lastModified: latest(localModified(page.slug), localDataModified[i]),
      changeFrequency: "weekly" as const,
      priority: page.kind === "city" ? 0.8 : page.kind === "district" ? 0.7 : 0.6,
      ...localImages(page.slug),
    })),
    ...(await indexableCompanies()).map((company) => ({
      url: `${SITE_URL}${companyPath(company)}`,
      lastModified: company.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...(await blogEntries()),
    ...LEGAL_LINKS.map((link) => ({ url: `${SITE_URL}${link.href}`, changeFrequency: "yearly" as const, priority: 0.2 })),
  ];
}
