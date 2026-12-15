import Ionicons from '@expo/vector-icons/Ionicons';
import type { CompanyRequestDetail, OwnQuote, QuoteInput, VehicleType } from '@nakliyat/api-client';
import { useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Notice } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { formatCredits, homeTypeLabel, route, VEHICLE_LABELS } from '@/lib/requests';
import { CAN_LINK_TO_TOPUP, openTopupPage } from '@/lib/topup';
import { colors, radius } from '@/theme';

const VEHICLES = Object.keys(VEHICLE_LABELS) as VehicleType[];

/** Eşya hacmine göre önerilen araç: firma tek dokunuşla değiştirebilir */
export function suggestedVehicle(volumeM3: number | null): VehicleType {
  if (volumeM3 === null) return 'KAMYONET';
  if (volumeM3 <= 12) return 'PANELVAN';
  if (volumeM3 <= 30) return 'KAMYONET';
  if (volumeM3 <= 70) return 'KAMYON';
  return 'TIR';
}

/** Elle yazılan fiyatı binlik ayraçla gösterir: 18500 → 18.500 */
const groupDigits = (digits: string) => (digits ? Number(digits).toLocaleString('tr-TR') : '');

/**
 * Tek ekranda teklif: fiyat (açılınca klavye hazır), araç, ekip, fiyata dahil olanlar ve isteğe bağlı not.
 * Araç, ekip ve dahil hizmetler talepten önceden seçili gelir; çoğu teklifte yalnızca fiyat yazılıp gönderilir.
 * Sitedeki karşılığı: apps/web/src/app/firma-paneli/talepler/[id]/quote-form.tsx
 */
export function QuoteSheet({
  visible,
  request,
  quote,
  onClose,
  onSaved,
}: {
  visible: boolean;
  request: CompanyRequestDetail;
  quote: OwnQuote | null;
  onClose: () => void;
  onSaved: (notice: string) => Promise<void>;
}) {
  const [price, setPrice] = useState(quote ? String(Math.round(Number(quote.priceTry))) : '');
  const [vehicle, setVehicle] = useState<VehicleType>(quote?.vehicleType ?? suggestedVehicle(request.estimatedVolumeM3));
  const [crew, setCrew] = useState(quote?.crewSize ?? request.estimatedCrew ?? 2);
  const [packing, setPacking] = useState(quote?.includesPacking ?? request.needsPacking);
  const [assembly, setAssembly] = useState(quote?.includesAssembly ?? request.needsAssembly);
  const [insurance, setInsurance] = useState(quote?.includesInsurance ?? false);
  const [message, setMessage] = useState(quote?.message ?? '');
  const [noteOpen, setNoteOpen] = useState(Boolean(quote?.message));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { credit } = request;
  // Kredi yalnızca ilk teklifte düşer; güncelleme ücreti varsa API onu ayrıca söyler
  const charged = !quote && credit.enabled && credit.cost > 0;
  const short = charged && credit.balance < credit.cost;

  async function submit() {
    const priceTry = Number(price);
    if (!priceTry || priceTry < 500 || priceTry > 1_000_000) return setError('Fiyat 500 ile 1.000.000 TL arasında olmalı.');

    const body: QuoteInput = {
      priceTry,
      vehicleType: vehicle,
      crewSize: crew,
      includesPacking: packing,
      includesAssembly: assembly,
      includesInsurance: insurance,
      message: message.trim(),
    };
    setError(null);
    setSaving(true);
    try {
      if (quote) await api.request(`/company/quotes/${quote.id}`, { method: 'PATCH', body });
      else await api.request(`/company/requests/${request.id}/quotes`, { method: 'POST', body });
      onClose();
      await onSaved(quote ? 'Teklifin güncellendi.' : 'Teklifin müşteriye gönderildi.');
    } catch (e) {
      setError(e instanceof Error ? quoteError(e.message) : 'Teklif kaydedilemedi, tekrar dene.');
    } finally {
      setSaving(false);
    }
  }

  const summary = [formatDate(request.moveDate), homeTypeLabel(request.homeType), request.estimatedVolumeM3 ? `~${request.estimatedVolumeM3} m³` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.white }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.zinc200 }}>
          <View style={{ flex: 1 }}>
            <AppText weight="bold" accessibilityRole="header" numberOfLines={1} style={{ fontSize: 17 }}>
              {quote ? 'Teklifi güncelle' : 'Teklif ver'}: {route(request)}
            </AppText>
            <AppText numberOfLines={1} style={{ color: colors.zinc600, fontSize: 13, lineHeight: 18 }}>
              {summary}
            </AppText>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Kapat" hitSlop={8} onPress={onClose}>
            <Ionicons name="close" size={26} color={colors.zinc900} />
          </Pressable>
        </View>

        <KeyboardAwareScrollView bottomOffset={96} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 18 }}>
          <View style={{ gap: 6 }}>
            <AppText weight="medium">Toplam fiyat (KDV dahil)</AppText>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderWidth: 2,
                borderColor: colors.brand700,
                borderRadius: radius.md,
                paddingHorizontal: 14,
              }}
            >
              <TextInput
                value={groupDigits(price)}
                onChangeText={(t) => {
                  setPrice(t.replace(/\D/g, '').slice(0, 7));
                  setError(null);
                }}
                keyboardType="number-pad"
                autoFocus={!quote}
                placeholder="0"
                placeholderTextColor={colors.zinc300}
                accessibilityLabel="Toplam fiyat, Türk lirası"
                style={{ flex: 1, minWidth: 0, fontSize: 32, fontWeight: '700', color: colors.zinc900, paddingVertical: 10 }}
              />
              <AppText weight="bold" style={{ fontSize: 24, color: colors.zinc500 }}>
                TL
              </AppText>
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <AppText weight="medium">Araç</AppText>
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 6 }}>
              {VEHICLES.map((v) => (
                <Chip key={v} label={VEHICLE_LABELS[v]} selected={vehicle === v} role="radio" onPress={() => setVehicle(v)} />
              ))}
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText weight="medium">Ekip</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <StepButton icon="remove" label="Ekibi azalt" disabled={crew <= 1} onPress={() => setCrew((c) => Math.max(1, c - 1))} />
              <AppText weight="bold" accessibilityLiveRegion="polite" style={{ fontSize: 18, minWidth: 72, textAlign: 'center' }}>
                {crew} kişi
              </AppText>
              <StepButton icon="add" label="Ekibi artır" disabled={crew >= 20} onPress={() => setCrew((c) => Math.min(20, c + 1))} />
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <AppText weight="medium">Fiyata dahil</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label="Paketleme" hint={request.needsPacking} selected={packing} role="checkbox" onPress={() => setPacking(!packing)} />
              <Chip label="Söküm/kurulum" hint={request.needsAssembly} selected={assembly} role="checkbox" onPress={() => setAssembly(!assembly)} />
              <Chip label="Sigorta" selected={insurance} role="checkbox" onPress={() => setInsurance(!insurance)} />
            </View>
            {request.needsPacking || request.needsAssembly ? (
              <AppText style={{ color: colors.zinc600, fontSize: 13, lineHeight: 18 }}>
                <AppText style={{ color: colors.accent700, fontSize: 12 }}>●</AppText> Müşterinin istediği hizmetler önceden seçili.
              </AppText>
            ) : null}
          </View>

          {noteOpen ? (
            <View style={{ gap: 6 }}>
              <AppText weight="medium">Müşteriye notun (isteğe bağlı)</AppText>
              <TextInput
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={2000}
                autoFocus
                placeholder="Örnek: Asansörlü taşıma ve koli malzemesi fiyata dahildir."
                placeholderTextColor={colors.zinc500}
                accessibilityLabel="Müşteriye notun"
                style={{
                  minHeight: 80,
                  borderWidth: 1,
                  borderColor: colors.zinc300,
                  borderRadius: radius.md,
                  padding: 12,
                  fontSize: 16,
                  color: colors.zinc900,
                  textAlignVertical: 'top',
                }}
              />
            </View>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => setNoteOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
              <Ionicons name="add-circle-outline" size={20} color={colors.brand700} />
              <AppText weight="semibold" style={{ color: colors.brand700 }}>
                Müşteriye not ekle
              </AppText>
            </Pressable>
          )}
        </KeyboardAwareScrollView>

        {/* Gönder düğmesi klavyenin hemen üstünde kalır: fiyatı yazıp tek dokunuşla gönderilir */}
        <KeyboardStickyView offset={{ closed: 0, opened: 0 }}>
          <View style={{ padding: 16, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: colors.zinc200, backgroundColor: colors.white }}>
            {error ? <Notice>{error}</Notice> : null}
            {charged ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AppText style={{ flex: 1, color: short ? colors.amber900 : colors.zinc600, fontSize: 14 }}>
                  {short ? 'Bakiyen bu teklif için yetmiyor. ' : ''}Bakiye: {formatCredits(credit.balance)}
                </AppText>
                {short && CAN_LINK_TO_TOPUP ? (
                  <Pressable accessibilityRole="link" onPress={openTopupPage} hitSlop={8}>
                    <AppText weight="semibold" style={{ color: colors.brand700 }}>
                      Kredi yükle
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <Button
              title={quote ? 'Teklifi güncelle' : charged ? `Teklifi gönder (${formatCredits(credit.cost)})` : 'Teklifi gönder'}
              loading={saving}
              disabled={short || !price}
              onPress={() => void submit()}
            />
          </View>
        </KeyboardStickyView>
      </SafeAreaView>
    </Modal>
  );
}

/** Seçilebilir kısa düğme: araç (tek seçim) ve dahil hizmetler (çoklu seçim) */
function Chip({
  label,
  selected,
  hint,
  role,
  onPress,
}: {
  label: string;
  selected: boolean;
  /** Müşteri bunu istedi: küçük turuncu nokta */
  hint?: boolean;
  role: 'radio' | 'checkbox';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      accessibilityHint={hint ? 'Müşteri istiyor' : undefined}
      onPress={onPress}
      style={{
        flexGrow: 1,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingHorizontal: 10,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: selected ? colors.brand700 : colors.zinc300,
        backgroundColor: selected ? colors.brand700 : colors.white,
      }}
    >
      {role === 'checkbox' && selected ? <Ionicons name="checkmark" size={16} color={colors.white} /> : null}
      <AppText weight="semibold" numberOfLines={1} style={{ fontSize: 14, color: selected ? colors.white : colors.zinc900 }}>
        {label}
      </AppText>
      {hint ? <AppText style={{ color: selected ? colors.accent100 : colors.accent700, fontSize: 12 }}>●</AppText> : null}
    </Pressable>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: 'add' | 'remove'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.zinc300,
        backgroundColor: pressed ? colors.zinc100 : colors.white,
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.zinc900} />
    </Pressable>
  );
}

/**
 * Sunucunun "Kredi yükledikten sonra tekrar deneyin" iletisi iOS'ta gösterilmez: App Store kuralı gereği
 * uygulama dijital ürün satın almaya yönlendirmez (3.1.1). Android'de yanında "Kredi yükle" bağlantısı çıkar.
 */
function quoteError(message: string) {
  return /kredi/i.test(message) && /yetersiz/i.test(message) ? 'Bakiyen bu teklif için yetmiyor.' : message;
}
