# Mobil sürüm yayını ve uygulama içi güncelleme uyarısı

## Güncelleme uyarısı nasıl çalışır

- Uygulama açılınca (ve arka plandan dönünce, en sık 6 saatte bir) `GET /v1/app-versions/check?app=firma|musteri&platform=ios|android&version=1.2.0` çağrılır.
- Ayarlar **Yönetim → Uygulama → Mobil uygulama sürümü** (`/yonetim/mobil-surum`): her uygulama ve platform için
  - **Yeni sürüm mağazada** anahtarı: kapalıyken hiçbir uyarı yok.
  - **Mağazadaki son sürüm**: cihazdaki sürüm bundan eskiyse alttan "Yeni sürüm hazır · Güncelle / Sonra" penceresi açılır.
    "Sonra" denirse aynı sürüm için 3 gün sorulmaz.
  - **Zorunlu en düşük sürüm** (isteğe bağlı): bunun altındaki uygulama, güncellenene kadar "Güncellemen gerekiyor" ekranında kalır.
    Mağazadaki son sürümden büyük olamaz.
  - **Yenilikler**: uyarıda görünen kısa metin (en fazla 300 karakter, uygulama başına).
- Ağ hatasında ya da API cevap vermezse (8 sn) uyarı gösterilmez, uygulama normal açılır.
- "Güncelle" mağaza uygulamasını açar (Android `market://`, iOS `itms-apps://`), açılamazsa mağazanın web sayfasını.
  Mağaza kimlikleri `apps/mobile/app.config.ts` (`iosAppId`, paket adı) ile `apps/web/src/lib/mobile-apps.ts` aynı olmalı.
- Uyarı ilk kez **1.2.0** ile gelir. Daha eski kurulumlar bu ucu hiç çağırmaz; onlar 1.2.0'a mağazanın kendi
  otomatik güncellemesiyle ya da elle geçer.

## Yeni sürüm çıkarma sırası

1. `apps/mobile/app.config.ts` ve `apps/mobile/package.json` içinde `version`'ı artır (derleme numarasını EAS kendisi artırır).
2. Derle: GitHub → Actions → **Mobil derleme** → Run workflow
   - Android: `uygulama=firma`, `profil=magaza`, `platform=android`, `yer=github` (paket Artifacts'ta, 14 gün); aynısı `musteri` için.
   - iOS: `platform=ios`, `yer=expo` (expo.dev → Builds); TestFlight'a gönderim bilgisayardan `eas submit`.
3. Mağazalara yükle, "Yenilikler" metnini gir, incelemeye gönder.
4. Mağaza yayına aldıktan **sonra** `/yonetim/mobil-surum`'da o platformun son sürümünü yaz ve anahtarı aç.
   iOS ve Android ayrı ayrı açılır (inceleme süreleri farklı).
