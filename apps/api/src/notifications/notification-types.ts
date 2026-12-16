import { NotificationChannel, UserRole } from '../generated/prisma/enums.js';

/**
 * Bildirim türleri. Kullanıcı her türü kanal bazında açıp kapatabilir (uygulama içi hariç).
 * Yeni tür eklerken: buraya, templates.ts'e ve bir dinleyiciye (notifications.listener.ts) ekle.
 */
export const NOTIFICATION_TYPES = {
  NEW_REQUEST: {
    label: 'Bölgemde yeni taşıma talebi',
    description: 'Hizmet verdiğin illerde müşteri talep oluşturduğunda',
    roles: [UserRole.COMPANY],
  },
  NEW_QUOTE: {
    label: 'Talebime yeni teklif',
    description: 'Bir firma taşıma talebine teklif verdiğinde',
    roles: [UserRole.CUSTOMER],
  },
  REQUEST_FOLLOW_UP: {
    label: 'Teklif hatırlatması ve taşınma sorusu',
    description: 'Gelen teklifleri bir gün içinde seçmediğinde ve taşınma tarihin geçince "taşındın mı?" diye sorulduğunda',
    roles: [UserRole.CUSTOMER],
  },
  QUOTE_ACCEPTED: {
    label: 'Teklif kabulü',
    description: 'Bir teklif kabul edilip iş kesinleştiğinde',
    roles: [UserRole.CUSTOMER, UserRole.COMPANY],
  },
  NEW_MESSAGE: {
    label: 'Yeni mesaj',
    description: 'Anlaştığın firma ya da müşteri sana mesaj yazdığında',
    roles: [UserRole.CUSTOMER, UserRole.COMPANY],
  },
  BOOKING_CANCELLED: {
    label: 'İş iptali',
    description: 'Anlaştığın firma ya da müşteri taşımayı iptal ettiğinde',
    roles: [UserRole.CUSTOMER, UserRole.COMPANY],
  },
  MOVE_REMINDER: {
    label: 'Taşınma günü hatırlatması',
    description: 'Taşınmadan bir gün önce, güzergâh ve iletişim bilgisiyle',
    roles: [UserRole.CUSTOMER, UserRole.COMPANY],
  },
  BOOKING_FOLLOW_UP: {
    label: 'Taşınma sonrası',
    description: 'Taşınma gününden sonra işin tamamlanıp tamamlanmadığı sorulduğunda, itiraz edildiğinde ya da sonuçlandığında',
    roles: [UserRole.CUSTOMER, UserRole.COMPANY],
  },
  REVIEW_REQUEST: {
    label: 'Değerlendirme hatırlatması',
    description: 'Taşınman tamamlandığında firmayı değerlendirmen için',
    roles: [UserRole.CUSTOMER],
  },
  NEW_REVIEW: {
    label: 'Yeni değerlendirme',
    description: 'Bir müşteri firmanı puanlayıp yorum yazdığında ya da yorumunu düzenlediğinde',
    roles: [UserRole.COMPANY],
  },
  COMPANY_VERIFICATION: {
    label: 'Firma hesabı onayı',
    description: 'Firma hesabın ya da ad değişikliğin onaylandığında veya reddedildiğinde',
    roles: [UserRole.COMPANY],
  },
  COMPANY_ONBOARDING: {
    label: 'Firma kaydını tamamlama',
    description: 'Firma bilgilerini girmediysen kayıttan sonra hangi adımların kaldığını hatırlatmak için',
    roles: [UserRole.COMPANY],
  },
  CREDIT_TOPUP: {
    label: 'Kredi yüklemesi',
    description: 'Kartla ya da havaleyle kredin yüklendiğinde, havale bildirimin reddedildiğinde',
    roles: [UserRole.COMPANY],
  },
} as const satisfies Record<string, { label: string; description: string; roles: UserRole[] }>;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/**
 * Kullanıcının tercih edebildiği dış kanallar. SMS sağlayıcısı eklendiğinde buraya eklenir;
 * tercih ekranı ve API kendiliğinden genişler. PUSH, VAPID anahtarları yoksa ekranda gösterilmez.
 */
export const OPTIONAL_CHANNELS = [NotificationChannel.EMAIL, NotificationChannel.PUSH] as const;
export type OptionalChannel = (typeof OPTIONAL_CHANNELS)[number];

export const typesForRole = (role: UserRole) =>
  (Object.keys(NOTIFICATION_TYPES) as NotificationType[]).filter((type) =>
    (NOTIFICATION_TYPES[type].roles as readonly UserRole[]).includes(role),
  );
