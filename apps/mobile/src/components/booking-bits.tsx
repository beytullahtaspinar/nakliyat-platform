import Ionicons from '@expo/vector-icons/Ionicons';
import type { RequestMedia } from '@nakliyat/api-client';
import * as Linking from 'expo-linking';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { useDialog } from '@/components/dialog';
import { AppText, Button, Field, Notice } from '@/components/ui';
import { api } from '@/lib/api';
import { formatPhone } from '@/lib/bookings';
import { colors } from '@/theme';

/** Ayrıntı ekranlarındaki büyük kısayol düğmesi (Ara, Mesajlar, Yol tarifi) */
export function QuickAction({
  icon,
  label,
  highlight,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  highlight?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        gap: 4,
        paddingVertical: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: highlight ? colors.accent500 : colors.zinc200,
        backgroundColor: pressed ? colors.zinc100 : highlight ? colors.accent50 : colors.white,
      })}
    >
      <Ionicons name={icon} size={22} color={highlight ? colors.accent700 : colors.brand700} />
      <AppText weight="semibold" style={{ fontSize: 13, color: highlight ? colors.accent700 : colors.brand700 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Etiket + değer satırı */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <AppText style={{ width: 80, color: colors.zinc500 }}>{label}</AppText>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <AppText>{children}</AppText> : children}</View>
    </View>
  );
}

/** Anlaşmalı işin iptali gerekçeyle yapılır; önce düğmeyle açılır */
export function CancelForm({
  bookingId,
  consequence,
  placeholder,
  onCancelled,
}: {
  bookingId: string;
  consequence: string;
  placeholder: string;
  onCancelled: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dialog = useDialog();

  if (!open) return <Button title="Taşımayı iptal et" kind="secondary" onPress={() => setOpen(true)} />;

  async function submit() {
    if (reason.trim().length < 5) return setError('İptal nedenini en az 5 karakterle yaz.');
    setError(null);
    setSaving(true);
    try {
      await api.request(`/bookings/${bookingId}/cancel`, { method: 'POST', body: { reason: reason.trim() } });
      await onCancelled();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İptal edilemedi, tekrar dene.');
      setSaving(false);
    }
  }

  return (
    <View style={{ gap: 10, backgroundColor: colors.red50, borderRadius: 12, padding: 12 }}>
      <AppText style={{ color: colors.red700 }}>{consequence}</AppText>
      <Field
        label="İptal nedeni"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={500}
        placeholder={placeholder}
        style={{ minHeight: 80, paddingTop: 12, textAlignVertical: 'top' }}
      />
      {error ? <Notice>{error}</Notice> : null}
      <Button
        title="Taşımayı iptal et"
        kind="danger"
        loading={saving}
        onPress={() =>
          void dialog
            .confirm({
              title: 'Taşıma iptal edilsin mi?',
              message: 'Bu işlem geri alınamaz.',
              confirmLabel: 'Evet, iptal et',
              cancelLabel: 'Vazgeç',
              destructive: true,
            })
            .then((ok) => {
              if (ok) void submit();
            })
        }
      />
      <Button title="Vazgeç" kind="secondary" onPress={() => setOpen(false)} />
    </View>
  );
}

/** "Taşınma yapılmadı" itirazı: iş kendiliğinden tamamlanmaz, yönetim inceler (sitedeki DisputeBookingForm) */
export function DisputeForm({
  bookingId,
  counterpart,
  onDisputed,
}: {
  bookingId: string;
  /** Karşı taraf: "Firma adı" ya da "Müşteri" */
  counterpart: string;
  onDisputed: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return <Button title="Taşınma yapılmadı" kind="secondary" onPress={() => setOpen(true)} />;

  async function submit() {
    if (reason.trim().length < 5) return setError('Ne olduğunu en az 5 karakterle yaz.');
    setError(null);
    setSaving(true);
    try {
      await api.request(`/bookings/${bookingId}/dispute`, { method: 'POST', body: { reason: reason.trim() } });
      await onDisputed();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İtiraz gönderilemedi, tekrar dene.');
      setSaving(false);
    }
  }

  return (
    <View style={{ gap: 10, backgroundColor: colors.zinc100, borderRadius: 12, padding: 12 }}>
      <AppText>
        İş tamamlandı sayılmayacak; yönetim iki tarafla görüşüp karar verecek. {counterpart} itirazını bildirimle öğrenir.
      </AppText>
      <Field
        label="Ne oldu?"
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={500}
        placeholder="Örnek: Taşınma günü kimse gelmedi, telefonlara da çıkılmadı."
        style={{ minHeight: 80, paddingTop: 12, textAlignVertical: 'top' }}
      />
      {error ? <Notice>{error}</Notice> : null}
      <Button title="İtirazı gönder" loading={saving} onPress={() => void submit()} />
      <Button title="Vazgeç" kind="secondary" onPress={() => setOpen(false)} />
    </View>
  );
}

/** Fotoğraflar küçük resim; dokununca tam boy (videolar dahil) tarayıcıda açılır. onRemove verilirse silme düğmesi çıkar. */
export function MediaStrip({ media, onRemove }: { media: RequestMedia[]; onRemove?: (m: RequestMedia) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {media.map((m, i) => (
        <View key={m.id}>
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={`${m.type === 'VIDEO' ? 'Video' : 'Fotoğraf'} ${i + 1}, büyük aç`}
            onPress={() => void Linking.openURL(m.url)}
            style={{
              width: 112,
              height: 112,
              borderRadius: 12,
              overflow: 'hidden',
              backgroundColor: colors.zinc100,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {m.type === 'PHOTO' ? (
              <Image source={{ uri: m.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Ionicons name="play-circle" size={40} color={colors.brand700} />
            )}
          </Pressable>
          {onRemove ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${m.type === 'VIDEO' ? 'Video' : 'Fotoğraf'} ${i + 1}, sil`}
              hitSlop={6}
              onPress={() => onRemove(m)}
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="trash-outline" size={16} color={colors.red700} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

/**
 * Teklifle açılan iletişim (kullanıcı kararı 2026-12-16): firma teklif verince firma ile müşteri birbirinin adını ve
 * telefonunu görür. Açık adres yine yalnızca kabulden sonra açılır.
 */
export function QuoteContact({
  quoteId,
  label,
  name,
  phone,
  hint,
}: {
  quoteId: string;
  label: string;
  name: string;
  phone: string;
  hint?: string;
}) {
  const shown = displayName(name);
  return (
    <View
      style={{
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.brand100,
        backgroundColor: colors.white,
        overflow: 'hidden',
      }}
    >
      <View style={{ padding: 14, gap: 12, backgroundColor: colors.brand50 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.brand700, alignItems: 'center', justifyContent: 'center' }}
          >
            <AppText weight="bold" style={{ color: colors.white, fontSize: 16 }}>
              {initials(shown)}
            </AppText>
            <View
              style={{
                position: 'absolute',
                right: -2,
                bottom: -2,
                width: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: colors.accent500,
                borderWidth: 2,
                borderColor: colors.white,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="call" size={10} color={colors.brand900} />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText weight="semibold" style={{ fontSize: 12, letterSpacing: 0.8, color: colors.brand600, textTransform: 'uppercase' }}>
              {label}
            </AppText>
            <AppText weight="semibold" numberOfLines={1} style={{ fontSize: 16, color: colors.zinc900 }}>
              {shown}
            </AppText>
            <AppText style={{ fontSize: 14, color: colors.zinc600, fontVariant: ['tabular-nums'] }}>{formatPhone(phone)}</AppText>
          </View>
        </View>
        <Button title={`${shown} ara`} icon="call" onPress={() => callFromQuote(quoteId, phone)} />
      </View>
      {hint ? (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.brand100 }}>
          <Ionicons name="shield-checkmark-outline" size={16} color={colors.brand600} style={{ marginTop: 2 }} />
          <AppText style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.zinc600 }}>{hint}</AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Tamamı büyük harfle yazılmış adı Türkçe kurallarıyla "Halil Öztürk" yapar; karışık yazılmışa dokunmaz */
function displayName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (trimmed !== trimmed.toLocaleUpperCase('tr-TR')) return trimmed;
  return trimmed
    .toLocaleLowerCase('tr-TR')
    .split(' ')
    .map((w) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1))
    .join(' ');
}

function initials(name: string): string {
  const words = name.split(' ').filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => w.charAt(0).toLocaleUpperCase('tr-TR')).join('') || '?';
}

/** Teklifle açılan telefonu arar; basış istatistiğe yazılır, kayıt hatası aramayı engellemez */
export function callFromQuote(quoteId: string, phone: string) {
  void api.request(`/quotes/${encodeURIComponent(quoteId)}/calls`, { method: 'POST', body: { channel: 'app' } }).catch(() => undefined);
  void Linking.openURL(`tel:${phone}`);
}
