import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDialog } from '@/components/dialog';
import { AppText, LogoMark } from '@/components/ui';
import { useSession, useUser } from '@/lib/session';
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

/** Oturum açık ekranların ortak kabuğu: üstte işaret + ad + çıkış, altta yenilenebilir içerik. */
export function PanelScreen({
  title,
  onRefresh,
  form,
  children,
}: {
  title: string;
  onRefresh?: () => Promise<unknown>;
  /** Form ekranı: odaklanan alan klavyenin üstüne kayar */
  form?: boolean;
  children: ReactNode;
}) {
  const user = useUser();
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
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.zinc200,
          backgroundColor: colors.white,
        }}
      >
        <LogoMark size={32} />
        <AppText weight="semibold" numberOfLines={1} style={{ flex: 1 }}>
          {user.fullName}
        </AppText>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={confirmSignOut} style={{ paddingVertical: 6 }}>
          <AppText weight="medium" style={{ color: colors.zinc600 }}>
            Çıkış
          </AppText>
        </Pressable>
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

/** Liste boşken gösterilen kısa açıklama */
export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 16, gap: 6 }}>
      <AppText weight="semibold" style={{ fontSize: 16, textAlign: 'center' }}>
        {title}
      </AppText>
      <AppText style={{ color: colors.zinc600, textAlign: 'center' }}>{text}</AppText>
    </View>
  );
}
