/**
 * Mobil uygulama sürüm uyarısı. Her uygulama (müşteri, firma) ve platform (iOS, Android) için yönetimden:
 * - latestVersion: mağazada yayında olan en son sürüm. Daha eski sürümdeki kullanıcıya kapatılabilir "Güncelle" uyarısı.
 * - minVersion: bunun altındaki sürüm kullanılamaz; uygulama "Güncellemen gerekiyor" ekranında kalır.
 * - enabled: "Yeni sürüm mağazada" anahtarı. Kapalıyken hiçbir uyarı gösterilmez: mağaza incelemesi sürerken
 *   kullanıcıyı henüz olmayan bir sürüme göndermeyelim.
 * Uyarı bu özelliği içeren ilk sürümden (1.2.0) itibaren çalışır; daha eski kurulumlar bu ucu hiç çağırmaz.
 */
export const MOBILE_APPS = ['musteri', 'firma'] as const;
export const MOBILE_PLATFORMS = ['ios', 'android'] as const;
export type MobileApp = (typeof MOBILE_APPS)[number];
export type MobilePlatform = (typeof MOBILE_PLATFORMS)[number];

export interface PlatformVersion {
  enabled: boolean;
  latestVersion: string | null;
  minVersion: string | null;
}

export interface AppVersionEntry {
  /** Uyarıda gösterilen kısa "Yenilikler" metni (boş olabilir) */
  notes: string;
  ios: PlatformVersion;
  android: PlatformVersion;
}

export type AppVersionSettings = Record<MobileApp, AppVersionEntry>;

/** 1, 1.2 ya da 1.2.3 (mağaza sürüm adı; derleme numarası değil) */
export const VERSION_PATTERN = /^\d{1,3}(\.\d{1,3}){0,2}$/;
export const NOTES_MAX = 300;

const EMPTY_PLATFORM: PlatformVersion = { enabled: false, latestVersion: null, minVersion: null };
const EMPTY_APP: AppVersionEntry = { notes: '', ios: EMPTY_PLATFORM, android: EMPTY_PLATFORM };
export const DEFAULT_APP_VERSION_SETTINGS: AppVersionSettings = { musteri: EMPTY_APP, firma: EMPTY_APP };

/** -1, 0, 1. Eksik parça 0 sayılır: 1.2 = 1.2.0 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

const version = (v: unknown) => (typeof v === 'string' && VERSION_PATTERN.test(v) ? v : null);

function normalizePlatform(raw: unknown): PlatformVersion {
  const r = (raw ?? {}) as Partial<Record<keyof PlatformVersion, unknown>>;
  const latestVersion = version(r.latestVersion);
  let minVersion = version(r.minVersion);
  // En düşük sürüm mağazadakinden yüksek olamaz: kullanıcı güncelleyecek sürümü bulamaz, uygulamada kilitli kalır
  if (minVersion && (!latestVersion || compareVersions(minVersion, latestVersion) > 0)) minVersion = null;
  return { enabled: r.enabled === true && latestVersion !== null, latestVersion, minVersion };
}

/** Kayıttaki ayar eksik ya da bozuksa o alan boş (uyarı yok) sayılır */
export function normalizeAppVersionSettings(raw: unknown): AppVersionSettings {
  const r = (raw ?? {}) as Partial<Record<MobileApp, unknown>>;
  const entry = (x: unknown): AppVersionEntry => {
    const e = (x ?? {}) as Partial<Record<keyof AppVersionEntry, unknown>>;
    const notes = typeof e.notes === 'string' ? e.notes.trim().slice(0, NOTES_MAX) : '';
    return { notes, ios: normalizePlatform(e.ios), android: normalizePlatform(e.android) };
  };
  return { musteri: entry(r.musteri), firma: entry(r.firma) };
}

export type UpdateStatus = 'current' | 'optional' | 'required';

export interface UpdateCheck {
  status: UpdateStatus;
  latestVersion: string | null;
  notes: string;
}

/** Cihazdaki sürüme göre ne gösterileceği */
export function checkUpdate(settings: AppVersionSettings, app: MobileApp, platform: MobilePlatform, current: string): UpdateCheck {
  const entry = settings[app];
  const p = entry[platform];
  const none: UpdateCheck = { status: 'current', latestVersion: p.latestVersion, notes: '' };
  if (!p.enabled || !p.latestVersion || !VERSION_PATTERN.test(current)) return none;
  if (compareVersions(current, p.latestVersion) >= 0) return none;
  const required = p.minVersion !== null && compareVersions(current, p.minVersion) < 0;
  return { status: required ? 'required' : 'optional', latestVersion: p.latestVersion, notes: entry.notes };
}
