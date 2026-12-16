import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Tek kod tabanından iki ayrı uygulama çıkar:
 * - firma:   nakliyat firmaları için (gelen talepler, teklifler, işler)
 * - musteri: taşınacak kişiler için (talep, teklif karşılaştırma)
 * Seçim APP_VARIANT ortam değişkeniyle yapılır (varsayılan: musteri). eas.json her profilde bunu verir.
 * Paket kimlikleri mağazada değiştirilemez; yayından sonra dokunma.
 */
const VARIANTS = {
  firma: {
    name: 'Evdenevenakliyat Firma',
    slug: 'evdenevenakliyat-firma',
    scheme: 'evdenevenakliyat-firma',
    id: 'app.evdenevenakliyat.firma',
    /** App Store kimliği: apps/web/src/lib/mobile-apps.ts ile aynı olmalı (güncelleme uyarısı mağazaya buradan gider) */
    iosAppId: '6821928977',
    background: '#ff8a00',
    /** expo.dev'deki projenin kimliği (gizli değildir) */
    easProjectId: '084d903b-b052-4101-8a94-e6153827d0b7' as string | undefined,
    imagePicker: {
      cameraPermission: 'Firma belgelerinin fotoğrafını çekip yükleyebilmen için kamera izni gerekiyor.',
      photosPermission: false as string | false,
    },
  },
  musteri: {
    name: 'Evdenevenakliyat',
    slug: 'evdenevenakliyat',
    scheme: 'evdenevenakliyat',
    id: 'app.evdenevenakliyat.musteri',
    iosAppId: '6821929870',
    background: '#1b2f6e',
    easProjectId: '724e123c-2655-4a5a-8541-e3dae4cac277' as string | undefined,
    imagePicker: {
      cameraPermission: 'Eşyalarının fotoğrafını çekip talebine ekleyebilmen için kamera izni gerekiyor.',
      photosPermission: 'Eşyalarının fotoğraflarını talebine ekleyebilmen için fotoğraflarına erişim gerekiyor.' as string | false,
    },
  },
} as const;

export type AppVariant = keyof typeof VARIANTS;

const variant: AppVariant = process.env.APP_VARIANT === 'firma' ? 'firma' : 'musteri';
const v = VARIANTS[variant];
const assets = `./assets/${variant}`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  /** expo.dev hesabı: projeler bu hesabın altında */
  owner: 'beytullah001',
  name: v.name,
  slug: v.slug,
  scheme: v.scheme,
  version: '1.2.0',
  orientation: 'portrait',
  icon: `${assets}/icon.png`,
  // Site gibi uygulama da her zaman açık zemin
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: v.id,
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: v.id,
    adaptiveIcon: {
      backgroundColor: v.background,
      foregroundImage: `${assets}/android-icon-foreground.png`,
      backgroundImage: `${assets}/android-icon-background.png`,
      monochromeImage: `${assets}/android-icon-monochrome.png`,
    },
    predictiveBackGestureEnabled: false,
    // Kullanılmayan izinler mağaza formunda gerekçe ister ve kullanıcıyı ürkütür: kütüphanelerin eklediklerini çıkar.
    // Galeri ve belge seçimi sistem seçicisiyle izin gerektirmeden çalışır.
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.RECORD_AUDIO',
    ],
    // Anlık bildirim için Firebase dosyası. Gizli değildir ama depoya konmaz: EAS'ta "file" türünde
    // GOOGLE_SERVICES_JSON ortam değişkeni olarak yüklenir, derleme sırasında dosya yolu buraya gelir.
    ...(process.env.GOOGLE_SERVICES_JSON && { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }),
  },
  plugins: [
    'expo-router',
    // Oturum anahtarı yalnızca güvenli depoda tutulur; Face ID kullanılmaz (İngilizce izin metni eklenmesin)
    ['expo-secure-store', { faceIDPermission: false }],
    // Firma: belgenin fotoğrafını çekmek için kamera. Müşteri: eşyaların fotoğrafı için kamera ve galeri.
    // Mikrofon kullanılmaz (uygulamadan video yüklenmiyor).
    ['expo-image-picker', { ...v.imagePicker, microphonePermission: false }],
    ['expo-notifications', { icon: `${assets}/notification-icon.png`, color: v.background, defaultChannel: 'default' }],
    [
      'expo-splash-screen',
      { image: `${assets}/splash-icon.png`, imageWidth: 160, resizeMode: 'contain', backgroundColor: v.background },
    ],
  ],
  experiments: { typedRoutes: true },
  extra: { variant, store: { android: v.id, ios: v.iosAppId }, ...(v.easProjectId && { eas: { projectId: v.easProjectId } }) },
});
