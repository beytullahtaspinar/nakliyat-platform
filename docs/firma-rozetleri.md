# Firma rozetleri

Müşterinin teklifleri karşılaştırırken firmaya güvenmesini kolaylaştıran üç rozet. Rozetler veritabanında
saklanmaz; her istekte güncel veriden hesaplanır, koşul sağlanmazsa kendiliğinden kalkar.

| Rozet | Koşul |
| --- | --- |
| Belgeleri onaylı | Firma doğrulanmış; K3 veya L1 yetki belgesi ve vergi levhası onaylı; yetki belgesinin süresi geçerli. Yönetimin elle onayladığı firmada sisteme hiç yüklenmemiş belge onaylı sayılır; süresi dolmuş onaylı belge sayılmaz |
| Hızlı yanıt | Son 90 günde en az 5 teklif; talebin yayına girmesinden teklife kadar geçen ortanca süre ≤ 3 saat |
| Yüksek puanlı | Yayındaki en az 5 yorumda ortalama ≥ 4,5 |

- Kurallar: `apps/api/src/companies/badge-rules.ts`, hesaplama: `company-badges.service.ts`.
- Yanıt süresi `MovingRequest.publishedAt` alanından ölçülür (taslak talep doğrulama bitince yayına girer).
- Görünür olduğu yerler: müşterinin teklif listesi (`GET /requests/:id/quotes` → `company.badges`),
  herkese açık firma sayfası (`GET /companies/:id` → `badges`), firma paneli (`GET /company/profile/badges`,
  başlıkta kazanılanlar, Değerlendirmeler sayfasında ilerleme).
- Belge rozeti olan firmada ayrıca "Doğrulanmış firma" etiketi gösterilmez (rozet doğrulamayı kapsar).
- Metinler: `apps/web/src/lib/badges.ts`; eşik değişirse ikisi birlikte güncellenmeli.

## Teklif kartında güven bilgisi (yeni firmalar için)

`GET /requests/:id/quotes` → `company` ayrıca şunları taşır:

- `verifiedDocuments`: onaylı sayılan zorunlu belgeler (kart altında yeşil ✓ listesi), `verifiedVehicles`: onaylı araç sayısı.
- `memberSince`: onay tarihi (yoksa kayıt). Yorumu olmayan firmada "Henüz yorum yok" yerine "Yeni firma · Kasım 2026 ayından beri platformda".
- `servesCityName`: firmanın merkezi talebin ilinde değilse hizmet verdiği talep ili: "Uşak merkezli · İstanbul'a hizmet veriyor"
  (`apps/api/src/quotes/quote-trust.ts`).
- Açık talepte teklif listesinin üstünde platform güvencesi notu. Telefon/adres gösterilmez, sahte yorum/puan yok.
