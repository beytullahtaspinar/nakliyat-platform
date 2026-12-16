import Ionicons from '@expo/vector-icons/Ionicons';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Image, Modal, Platform, Pressable, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button } from '@/components/ui';
import { APP_VERSION, checkForUpdate, isSnoozed, openStore, snooze, type UpdateCheck } from '@/lib/app-update';
import { variant } from '@/lib/variant';
import { colors, radius } from '@/theme';

const RECHECK_MS = 6 * 60 * 60 * 1000;
/** Türkçe ekleriyle mağaza adı */
const STORE = Platform.OS === 'ios' ? { at: "App Store'da", from: "App Store'dan" } : { at: "Google Play'de", from: "Google Play'den" };

/**
 * Uygulamanın en dışında durur. Yeni sürüm varsa alttan "Güncelle / Sonra" penceresi açar;
 * zorunlu güncellemede uygulamanın yerine güncelleme ekranı gösterir. Kontrol uygulamayı beklemez.
 */
export function UpdateGate({ children }: { children: ReactNode }) {
  const [update, setUpdate] = useState<UpdateCheck | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const lastCheck = useRef(0);

  const run = useCallback(async () => {
    lastCheck.current = Date.now();
    const result = await checkForUpdate();
    if (!result) {
      setUpdate(null);
      return;
    }
    if (result.status === 'optional' && result.latestVersion && (await isSnoozed(result.latestVersion))) return;
    setUpdate(result);
    setSheetOpen(result.status === 'optional');
  }, []);

  useEffect(() => {
    void run();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastCheck.current > RECHECK_MS) void run();
    });
    return () => sub.remove();
  }, [run]);

  if (update?.status === 'required') return <RequiredUpdateScreen update={update} />;

  return (
    <>
      {children}
      <OptionalUpdateSheet
        update={sheetOpen ? update : null}
        onLater={() => {
          if (update?.latestVersion) void snooze(update.latestVersion);
          setSheetOpen(false);
        }}
        onUpdate={() => {
          setSheetOpen(false);
          void openStore();
        }}
      />
    </>
  );
}

function OptionalUpdateSheet({ update, onLater, onUpdate }: { update: UpdateCheck | null; onLater: () => void; onUpdate: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={update !== null} transparent animationType="slide" statusBarTranslucent onRequestClose={onLater}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityLabel="Kapat"
          onPress={onLater}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
          }}
        />
        {update ? (
          <View
            accessibilityViewIsModal
            style={{
              backgroundColor: colors.white,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              paddingHorizontal: 20,
              paddingTop: 10,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
              gap: 16,
            }}
          >
            <View
              style={{
                alignSelf: 'center',
                width: 40,
                height: 4,
                borderRadius: 2,
                backgroundColor: colors.zinc200,
              }}
            />
            <View
              style={{
                flexDirection: 'row',
                gap: 14,
                alignItems: 'flex-start',
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: radius.md,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: colors.accent50,
                }}
              >
                <Ionicons name="sparkles" size={26} color={colors.accent500} />
              </View>
              <View style={{ flex: 1, gap: 4, paddingTop: 2 }}>
                <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 19, lineHeight: 25 }}>
                  Yeni sürüm hazır
                </AppText>
                <AppText style={{ color: colors.zinc600 }}>
                  {`Sürüm ${update.latestVersion} ${STORE.at}. Güncelleyerek yeni özellikleri ve düzeltmeleri al.`}
                </AppText>
              </View>
            </View>
            {update.notes ? <Notes text={update.notes} /> : null}
            <View style={{ gap: 10 }}>
              <Button title="Güncelle" kind="accent" icon="arrow-down-circle" onPress={onUpdate} />
              <Button title="Sonra" kind="secondary" onPress={onLater} />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function RequiredUpdateScreen({ update }: { update: UpdateCheck }) {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  const tint = variant === 'firma' ? colors.accent500 : colors.brand700;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.zinc50 }}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 18 }}>
        <Image source={require('../../assets/logo.png')} resizeMode="contain" style={{ width: 200, height: 37, alignSelf: 'center' }} />
        <View
          style={{
            alignSelf: 'center',
            width: 84,
            height: 84,
            borderRadius: 42,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.white,
            borderWidth: 1,
            borderColor: colors.zinc200,
          }}
        >
          <Ionicons name="cloud-download-outline" size={40} color={tint} />
        </View>
        <View style={{ gap: 8 }}>
          <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30, textAlign: 'center' }}>
            Güncellemen gerekiyor
          </AppText>
          <AppText style={{ color: colors.zinc600, textAlign: 'center' }}>
            {`Kullandığın sürüm (${APP_VERSION}) artık desteklenmiyor. Devam etmek için ${STORE.from} en son sürümü (${update.latestVersion}) yükle. Hesabın ve bilgilerin olduğu gibi kalır.`}
          </AppText>
        </View>
        {update.notes ? <Notes text={update.notes} /> : null}
        <Button title="Şimdi güncelle" kind="accent" icon="arrow-down-circle" onPress={() => void openStore()} />
      </View>
    </SafeAreaView>
  );
}

function Notes({ text }: { text: string }) {
  return (
    <View
      style={{
        backgroundColor: colors.brand50,
        borderRadius: radius.md,
        padding: 14,
        gap: 4,
      }}
    >
      <AppText weight="semibold" style={{ color: colors.brand900 }}>
        Yenilikler
      </AppText>
      <AppText style={{ color: colors.brand900 }}>{text}</AppText>
    </View>
  );
}
