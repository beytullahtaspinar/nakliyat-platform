/* eslint-disable @next/next/no-img-element -- sabit tanıtım görseli: AVIF/WebP varyantları public/tanitim/ altında hazır */

/** Genişlikler: 480 (küçük telefon), 800 (telefon 2x), 1200 ve 1600 (masaüstü 1x/2x). Oran 16:9 (1672x941 kaynak). */
const WIDTHS = [480, 800, 1200, 1600] as const;
const BASE = "/tanitim/evden-eve-nakliyat-en-iyi-teklif";
const srcSet = (ext: "avif" | "webp") => WIDTHS.map((w) => `${BASE}-${w}.${ext} ${w}w`).join(", ");

/**
 * Platformun ortak tanıtım görseli (yapay zekâ ile üretildi, gerçek kişi/firma/yorum içermez). İkincil yerde,
 * "Nasıl çalışır?" bölümünde gösterilir; sayfanın kendi kapak fotoğrafının yerine geçmez. Kıvrımın altında
 * kaldığı için tembel yüklenir, genişlik/yükseklik verildiği için yer kaydırmaz (CLS).
 * Yapısal veriye ve site haritasına girmez: aynı görsel yüzlerce sayfada tekrar görsel sonucu olarak bildirilmez.
 */
export function PromoImage({ place }: { place: string }) {
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet("avif")} sizes="(min-width: 768px) 736px, 100vw" />
      <img
        src={`${BASE}-800.webp`}
        srcSet={srcSet("webp")}
        sizes="(min-width: 768px) 736px, 100vw"
        width={1600}
        height={900}
        alt={`${place} evden eve nakliyat için teklif almak: talep et, firmalardan teklif al, karşılaştırıp seçimini yap`}
        loading="lazy"
        decoding="async"
        className="mt-4 h-auto w-full rounded-xl"
      />
    </picture>
  );
}

/**
 * Tanıtım görseli nerede gösterilir: dizine kapalı (noindex) sayfalarda ve kendi kapak fotoğrafı olmayan
 * sayfalarda. Kendi fotoğrafı olan, dizine açık sayfada kapak tek görsel kalır.
 */
export function showPromoImage({ indexable, hasOwnCover }: { indexable: boolean; hasOwnCover: boolean }) {
  return !indexable || !hasOwnCover;
}
