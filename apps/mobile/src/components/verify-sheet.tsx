import Ionicons from '@expo/vector-icons/Ionicons';
import type { ContactVerification } from '@nakliyat/api-client';
import { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Notice } from '@/components/ui';
import { VerificationSteps, codeTarget } from '@/components/verification-steps';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { colors } from '@/theme';

/**
 * Ekrandan ayrılmadan hesap doğrulama penceresi: kodu gönder ve gir aynı yerde. Tamamlanınca oturumdaki
 * kullanıcı yenilenir, pencere kapanır ve onVerified çağrılır (ör. teklif formu açılır).
 */
export function VerifySheet({
  visible,
  title = 'Hesabını doğrula',
  intro,
  onClose,
  onVerified,
}: {
  visible: boolean;
  title?: string;
  intro: string;
  onClose: () => void;
  onVerified?: () => void;
}) {
  const { reload: reloadSession } = useSession();
  const [status, setStatus] = useState<ContactVerification | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Her açılışta güncel durum: kod daha önce gönderildiyse doğrudan kod alanı gelir
  useEffect(() => {
    if (!visible) return;
    setError(null);
    api
      .request<ContactVerification>('/auth/verification')
      .then(setStatus)
      .catch((e) => setError(e instanceof Error ? e.message : 'Bağlantı kurulamadı.'));
  }, [visible]);

  async function apply(next: ContactVerification) {
    setStatus(next);
    if (!next.complete) return;
    await reloadSession();
    onClose();
    onVerified?.();
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.zinc50 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: colors.zinc200,
            backgroundColor: colors.white,
          }}
        >
          <AppText weight="bold" accessibilityRole="header" numberOfLines={2} style={{ flex: 1, fontSize: 17 }}>
            {title}
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={8} onPress={onClose}>
            <Ionicons name="close" size={26} color={colors.zinc900} />
          </Pressable>
        </View>
        <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14 }}>
          <AppText style={{ color: colors.zinc900 }}>{intro}</AppText>
          {error ? <Notice>{error}</Notice> : null}
          {status ? <VerificationSteps status={status} onStatus={apply} /> : error ? null : <AppText style={{ color: colors.zinc600 }}>Yükleniyor…</AppText>}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/**
 * Doğrulanmamış firmaya panelin en üstünde gözden kaçmayan turuncu kart; düğme doğrulama penceresini açar.
 * Kullanıcı doğrulanmışsa ya da firması yönetimce onaylıysa (sunucu verified=true döner) hiçbir şey göstermez.
 */
export function VerifyBanner() {
  const { state, reload } = useSession();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const unverified = state.status === 'signedIn' && !state.user.verified;

  useEffect(() => {
    if (!unverified) return;
    // Oturum firma onayından önce açılmış olabilir: yönetimin onayladığı firma doğrulanmış sayılır, kart kalkar
    api
      .me()
      .then((me) => (me.verified ? reload() : undefined))
      .catch(() => undefined);
    api
      .request<ContactVerification>('/auth/verification')
      .then((s) => setTarget(codeTarget(s)))
      .catch(() => undefined);
  }, [unverified, reload]);

  if (!unverified) return null;
  return (
    <View
      testID="verify-banner"
      style={{ borderWidth: 2, borderColor: colors.accent500, backgroundColor: colors.accent50, borderRadius: 16, padding: 16, gap: 10 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.accent500, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="shield-checkmark" size={22} color={colors.brand900} />
        </View>
        <AppText weight="bold" accessibilityRole="header" style={{ flex: 1, fontSize: 17, lineHeight: 22 }}>
          Teklif vermek için önce hesabını doğrula
        </AppText>
      </View>
      <AppText style={{ color: colors.zinc900 }}>
        Doğrulanmamış hesap teklif gönderemez. {target ?? 'E-posta adresine'} 6 haneli bir kod göndereceğiz, kodu burada girersin. 1 dakika sürer.
      </AppText>
      <Button title="Şimdi doğrula" kind="accent" icon="shield-checkmark-outline" onPress={() => setOpen(true)} />
      <VerifySheet
        visible={open}
        intro="Kodu gönder, gelen 6 haneyi aşağıya yaz. Doğrulanınca hemen teklif verebilirsin."
        onClose={() => setOpen(false)}
      />
    </View>
  );
}
