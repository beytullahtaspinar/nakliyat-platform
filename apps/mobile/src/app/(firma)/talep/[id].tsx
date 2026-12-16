import Ionicons from '@expo/vector-icons/Ionicons';
import type { CompanyProfile, CompanyRequestDetail } from '@nakliyat/api-client';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useDialog } from '@/components/dialog';
import { MediaStrip, QuoteContact } from '@/components/booking-bits';
import { DetailScreen, Section } from '@/components/panel';
import { QuoteSheet } from '@/components/quote-form';
import { AppText, Badge, Button, Notice } from '@/components/ui';
import { VerifySheet } from '@/components/verify-sheet';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import {
  daysText,
  daysUntil,
  distanceText,
  floorLabel,
  formatCredits,
  formatMoney,
  homeTypeLabel,
  isHeavyFloor,
  place,
  QUOTE_STATUS,
  quoteBadgeText,
  requestFlags,
  route,
  VEHICLE_LABELS,
  type RequestFlag,
} from '@/lib/requests';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { colors } from '@/theme';

/** Dikkat kutusunda her işaretin açıklaması: firma neden önemli olduğunu tek satırda görsün */
function flagHint(flag: RequestFlag, request: CompanyRequestDetail): string | null {
  switch (flag.key) {
    case 'acil':
      return 'Ekip ve aracını bu tarihe ayırabileceğinden emin ol.';
    case 'cikis-kat':
    case 'varis-kat':
      return 'Eşyalar merdivenden taşınacak; ekip ve süreyi buna göre hesapla.';
    case 'ozel':
      return request.specialItems.join(', ');
    case 'Paketleme':
      return 'Müşteri eşyalarının paketlenmesini istiyor.';
    case 'Söküm/kurulum':
      return 'Müşteri mobilyaların sökülüp kurulmasını istiyor.';
    case 'Depolama':
      return 'Müşteri eşyaların bir süre depoda kalmasını istiyor.';
    default:
      return null;
  }
}

/** Sitedeki /firma-paneli/talepler/[id]: talep ayrıntısı ve teklif formu */
export default function RequestScreen() {
  const dialog = useDialog();
  // teklif=1: listedeki "Teklif ver" düğmesinden gelindi, teklif ekranı hemen açılır
  const { id, teklif } = useLocalSearchParams<{ id: string; teklif?: string }>();
  const { data: request, error, reload } = useApi<CompanyRequestDetail>(`/company/requests/${encodeURIComponent(id)}`);
  const { data: profile, reload: reloadProfile } = useApi<CompanyProfile>('/company/profile');
  const [notice, setNotice] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [autoOpened, setAutoOpened] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  // Hesabı (e-posta/telefon) doğrulanmamış firma: "Doğrula ve teklif ver" önce kodu ister, sonra teklif formu açılır.
  // Yönetimin onayladığı firma kod girmez (sunucu da istemez); oturum onaydan önce açıldıysa profil belirler.
  const { state } = useSession();
  const needsVerification =
    state.status === 'signedIn' && !state.user.verified && profile?.verificationStatus !== 'VERIFIED';
  const openQuote = () => (needsVerification ? setVerifyOpen(true) : setSheetOpen(true));

  const refresh = () => Promise.all([reload(), reloadProfile()]);

  const canQuote = Boolean(
    request &&
      profile?.verificationStatus === 'VERIFIED' &&
      request.status === 'OPEN' &&
      new Date(request.expiresAt) > new Date() &&
      (request.myQuote ? request.myQuote.status === 'PENDING' : !request.quoteLimitReached),
  );

  useEffect(() => {
    if (teklif === '1' && canQuote && !autoOpened && !request?.myQuote) {
      setAutoOpened(true);
      if (needsVerification) setVerifyOpen(true);
      else setSheetOpen(true);
    }
  }, [teklif, canQuote, autoOpened, request?.myQuote, needsVerification]);

  if (!request) {
    return (
      <DetailScreen backLabel="Geri" onRefresh={refresh}>
        {error ? <Notice>{error}</Notice> : <AppText style={{ color: colors.zinc600 }}>Talep yükleniyor…</AppText>}
      </DetailScreen>
    );
  }

  const quote = request.myQuote;
  const open = request.status === 'OPEN' && new Date(request.expiresAt) > new Date();
  const verified = profile?.verificationStatus === 'VERIFIED';
  const attention = requestFlags(request).filter(
    (f) => !['not', 'medya', 'sehirlerarasi'].includes(f.key) && (open || f.key !== 'acil'),
  );
  const ends = [
    { key: 'cikis', title: 'Çıkış', city: request.fromCityName, district: request.fromDistrictName, floor: request.fromFloor, elevator: request.fromHasElevator },
    { key: 'varis', title: 'Varış', city: request.toCityName, district: request.toDistrictName, floor: request.toFloor, elevator: request.toHasElevator },
  ];
  const facts = [
    {
      label: 'Taşınma tarihi',
      value: formatDate(request.moveDate),
      hint: [open ? daysText(daysUntil(request.moveDate)) : null, request.isDateFlexible ? 'tarih esnek' : 'tarih kesin'].filter(Boolean).join(' · '),
    },
    {
      label: 'Ev tipi',
      value: homeTypeLabel(request.homeType),
      hint: request.estimatedVolumeM3 ? `yaklaşık ${request.estimatedVolumeM3} m³ eşya` : null,
    },
    { label: 'Yol', value: distanceText(request), hint: request.fromCityCode !== request.toCityCode ? 'şehirler arası' : null },
    {
      label: 'Önerilen ekip',
      value: request.estimatedCrew ? `${request.estimatedCrew} kişi` : '—',
      hint: request.estimatedHours ? `yaklaşık ${request.estimatedHours} saat` : null,
    },
  ];
  const services = [
    { label: 'Paketleme', wanted: request.needsPacking },
    { label: 'Mobilya söküm ve kurulumu', wanted: request.needsAssembly },
    { label: 'Depolama', wanted: request.needsStorage },
  ];

  async function saved(message: string) {
    setNotice(message);
    await reload();
  }

  function confirmWithdraw(quoteId: string, creditCost: number) {
    setWithdrawing(true);
    void dialog
      .confirm({
        title: 'Teklif geri çekilsin mi?',
        message: `Teklifin müşterinin listesinden kalkacak ve bu talebe yeniden teklif veremeyeceksin.${
          creditCost > 0 ? ` Bu teklif için düşülen ${formatCredits(creditCost)} iade edilmez.` : ''
        }`,
        confirmLabel: 'Evet, geri çek',
        destructive: true,
        action: () => api.request(`/company/quotes/${quoteId}/withdraw`, { method: 'POST' }),
      })
      .then((ok) => {
        if (ok) void saved('Teklifin geri çekildi.');
      })
      .finally(() => setWithdrawing(false));
  }

  return (
    <DetailScreen
      backLabel="Talepler"
      onRefresh={refresh}
      footer={
        canQuote && !quote ? (
          <Button
            title={
              needsVerification
                ? 'Doğrula ve teklif ver'
                : request.credit.enabled && request.credit.cost > 0
                  ? `Teklif ver (${formatCredits(request.credit.cost)})`
                  : 'Teklif ver'
            }
            kind="accent"
            icon={needsVerification ? 'shield-checkmark-outline' : 'paper-plane-outline'}
            onPress={openQuote}
          />
        ) : undefined
      }
    >
      <View style={{ gap: 8 }}>
        <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28, letterSpacing: -0.3 }}>
          {route(request)}
        </AppText>
        <AppText style={{ color: colors.zinc600, fontSize: 14, lineHeight: 20 }}>
          Talep {formatDate(request.createdAt)} tarihinde açıldı · {request.quoteCount} firma teklif verdi
        </AppText>
        {quote ? (
          <Badge tone={QUOTE_STATUS[quote.status].tone}>{quoteBadgeText(quote)}</Badge>
        ) : open ? (
          <Badge tone="accent">Yeni</Badge>
        ) : null}
      </View>

      {request.customerContact && quote ? (
        <QuoteContact
          quoteId={quote.id}
          label="Müşteri"
          name={request.customerContact.fullName}
          phone={request.customerContact.phone}
          hint={quote?.status === 'ACCEPTED' ? undefined : 'Müşteriyi arayıp teklifini anlatabilirsin. Açık adres kabulden sonra açılır.'}
        />
      ) : null}

      {/* Özet: teklif vermek için gereken her şey tek kartta, büyük yazıyla */}
      <View
        testID="talep-ozet"
        style={{ backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.zinc200, padding: 16, gap: 14 }}
      >
        <SummaryRow icon="calendar-outline" label="Taşınma" value={facts[0].value} hint={facts[0].hint} />
        <SummaryRow icon="home-outline" label="Ev" value={facts[1].value} hint={facts[1].hint} />
        <SummaryRow icon="navigate-outline" label="Yol" value={facts[2].value} hint={facts[2].hint} />
        {ends.map((e) => (
          <SummaryRow
            key={e.key}
            icon={e.key === 'cikis' ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
            label={e.title}
            value={place(e.city, e.district)}
            hint={`${floorLabel(e.floor)}, ${e.elevator ? 'asansör var' : 'asansör yok'}`}
            warn={isHeavyFloor(e.floor, e.elevator)}
          />
        ))}
        <SummaryRow icon="chatbox-ellipses-outline" label="Müşteri notu" value={request.notes || 'Not yok'} muted={!request.notes} long />
        {request.customerContact ? null : (
          <AppText style={{ color: colors.zinc600, fontSize: 14, lineHeight: 20 }}>
            Teklif verdiğinde müşterinin adı ve telefonu açılır; açık adres teklifini kabul ettiğinde açılır.
          </AppText>
        )}
      </View>

      {attention.length > 0 ? (
        <View style={{ backgroundColor: colors.amber50, borderColor: colors.amber300, borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 }}>
          <AppText weight="semibold" style={{ color: colors.amber900 }}>
            Fiyatı etkileyenler: teklif vermeden önce bak
          </AppText>
          {attention.map((f) => {
            const hint = flagHint(f, request);
            return (
              <View key={f.key} style={{ flexDirection: 'row', gap: 10 }}>
                <Ionicons name="alert-circle" size={20} color={colors.amber500} />
                <View style={{ flex: 1 }}>
                  <AppText weight="semibold" style={{ color: colors.amber900 }}>
                    {f.key === 'ozel' ? 'Özel eşya' : f.label}
                  </AppText>
                  {hint ? <AppText style={{ color: colors.amber900, fontSize: 14, lineHeight: 20 }}>{hint}</AppText> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {request.media.length > 0 ? (
        <Section title={`Fotoğraf ve videolar (${request.media.length})`}>
          <MediaStrip media={request.media} />
        </Section>
      ) : null}

      <Section
        title={quote ? 'Teklifin' : 'Teklif ver'}
        description={open ? `Son teklif günü ${formatDate(request.expiresAt)} (${daysText(daysUntil(request.expiresAt))})` : undefined}
      >
        {notice ? <Notice tone="info">{notice}</Notice> : null}
        {quote && quote.status !== 'PENDING' ? (
          <AppText>
            {formatMoney(quote.priceTry)} · {VEHICLE_LABELS[quote.vehicleType]} · {quote.crewSize} kişi
          </AppText>
        ) : !open ? (
          <AppText style={{ color: colors.zinc600 }}>Bu talep artık teklif kabul etmiyor.</AppText>
        ) : !quote && request.quoteLimitReached ? (
          <AppText style={{ color: colors.zinc600 }}>
            Teklif sınırı doldu: bu talebe en fazla {request.quoteLimit} firma teklif verebilir. Bir firma teklifini geri çekerse yeniden açılır.
          </AppText>
        ) : !profile ? null : !verified ? (
          <AppText style={{ color: colors.zinc600 }}>Firman doğrulandıktan sonra bu talebe teklif verebilirsin.</AppText>
        ) : (
          <>
            {quote ? (
              <AppText>
                {formatMoney(quote.priceTry)} · {VEHICLE_LABELS[quote.vehicleType]} · {quote.crewSize} kişi
              </AppText>
            ) : needsVerification ? (
              <View
                testID="quote-verify-hint"
                style={{ borderWidth: 2, borderColor: colors.accent500, backgroundColor: colors.accent50, borderRadius: 12, padding: 12 }}
              >
                <AppText>
                  <AppText weight="bold">Hesabın henüz doğrulanmadı.</AppText> Önce e-postana gelen 6 haneli kodu gir, ardından teklif formu
                  açılır. 1 dakika sürer.
                </AppText>
              </View>
            ) : (
              <AppText style={{ color: colors.zinc600 }}>
                Alttaki turuncu "Teklif ver" düğmesine bas, fiyatını yaz ve gönder.
                {request.credit.enabled && request.credit.cost > 0 ? ` Bu teklif ${formatCredits(request.credit.cost)}.` : ''}
              </AppText>
            )}
            {/* Yeni teklifte ana düğme ekranın altında sabit; burada ikinci kez gösterilmez */}
            {quote ? (
              <Button
                title={needsVerification ? 'Doğrula ve düzenle' : 'Teklifi düzenle'}
                kind="secondary"
                icon={needsVerification ? 'shield-checkmark-outline' : 'create-outline'}
                onPress={openQuote}
              />
            ) : null}
            {quote ? (
              <View style={{ borderTopWidth: 1, borderTopColor: colors.zinc200, paddingTop: 12 }}>
                <Button title="Teklifi geri çek" kind="secondary" loading={withdrawing} onPress={() => confirmWithdraw(quote.id, quote.creditCost)} />
              </View>
            ) : null}
          </>
        )}
      </Section>
      <Collapsible title="Diğer ayrıntılar" hint="Önerilen ekip, istenen hizmetler, özel eşyalar">
        <SummaryRow icon="people-outline" label="Önerilen ekip" value={facts[3].value} hint={facts[3].hint} />
        <View style={{ gap: 8 }}>
          {services.map((s) => (
            <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name={s.wanted ? 'checkmark-circle' : 'close-circle'} size={20} color={s.wanted ? colors.accent500 : colors.zinc300} />
              <AppText weight={s.wanted ? 'semibold' : 'regular'} style={{ color: s.wanted ? colors.zinc900 : colors.zinc600 }}>
                {s.label}
                {s.wanted ? '' : ' (istemiyor)'}
              </AppText>
            </View>
          ))}
        </View>
        <AppText weight="semibold">Özel eşyalar</AppText>
        {request.specialItems.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {request.specialItems.map((item) => (
              <Badge key={item} tone="warning">
                {item}
              </Badge>
            ))}
          </View>
        ) : (
          <AppText style={{ color: colors.zinc600 }}>Müşteri özel eşya belirtmedi.</AppText>
        )}
        {request.media.length === 0 ? <AppText style={{ color: colors.zinc600 }}>Müşteri fotoğraf veya video eklemedi.</AppText> : null}
      </Collapsible>
      {canQuote ? (
        // Kayıttan sonra form yeni değerlerle açılsın
        <QuoteSheet
          key={quote ? `${quote.id}:${quote.priceTry}:${quote.vehicleType}:${quote.crewSize}` : 'yeni'}
          visible={sheetOpen}
          request={request}
          quote={quote}
          onClose={() => setSheetOpen(false)}
          onSaved={saved}
        />
      ) : null}
      {canQuote && needsVerification ? (
        <VerifySheet
          visible={verifyOpen}
          title="Teklif vermeden önce hesabını doğrula"
          intro="Kodu gönder, gelen 6 haneyi gir. Doğrulanınca teklif formu kendiliğinden açılır."
          onClose={() => setVerifyOpen(false)}
          onVerified={() => setSheetOpen(true)}
        />
      ) : null}
    </DetailScreen>
  );
}

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Özet kartının satırı: solda simge, üstte küçük etiket, altta büyük değer */
function SummaryRow({
  icon,
  label,
  value,
  hint,
  warn,
  muted,
  long,
}: {
  icon: IconName;
  label: string;
  value: string;
  hint?: string | null;
  warn?: boolean;
  muted?: boolean;
  /** Uzun metin (müşteri notu): kalın değil, normal yazı */
  long?: boolean;
}) {
  return (
    <View accessible accessibilityLabel={[label, value, hint].filter(Boolean).join(', ')} style={{ flexDirection: 'row', gap: 12 }}>
      <Ionicons name={icon} size={24} color={colors.brand700} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <AppText weight="medium" style={{ color: colors.zinc600, fontSize: 14, lineHeight: 20 }}>
          {label}
        </AppText>
        <AppText weight={muted || long ? 'regular' : 'semibold'} style={{ fontSize: 17, lineHeight: 24, color: muted ? colors.zinc600 : colors.zinc900 }}>
          {value}
        </AppText>
        {hint ? (
          <AppText weight={warn ? 'semibold' : 'regular'} style={{ fontSize: 15, lineHeight: 22, color: warn ? colors.amber900 : colors.zinc600 }}>
            {warn ? '! ' : ''}
            {hint}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

/** Kapalı başlayan bölüm: ikincil bilgiler ekranı uzatmasın, istenince açılsın */
function Collapsible({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.zinc200 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ flex: 1 }}>
          <AppText weight="semibold" style={{ fontSize: 17 }}>
            {title}
          </AppText>
          {hint && !open ? <AppText style={{ color: colors.zinc600, fontSize: 14, lineHeight: 20 }}>{hint}</AppText> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.brand700} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>{children}</View> : null}
    </View>
  );
}
