import type { ContactVerification } from '@nakliyat/api-client';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { DetailScreen } from '@/components/panel';
import { AppText, Button, Notice } from '@/components/ui';
import { VerificationSteps } from '@/components/verification-steps';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/use-api';
import { colors } from '@/theme';

/** Sitedeki /dogrulama: e-posta kodu (SMS sağlayıcısı bağlıysa telefon kodu da). Doğrulanınca taslak talepler yayına girer. */
export default function VerificationScreen() {
  const { reload: reloadSession } = useSession();
  const { data, error, reload } = useApi<ContactVerification>('/auth/verification');
  const [status, setStatus] = useState<ContactVerification | null>(null);
  const current = status ?? data;

  // Sunucunun döndürdüğü son durum ekranda kalır; tamamlanınca oturumdaki kullanıcı da güncellenir
  async function apply(next: ContactVerification) {
    setStatus(next);
    if (next.complete) await reloadSession();
  }

  return (
    <DetailScreen backLabel="Geri" onRefresh={() => reload().then(() => setStatus(null))}>
      <AppText weight="bold" accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28 }}>
        Hesabını doğrula
      </AppText>
      {error ? <Notice>{error}</Notice> : null}
      {!current ? null : current.complete ? (
        <View style={{ gap: 12 }}>
          <Notice tone="info">Hesabın doğrulandı. Taslak taleplerin firmalara iletildi, teklifleri kabul edebilirsin.</Notice>
          <Button title="Taleplerime dön" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
      ) : (
        <>
          <AppText style={{ color: colors.zinc600 }}>
            Talebinin firmalara iletilmesi ve teklif kabul edebilmen için iletişim bilgilerini doğrula. Bir kez yapman yeterli.
          </AppText>
          <VerificationSteps status={current} onStatus={apply} />
        </>
      )}
    </DetailScreen>
  );
}
