import type { CompanyCreditSummary, CompanyOverview } from '@nakliyat/api-client';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { PanelScreen } from '@/components/panel';
import { PushPrompt } from '@/components/push-prompt';
import { VerifyBanner } from '@/components/verify-sheet';
import { AppText, Card, Notice } from '@/components/ui';
import { formatTry } from '@/lib/format';
import { formatCredits } from '@/lib/requests';
import { CAN_LINK_TO_TOPUP } from '@/lib/topup';
import { useApi } from '@/lib/use-api';
import { colors } from '@/theme';

/** Firma panosu: sitedeki /firma-paneli özetinin mobil karşılığı */
export default function CompanyHome() {
  const { data, error, reload } = useApi<CompanyOverview>('/company/overview');
  const { data: credits, reload: reloadCredits } = useApi<CompanyCreditSummary>('/company/credits');
  const showCredits = credits ? credits.enabled || credits.balance > 0 : false;
  const low = credits ? credits.enabled && credits.balance < credits.lowBalanceThreshold : false;

  return (
    <PanelScreen title="Pano" onRefresh={() => Promise.all([reload(), reloadCredits()])}>
      <VerifyBanner />
      <PushPrompt text="Yeni talep geldiğinde ve müşteri mesaj yazdığında telefonuna bildirim düşsün." />
      {error ? <Notice>{error}</Notice> : null}
      {data ? (
        <>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Stat
              label="Açık talep"
              value={data.requests.open}
              hint={`${data.requests.notQuoted} tanesine teklif vermedin`}
              highlight
              onPress={() => router.navigate('/talepler')}
            />
            <Stat label="Bekleyen teklif" value={data.quotes.pending} onPress={() => router.navigate('/teklifler')} />
          </View>
          {credits && showCredits ? (
            <Pressable
              accessibilityRole="button"
              accessibilityHint="Kredi bakiyesi ve hareketlerini açar"
              onPress={() => router.push('/kredi')}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                borderRadius: 16,
                padding: 16,
                borderWidth: low ? 2 : 1,
                borderColor: low ? colors.amber300 : colors.zinc200,
                backgroundColor: pressed ? colors.zinc100 : colors.white,
              })}
            >
              <View style={{ flex: 1 }}>
                <AppText style={{ color: colors.zinc600 }}>Kredi bakiyen</AppText>
                <AppText weight="bold" style={{ fontSize: 22, lineHeight: 28 }}>
                  {formatCredits(credits.balance)}
                </AppText>
                {low ? <AppText weight="medium" style={{ color: colors.amber900 }}>Bakiyen azaldı</AppText> : null}
              </View>
              <AppText weight="semibold" style={{ color: colors.brand700 }}>
                {CAN_LINK_TO_TOPUP ? 'Kredi yükle' : 'Ayrıntı'}
              </AppText>
            </Pressable>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Stat label="Planlı iş" value={data.bookings.scheduled} hint={`${data.bookings.next7Days} tanesi 7 gün içinde`} />
            <Stat label="Tamamlanan" value={data.bookings.completed} />
          </View>
          <Card>
            <AppText style={{ color: colors.zinc600 }}>Bu ayki iş tutarı</AppText>
            <AppText weight="bold" style={{ fontSize: 26, lineHeight: 32, marginTop: 4 }}>
              {formatTry(data.revenue.thisMonthTry)}
            </AppText>
            <AppText style={{ color: colors.zinc600, marginTop: 4 }}>Geçen ay: {formatTry(data.revenue.lastMonthTry)}</AppText>
          </Card>
          <Card>
            <AppText style={{ color: colors.zinc600 }}>Müşteri puanı</AppText>
            <AppText weight="bold" style={{ fontSize: 26, lineHeight: 32, marginTop: 4 }}>
              {data.rating.count > 0 ? data.rating.average.toFixed(1).replace('.', ',') : '—'}
            </AppText>
            <AppText style={{ color: colors.zinc600, marginTop: 4 }}>{data.rating.count} değerlendirme</AppText>
          </Card>
        </>
      ) : null}
    </PanelScreen>
  );
}

function Stat({
  label,
  value,
  hint,
  highlight,
  onPress,
}: {
  label: string;
  value: number;
  hint?: string;
  highlight?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      style={{
        flex: 1,
        borderRadius: 16,
        padding: 16,
        backgroundColor: highlight ? colors.brand700 : colors.white,
        borderWidth: highlight ? 0 : 1,
        borderColor: colors.zinc200,
      }}
    >
      <AppText style={{ color: highlight ? colors.brand100 : colors.zinc600 }}>{label}</AppText>
      <AppText weight="bold" style={{ fontSize: 30, lineHeight: 36, color: highlight ? colors.white : colors.zinc900 }}>
        {value}
      </AppText>
      {hint ? <AppText style={{ fontSize: 13, lineHeight: 18, color: highlight ? colors.brand100 : colors.zinc500 }}>{hint}</AppText> : null}
    </Pressable>
  );
}
