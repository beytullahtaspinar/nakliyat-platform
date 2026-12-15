import { Platform } from 'react-native';
import { openWebPage } from '@/lib/legal';

/**
 * Kredi yükleme uygulamada yapılmaz (dijital ürün): ödeme sitede, /firma-paneli/kredi'de.
 * Uygulama siteye "Kredi yükle" bağlantısı ve kampanya kademelerini gösterir.
 *
 * Karar (Beytullah, 2026-12-15): Android ve iOS'ta açık.
 * - Android: Google Play Türkiye'de 31 Aralık 2026'dan itibaren harici web bağlantısına izin veriyor;
 *   Play Console'da programa kayıt ve bildirilen ücret gerekir.
 * - iOS: App Store 3.1.1 Türkiye mağazasında harici ödemeye bağlantıyı yasaklıyor; inceleme reddederse
 *   burayı `Platform.OS === 'android'` yapmak yeterli (docs/kredi.md).
 */
export const CAN_LINK_TO_TOPUP = Platform.OS === 'android' || Platform.OS === 'ios';

/** Sitedeki kredi sayfası (tarayıcıda açılır; firma orada giriş yapar) */
export const openTopupPage = () => openWebPage('/firma-paneli/kredi');

/** Kademe yüzdesi (API ile aynı: tutara uyan en yüksek kademe) */
export function bonusPercentFor(amountTry: number, tiers: { minTry: number; percent: number }[] | null | undefined) {
  let percent = 0;
  for (const t of tiers ?? []) if (amountTry >= t.minTry) percent = t.percent;
  return percent;
}

/** Tutarın kredi karşılığı ve bonusu (API ile aynı: aşağı yuvarlanır) */
export function topupCredits(amountTry: number, creditValueTry: number, percent: number) {
  const credits = Math.floor(Math.round(amountTry * 100) / Math.round(creditValueTry * 100));
  return { credits, bonus: Math.floor((credits * percent) / 100) };
}
