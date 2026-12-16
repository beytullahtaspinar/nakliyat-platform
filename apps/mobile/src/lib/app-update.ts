import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { api } from './api';
import { variant } from './variant';

/**
 * Yeni sürüm uyarısı. Uygulama açılınca (ve arka plandan dönünce, en sık 6 saatte bir) API'ye sorar:
 * yönetimde (/yonetim/mobil-surum) "Yeni sürüm mağazada" açıksa ve cihazdaki sürüm eskiyse uyarı gösterilir.
 * Ağ hatasında ya da API cevap vermezse hiçbir şey gösterilmez: uyarı uygulamayı asla engellememeli,
 * yalnızca yönetimde zorunlu en düşük sürüm yazılıysa ve cihaz onun altındaysa uygulama kilitlenir.
 */
export type UpdateStatus = 'current' | 'optional' | 'required';
export type UpdateCheck = {
  status: UpdateStatus;
  latestVersion: string | null;
  notes: string;
};

/** Mağaza sürüm adı (app.config.ts → version) */
export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

const store = (Constants.expoConfig?.extra?.store ?? {}) as {
  android?: string;
  ios?: string;
};

export async function checkForUpdate(): Promise<UpdateCheck | null> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  const query = new URLSearchParams({
    app: variant,
    platform: Platform.OS,
    version: APP_VERSION,
  });
  try {
    const res = await withTimeout(api.request<UpdateCheck>(`/app-versions/check?${query}`, { auth: false }), 8000);
    return res && (res.status === 'optional' || res.status === 'required') ? res : null;
  } catch {
    return null;
  }
}

/** Mağazadaki uygulama sayfası: önce mağaza uygulaması, açılmazsa tarayıcı */
export async function openStore() {
  const urls =
    Platform.OS === 'ios'
      ? [`itms-apps://apps.apple.com/tr/app/id${store.ios}`, `https://apps.apple.com/tr/app/id${store.ios}`]
      : [`market://details?id=${store.android}`, `https://play.google.com/store/apps/details?id=${store.android}`];
  for (const url of urls) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // sıradakini dene
    }
  }
}

// "Sonra" denince aynı sürüm için 3 gün sorulmaz
const SNOOZE_KEY = 'nk_guncelleme_sonra';
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export async function isSnoozed(version: string): Promise<boolean> {
  try {
    const raw = await SecureStore.getItemAsync(SNOOZE_KEY);
    if (!raw) return false;
    const { v, until } = JSON.parse(raw) as { v?: string; until?: number };
    return v === version && typeof until === 'number' && until > Date.now();
  } catch {
    return false;
  }
}

export async function snooze(version: string) {
  try {
    await SecureStore.setItemAsync(SNOOZE_KEY, JSON.stringify({ v: version, until: Date.now() + SNOOZE_MS }));
  } catch {
    // saklanamazsa bir sonraki açılışta yeniden sorulur
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}
