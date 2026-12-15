# E-posta ve telefon doğrulaması

Kod: `apps/api/src/verification`. Ekran: `apps/web/src/app/(site)/dogrulama`.

## Nasıl çalışır

- Kayıtta e-posta zorunludur (web formları). Kayıt olunca e-postaya **6 haneli kod** gider ve kullanıcı
  `/dogrulama` ekranına yönlenir.
- Kod **10 dakika** geçerlidir, **tek kullanımlıktır**. Yeni kod istenince eskisi geçersiz olur.
- **5 hatalı denemede** kod kilitlenir, yeni kod istenmelidir. Yeni kod **60 saniyede bir**,
  kanal başına günde en fazla **10 kez** istenebilir.
- Kodun kendisi veritabanında saklanmaz; `VerificationCode.codeHash` alanında HMAC-SHA256 özeti
  (`JWT_ACCESS_SECRET` anahtarıyla) tutulur.
- E-posta adresi değişirse (bildirim ayarları, yönetim ekranı ya da doğrulama ekranında "Adresi
  değiştir") yeni adres yeniden doğrulanmalıdır. Doğrulama ekranında yeni adres, kod onaylanınca hesaba yazılır.

### Doğrulama ne zaman gerekir

| İşlem | Doğrulanmamış hesapta |
|---|---|
| Talep oluşturma | Talep **taslak** kalır, firmalara gösterilmez. Doğrulama bitince otomatik yayına girer ve firmalara "yeni talep" bildirimi o zaman gider. |
| Teklif kabulü (müşteri) | Reddedilir (403), doğrulama ekranına yönlendirilir |
| Teklif verme (firma) | Kod **istenmez**: teklif için firmanın yönetimce onaylı (`VERIFIED`) olması yeterli. Onaysız firma zaten teklif veremez. |

"Doğrulanmış" = e-posta doğrulandı **ve** telefon sağlayıcısı bağlıysa telefon da doğrulandı.
Telefon sağlayıcısı bağlı değilken telefon doğrulaması istenmez.

**Onaylı firma istisnası (2026-12-15):** yönetimin onayladığı firmanın sahibi kod girmemiş olsa da
`AuthUser.verified = true` döner; panel kartı ve "Doğrula ve teklif ver" adımı görünmez. Firma yeniden
incelemeye düşerse (vergi no / K3 no değişikliği) kod yine istenir. `emailVerified`/`phoneVerified` gerçek
durumu göstermeye devam eder ve bildirimler hesaptaki adrese gider; bu adres doğrulanmamış olabilir.
E-posta/telefon **değişikliğinde** kod kuralı aynıdır.

## E-posta ve telefon değişikliği

Hesap bilgileri (`/hesabim/hesap#iletisim`) ve Firma profili (`/firma-paneli/profil#iletisim`) sayfalarında e-posta ve
telefon görünür ve değiştirilir (bileşen `apps/web/src/components/contact-settings.tsx`).

- **E-posta**: `POST /auth/verification/email/send { email }` kodu YENİ adrese gönderir; `email/confirm` ile adres
  hesaba yazılır. Kod onaylanana kadar eski adres geçerlidir (giriş, bildirimler, teklif yetkisi). Değişiklik
  `user.email_changed` denetim kaydına yazılır. Doğrulanmış adres bildirim ayarlarından (`PATCH /notifications/preferences`)
  değiştirilemez (400); orada yalnızca gösterilir.
- **Telefon**: `POST /auth/verification/phone/change/send { phone }` kodu YENİ numaraya gönderir (kanal `PHONE_CHANGE`),
  `phone/change/confirm` ile numara ve `phoneVerifiedAt` yazılır, `user.phone_changed` denetim kaydı düşer. Onaya kadar
  eski numara geçerlidir. Gönderici `CodeSender` arayüzüdür; sağlayıcıdan bağımsızdır.
- **SMS sağlayıcısı yokken (bugünkü durum)**: yeni numara doğrulanamayacağı için telefon değişikliği kapalıdır
  (`phoneChangeAvailable: false`, uç 503 döner). Ekranda destek adresi gösterilir; numarayı yönetim
  `PATCH /admin/users/:id` ile değiştirir. `PHONE_OTP_PROVIDER` bağlanınca başka değişiklik gerekmeden açılır.
- Yönetici görünümündeyken (hesaba geçiş) e-posta ve telefon değiştirilemez (403).

## Telefon sağlayıcısı (sonradan bağlanacak)

Sağlayıcı `PHONE_OTP_PROVIDER` ortam değişkeniyle seçilir. Tanımlı değilse telefon adımı ekranda
görünmez. Değişkenler cPanel → *Setup Node.js App* → API uygulaması → *Environment variables*
bölümüne eklenir, sonra **Restart**.

### Netgsm SMS

1. Netgsm hesabı aç, SMS başlığını (ör. `EVDENEVENKL`) onaylat, **OTP SMS** paketini etkinleştir.
2. Netgsm panelinde API alt kullanıcısı oluştur ve sunucunun IP adresine izin ver.
3. Ortam değişkenleri:
   - `PHONE_OTP_PROVIDER` = `netgsm`
   - `NETGSM_USERCODE` = abone numarası ya da API alt kullanıcısı
   - `NETGSM_PASSWORD` = API şifresi
   - `NETGSM_HEADER` = onaylı SMS başlığı
4. Kendi numaranla dene. Hata olursa `Sentry` ve API logunda `Netgsm <kod>: <açıklama>` görünür.

SMS metni Türkçe karakter içermez (OTP hattı desteklemiyor) ve `@evdenevenakliyat.app #123456`
satırıyla biter: Android Chrome kodu ekrandaki alana kendisi doldurur (WebOTP), iPhone klavyesi öneri olarak gösterir.

> Netgsm entegrasyonu Netgsm'in REST v2 OTP ucuna (`/sms/rest/v2/otp`) göre yazıldı, gerçek hesapla
> henüz denenmedi. Hesap açılınca ilk gönderimi birlikte kontrol edelim.

### WhatsApp (Meta WhatsApp Cloud API)

1. [Meta Business](https://business.facebook.com) hesabı aç, işletmeyi doğrulat.
2. WhatsApp Business hesabına telefon numarası ekle (o numara normal WhatsApp'ta kullanılamaz).
3. *Message templates* → **Authentication** kategorisinde `dogrulama_kodu` adlı, dili **Türkçe**
   olan, **Copy code** düğmeli bir şablon oluştur ve onaylat.
4. Kalıcı erişim anahtarı için *System users* → anahtar oluştur (`whatsapp_business_messaging` izni).
5. Ortam değişkenleri:
   - `PHONE_OTP_PROVIDER` = `whatsapp`
   - `WHATSAPP_TOKEN` = erişim anahtarı
   - `WHATSAPP_PHONE_NUMBER_ID` = numaranın *Phone number ID* değeri
   - isteğe bağlı `WHATSAPP_OTP_TEMPLATE` (varsayılan `dogrulama_kodu`), `WHATSAPP_OTP_LANGUAGE` (varsayılan `tr`)

## E-posta

Bildirimlerle aynı Brevo hesabını kullanır (`BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`;
bkz. [bildirimler.md](bildirimler.md)). Kod e-postası kullanıcının bildirim tercihlerinden etkilenmez.
Konu satırında kod yer aldığı için Gmail "Kodu kopyala" düğmesini kendisi gösterir.
E-postada bilerek bağlantı yok: e-posta uygulaması bağlantıyı oturumun açık olmadığı başka bir
tarayıcıda açabiliyor. Kod büyük ve tek dokunuşla seçilir; doğrulama ekranındaki "Kodu yapıştır"
düğmesi panodaki kodu alana yazar ve formu gönderir.

`BREVO_API_KEY` yoksa canlıda (`NODE_ENV=production`) kod gönderilemez ve kullanıcı hata görür;
geliştirmede kod API loguna yazılır.

## Geliştirme ve testler

- `VERIFICATION_TEST_CODE=424242` tüm kodları sabitler (tarayıcı testleri bunu kullanır).
  `NODE_ENV=production` iken yok sayılır.
- `PHONE_OTP_PROVIDER=log` telefon adımını geliştirmede açar; kod loga yazılır. Canlıda yok sayılır.

## Kontrol

```sql
SELECT channel, target, attempts, expiresAt, consumedAt, createdAt
FROM VerificationCode ORDER BY createdAt DESC LIMIT 20;
```

## Şifremi unuttum

Ekran: `/sifre-sifirla` (giriş ve kayıt sayfalarındaki "Şifremi unuttum" bağlantısı). API:
`POST /v1/auth/forgot-password` (`email`) ve `POST /v1/auth/reset-password` (`email`, `code`, `password`).

- Kullanıcı e-posta adresini yazar; hesap varsa adrese **6 haneli kod** gider. Yanıt her durumda aynıdır
  (adresin kayıtlı olup olmadığı bu uçtan anlaşılmaz). E-postada bağlantı yoktur, kod ekrana yapıştırılır.
- Kod **15 dakika** geçerli ve **tek kullanımlıktır**; 5 hatalı denemede kilitlenir. Kullanıldıktan ya da
  süresi dolduktan sonra yeni kod istenmelidir. 60 saniye ve günde 10 kod sınırı doğrulama kodlarıyla aynıdır
  ama ayrı sayılır (`VerificationCode.channel = PASSWORD_RESET`); bekleyen e-posta doğrulama kodu geçersiz olmaz.
- Şifre değişince hesabın **tüm oturumları kapanır**, kullanıcı giriş sayfasına yeni şifreyle döner.
  Kod e-postaya gittiği için e-posta adresi de doğrulanmış sayılır. Google/Apple ile açılmış hesaplar da
  böylece şifre belirleyebilir.
- Denetim kaydı: `password_reset.request` (kod gönderildi) ve `password_reset.complete` (şifre değişti).
- Hesabında e-posta olmayan kullanıcı destek@evdenevenakliyat.app'e yazar; yönetici şifreyi yönetim ekranından belirler.
