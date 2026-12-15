import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDialog } from '@/components/dialog';
import { AppText, Button, Notice } from '@/components/ui';
import { useSession } from '@/lib/session';
import { variant } from '@/lib/variant';
import { colors } from '@/theme';

/** Çıkış onayı; panel başlığı ve hesap sekmeleri aynı pencereyi kullanır */
export function useSignOutPrompt() {
  const { signOut } = useSession();
  const dialog = useDialog();
  return () =>
    void dialog.confirm({
      title: 'Çıkış yapılsın mı?',
      message: 'Bu cihazdaki oturumun kapanacak ve bildirimler bu telefona gelmeyecek.',
      confirmLabel: 'Çıkış yap',
      icon: 'log-out-outline',
      action: signOut,
    });
}

const LOGO = require('../../assets/logo.png');
const LOGO_RATIO = 1200 / 222;

/**
 * Oturum açık ekranların ortak kabuğu: üstte logo, altta yenilenebilir içerik.
 * Firma uygulamasında üst çubukta "Çıkış" yok (yanlışlıkla basılmasın); çıkış Hesap sekmesinde.
 * Hesap sekmesi olmayan ekranlar (ör. firma bilgisi formu) `signOut` ile gösterir.
 */
export function PanelScreen({
  title,
  onRefresh,
  form,
  signOut,
  children,
}: {
  title: string;
  onRefresh?: () => Promise<unknown>;
  /** Form ekranı: odaklanan alan klavyenin üstüne kayar */
  form?: boolean;
  /** Üst çubukta "Çıkış" gösterilsin mi (varsayılan: yalnız müşteri uygulamasında) */
  signOut?: boolean;
  children: ReactNode;
}) {
  const showSignOut = signOut ?? variant !== 'firma';
  const Scroll = form ? KeyboardAwareScrollView : ScrollView;
  const confirmSignOut = useSignOutPrompt();
  const [refreshing, setRefreshing] = useState(false);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.zinc50 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 20,
          minHeight: 56,
          borderBottomWidth: 1,
          borderBottomColor: colors.zinc200,
          backgroundColor: colors.white,
        }}
      >
        <View style={{ flex: 1 }}>
          <Image
            source={LOGO}
            accessible
            accessibilityRole="image"
            accessibilityLabel="Evden Eve Nakliyat"
            style={{ width: 34 * LOGO_RATIO, height: 34 }}
            resizeMode="contain"
          />
        </View>
        {showSignOut ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={confirmSignOut} style={{ minHeight: 44, justifyContent: 'center' }}>
            <AppText weight="medium" style={{ color: colors.zinc600 }}>
              Çıkış
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <Scroll
        bottomOffset={form ? 24 : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.brand700}
              colors={[colors.brand700]}
              onRefresh={() => {
                setRefreshing(true);
                void onRefresh().finally(() => setRefreshing(false));
              }}
            />
          ) : undefined
        }
      >
        <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30, letterSpacing: -0.4 }}>
          {title}
        </AppText>
        {children}
      </Scroll>
    </SafeAreaView>
  );
}

/** Listeden açılan ayrıntı ekranı: üstte geri düğmesi, altta yenilenebilir ve klavyeye göre kayan içerik. */
export function DetailScreen({
  backLabel,
  onRefresh,
  footer,
  children,
}: {
  backLabel: string;
  onRefresh?: () => Promise<unknown>;
  /** Ekranın altında sabit duran alan (ör. ana eylem düğmesi) */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [refreshing, setRefreshing] = useState(false);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.zinc50 }}>
      <BackHeader label={backLabel} />
      {/* Odaklanan alan klavyenin üstüne kayar (Android'de kenardan kenara düzende de) */}
      <KeyboardAwareScrollView
        bottomOffset={24}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48 }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.brand700}
              colors={[colors.brand700]}
              onRefresh={() => {
                setRefreshing(true);
                void onRefresh().finally(() => setRefreshing(false));
              }}
            />
          ) : undefined
        }
      >
        {children}
      </KeyboardAwareScrollView>
      {footer ? (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={{ backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.zinc200 }}>
          <View style={{ paddingHorizontal: 16, paddingVertical: 10 }}>{footer}</View>
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

/** Ayrıntı ekranlarının üst çubuğu: geri düğmesi, isteğe bağlı başlık */
export function BackHeader({ label, title, right }: { label: string; title?: string; right?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: colors.zinc200,
        backgroundColor: colors.white,
        paddingRight: 16,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Geri: ${label}`}
        hitSlop={8}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, minHeight: 52 }}
      >
        <Ionicons name="chevron-back" size={22} color={colors.brand700} />
        {title ? null : (
          <AppText weight="semibold" style={{ color: colors.brand700 }}>
            {label}
          </AppText>
        )}
      </Pressable>
      {title ? (
        <AppText weight="semibold" numberOfLines={1} accessibilityRole="header" style={{ flex: 1, fontSize: 16 }}>
          {title}
        </AppText>
      ) : null}
      {right ? <View style={{ marginLeft: 'auto' }}>{right}</View> : null}
    </View>
  );
}

/** Ekran içi bölüm: başlık, isteğe bağlı açıklama, kart içinde içerik */
export function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24 }}>
        {title}
      </AppText>
      {description ? <AppText style={{ color: colors.zinc600, fontSize: 14, lineHeight: 20 }}>{description}</AppText> : null}
      <View
        style={{ backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.zinc200, padding: 16, gap: 12 }}
      >
        {children}
      </View>
    </View>
  );
}

/** Liste boşken gösterilen kısa açıklama; verilirse altında ne yapılacağını gösteren tek düğme */
export function EmptyState({
  title,
  text,
  icon,
  action,
}: {
  title: string;
  text: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  action?: { label: string; onPress: () => void };
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 16, gap: 8 }}>
      {icon ? (
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.brand50, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}>
          <Ionicons name={icon} size={30} color={colors.brand700} />
        </View>
      ) : null}
      <AppText weight="semibold" style={{ fontSize: 17, lineHeight: 24, textAlign: 'center' }}>
        {title}
      </AppText>
      <AppText style={{ color: colors.zinc600, textAlign: 'center' }}>{text}</AppText>
      {action ? (
        <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
          <Button title={action.label} kind="secondary" onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * Liste yüklenirken dönen gösterge, yüklenemezse "Tekrar dene" düğmeli hata kutusu.
 * Veri geldiyse hiçbir şey göstermez (aşağı çekip yenilemede eski liste ekranda kalır).
 */
export function LoadState({
  loading,
  error,
  hasData,
  onRetry,
}: {
  loading: boolean;
  error: string | null;
  hasData: boolean;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <View style={{ gap: 10 }}>
        <Notice>{error}</Notice>
        <Button title="Tekrar dene" kind="secondary" icon="refresh" loading={loading} onPress={onRetry} />
      </View>
    );
  }
  if (loading && !hasData) {
    return (
      <View accessibilityLabel="Yükleniyor" accessibilityLiveRegion="polite" style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
        <ActivityIndicator size="large" color={colors.brand700} />
        <AppText style={{ color: colors.zinc600 }}>Yükleniyor…</AppText>
      </View>
    );
  }
  return null;
}
