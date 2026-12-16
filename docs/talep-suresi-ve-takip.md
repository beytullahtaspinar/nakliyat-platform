# Talep süresi ve teklif seçmeyen müşterinin takibi

Kural kaynağı: `apps/api/src/requests/request-rules.ts`, iş: `apps/api/src/requests/request-follow-up.service.ts` (30 dakikada bir).

## Teklif toplama ne zaman kapanır?

`MovingRequest.expiresAt` teklif vermenin ve teklif kabulünün kapandığı andır:

| Talep | Kapanış |
| --- | --- |
| Kesin tarih | Taşınma gününün sonu (TSİ 23:59) |
| "Tarihim esnek" | Taşınma tarihinden **3 gün** sonrasının sonu (`FLEXIBLE_DATE_DAYS`) |
| Her ikisinde üst sınır | Talep açılışından 30 gün (`MAX_OPEN_DAYS`) |

Önceden teklif toplama taşınma gününün başında kapanıyordu ve talep sonsuza kadar "Teklif bekliyor" kalıyordu.
Müşteri tarihi ya da esnekliği değiştirirse (teklif gelmeden) süre yeniden hesaplanır.

## Süre dolumu

`expiresAt` geçen ve teklif seçilmemiş talep (OPEN ya da doğrulama bekleyen taslak) **EXPIRED (Süresi doldu)** olur;
bekleyen teklifleri de EXPIRED olur. Firmaların gelen talepler listesinden kalkar, teklif verilemez, kabul edilemez.
Firmanın "Tekliflerim" ekranında teklif "Süresi doldu" görünür.

Kredi iadesi değişmedi: `credits.refundExpired` (saatlik) süresi son 3 günde dolan talepler için ayardaki oranı
(`expiredRefundPercent`, varsayılan 0) iade eder; artık talep durumu OPEN ya da EXPIRED olabilir. İptal iadesi aynı.

İlk açılışta (migration `20261216120000_talep_suresi_ve_takip`): hâlâ açık taleplerin süresi yeni kurala göre uzatılır
(süresini varsayılan alan bekleyen tekliflerle birlikte); tarihi geçmiş olanlar iş ilk çalıştığında "Süresi doldu" olur.

## Müşteri takibi (TSİ 09:00-21:00, bildirim türü `REQUEST_FOLLOW_UP`)

1. **"Teklifleri değerlendirdin mi?"**: açık talepte ilk geçerli teklifin üzerinden 24 saat geçtiyse ve seçim yoksa, bir kez.
   Teklif sayısı, en uygun fiyat ve son seçim günüyle. Bağlantı `/hesabim/talepler/<id>#teklifler`.
2. **"Taşındın mı? Hangi firmayla?"**: en az bir teklif almış ama seçmemiş talepte taşınma tarihi (esneklik dahil)
   geçince, bir kez. Tarihi 7 günden eski olanlara sorulmaz. Bağlantı `/hesabim/talepler/<id>#tasinma-sorusu`.

Kullanıcı bildirim ayarlarından bu türü e-posta/anlık bildirim için kapatabilir.

## "Taşındın mı?" yanıtı

Talep sayfasında (web ve mobil) dört düğme, tek dokunuş: Platformdaki bir firmayla / Başka bir firmayla / Henüz
taşınmadım / Vazgeçtim. "Platformdaki bir firmayla"dan sonra teklif veren firmalar arasından hangisi olduğu isteğe bağlı
sorulur. Yanıt değiştirilebilir. API: `POST /v1/requests/:id/move-outcome { outcome, companyId? }`; taşınma günü gelmeden
ya da teklifsiz talepte 409.

Yanıtlar `/yonetim/istatistikler` → "Teklif seçmeyenler nasıl taşındı?": dağılım, platform dışı anlaşma oranı,
yanıt oranı ve adı en çok verilen firmalar. Talep ayrıntısında da yanıt görünür. Huniye "Seçilmeden süresi doldu" eklendi.
