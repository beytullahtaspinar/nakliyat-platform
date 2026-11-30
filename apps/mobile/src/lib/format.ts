import type { RequestStatus } from '@nakliyat/api-client';
import type { Tone } from './requests';

export const formatTry = (value: number) => `${Math.round(value).toLocaleString('tr-TR')} TL`;

/** Taşınma günü gibi tarih alanları TSİ gösterilir. */
export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });

/** apps/web/src/lib/request-options.ts ile aynı etiketler */
export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Doğrulama bekliyor', tone: 'warning' },
  OPEN: { label: 'Teklif bekliyor', tone: 'brand' },
  BOOKED: { label: 'Firma seçildi', tone: 'success' },
  COMPLETED: { label: 'Tamamlandı', tone: 'success' },
  CANCELLED: { label: 'İptal edildi', tone: 'neutral' },
  EXPIRED: { label: 'Süresi doldu', tone: 'neutral' },
};

export const placeLabel = (city: string | null, district: string | null) =>
  [district, city].filter(Boolean).join(', ') || 'Belirtilmedi';

/** "Kasım 2026" */
export const formatMonth = (iso: string) =>
  new Date(iso).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'Europe/Istanbul' });

/** Türkçe yönelme eki (web: lib/local-seo.ts dative): İstanbul'a, Ankara'ya, İzmir'e */
export function dative(name: string): string {
  const lower = name.toLocaleLowerCase('tr-TR');
  const vowels = [...lower].filter((ch) => 'aeıioöuü'.includes(ch));
  const back = 'aıou'.includes(vowels.at(-1) ?? 'a');
  const endsWithVowel = 'aeıioöuü'.includes(lower.at(-1) ?? '');
  return `${name}'${endsWithVowel ? 'y' : ''}${back ? 'a' : 'e'}`;
}
