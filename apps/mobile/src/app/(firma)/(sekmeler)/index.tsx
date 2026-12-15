import Ionicons from '@expo/vector-icons/Ionicons';
import type { CompanyCreditSummary, CompanyOverview, UnreadMessages } from '@nakliyat/api-client';
import { router, type Href } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { LoadState, PanelScreen } from '@/components/panel';
import { PushPrompt } from '@/components/push-prompt';
import { VerifyBanner } from '@/components/verify-sheet';
import { AppText, Card } from '@/components/ui';
import { formatTry } from '@/lib/format';
import { formatCredits } from '@/lib/requests';
import { CAN_LINK_TO_TOPUP } from '@/lib/topup';
import { useApi } from '@/lib/use-api';
import { colors } from '@/theme';

/** Firma panosu: sitedeki /firma-paneli özetinin mobil karşılığı */
export default function CompanyHome() {
  const { data, error, loading, reload } = useApi<CompanyOverview>('/company/overview');
  const { data: credits, reload: reloadCredits } = useApi<CompanyCreditSummary>('/company/credits');
  const { data: unread, reload: reloadUnread } = useApi<UnreadMessages>('/messages/unread');
  const showCredits = credits ? credits.enabled || credits.balance > 0 : false;
  const low = credits ? credits.enabled && credits.balance < credits.lowBalanceThreshold : false;

  return (
    <PanelScreen title="Pano" onRefresh={() => Promise.all([reload(), reloadCredits(), reloadUnread()])}>
      <VerifyBanner />
      <LoadState loading={loading} error={error} hasData={data !== null} onRetry={() => void reload()} />
      {data ? <TodoCard overview={data} unread={unread?.total ?? 0} lowCredits={low} /> : null}
      <PushPrompt text="Yeni talep geldiğinde ve müşteri mesaj yazdığında telefonuna bildirim düşsün." />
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

type IconName = ComponentProps<typeof Ionicons>['name'];
type Todo = { key: string; icon: IconName; text: string; to: Href; main?: boolean };

/**
 * Panonun en üstündeki "Şimdi yap" kartı: rakamları yorumlamak yerine yapılacak işi tek dokunuşla açar.
 * Yeni talep varsa ilk satır turuncu ana düğmedir; hiçbir şey yoksa ne zaman haber verileceğini söyler.
 */
function TodoCard({ overview: o, unread, lowCredits }: { overview: CompanyOverview; unread: number; lowCredits: boolean }) {
  const todos: Todo[] = [];
  if (o.requests.notQuoted > 0)
    todos.push({ key: 'talep', icon: 'paper-plane', text: `${o.requests.notQuoted} yeni talebe teklif ver`, to: '/talepler', main: true });
  if (unread > 0) todos.push({ key: 'mesaj', icon: 'chatbubbles', text: `${unread} okunmamış mesajı oku`, to: '/isler' });
  if (o.bookings.next7Days > 0) todos.push({ key: 'is', icon: 'calendar', text: `7 gün içinde ${o.bookings.next7Days} taşıman var`, to: '/takvim' });
  if (lowCredits) todos.push({ key: 'kredi', icon: 'wallet', text: 'Kredin azaldı, bakiyene bak', to: '/kredi' });

  return (
    <View style={{ backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.zinc200, padding: 16, gap: 12 }}>
      <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24 }}>
        Şimdi yap
      </AppText>
      {todos.length === 0 ? (
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={28} color={colors.green700} />
          <AppText style={{ flex: 1, color: colors.zinc600 }}>
            Şu an bekleyen işin yok. Hizmet verdiğin illerde yeni talep gelince burada ve bildirimde görürsün.
          </AppText>
        </View>
      ) : (
        todos.map((t) => (
          <Pressable
            key={t.key}
            accessibilityRole="button"
            accessibilityLabel={t.text}
            onPress={() => router.navigate(t.to)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 60,
              paddingHorizontal: 16,
              borderRadius: 12,
              backgroundColor: t.main ? colors.accent500 : pressed ? colors.zinc100 : colors.brand50,
              opacity: pressed && t.main ? 0.85 : 1,
            })}
          >
            <Ionicons name={t.icon} size={24} color={t.main ? colors.brand900 : colors.brand700} />
            <AppText weight="semibold" style={{ flex: 1, fontSize: 17, color: t.main ? colors.brand900 : colors.brand700 }}>
              {t.text}
            </AppText>
            <Ionicons name="chevron-forward" size={22} color={t.main ? colors.brand900 : colors.brand700} />
          </Pressable>
        ))
      )}
    </View>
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
      {hint ? <AppText style={{ fontSize: 14, lineHeight: 20, color: highlight ? colors.brand100 : colors.zinc600 }}>{hint}</AppText> : null}
    </Pressable>
  );
}
