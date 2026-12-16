// API yanıt tipleri. Web tarafındaki karşılıkları apps/web/src/lib/api.ts içinde; alan eklerken ikisini birlikte güncelle.

export type UserRole = 'CUSTOMER' | 'COMPANY' | 'ADMIN';

export type AuthUser = {
  id: string;
  role: UserRole;
  fullName: string;
  phone: string;
  email: string | null;
  phoneVerified: boolean;
  emailVerified: boolean;
  /** Talep yayını, teklif verme ve teklif kabulü için gereken doğrulamalar tamam */
  verified: boolean;
  /** Şifreyle giriş yapabiliyor; yalnızca Google/Apple ile açılan hesaplarda false */
  hasPassword: boolean;
};

export type AuthTokens = { accessToken: string; refreshToken: string };
export type AuthResponse = AuthTokens & { user: AuthUser };

export type Paginated<T> = { items: T[]; total: number; page: number; limit: number };

export type RequestStatus = 'DRAFT' | 'OPEN' | 'BOOKED' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';

/** GET /requests: müşterinin talepleri */
export type MovingRequest = {
  id: string;
  status: RequestStatus;
  fromCityName: string | null;
  fromDistrictName: string | null;
  toCityName: string | null;
  toDistrictName: string | null;
  homeType: string;
  moveDate: string;
  estimatedVolumeM3: number | null;
  distanceKm: number | null;
  routeKm: number | null;
  routeMinutes: number | null;
  expiresAt: string;
  createdAt: string;
  quoteCount: number;
  /** "Taşındın mı, hangi firmayla?" yanıtı (teklif seçilmeden taşınma günü geçen talepte) */
  moveOutcome?: MoveOutcome | null;
  moveOutcomeCompanyId?: string | null;
  moveOutcomeAt?: string | null;
  /** Soru yanıtlanabilir (ya da yanıt değiştirilebilir) durumda mı; eski API'de yok */
  moveOutcomeOpen?: boolean;
};

export type MoveOutcome = 'PLATFORM_COMPANY' | 'OTHER_COMPANY' | 'NOT_MOVED' | 'GAVE_UP';

/** GET /company/overview: firma panosu */
export type CompanyOverview = {
  requests: { open: number; notQuoted: number };
  quotes: { pending: number; accepted: number; winRate: number | null };
  bookings: { scheduled: number; next7Days: number; completed: number; cancelled: number };
  revenue: { month: string; thisMonthTry: number; lastMonthTry: number };
  rating: { average: number; count: number };
  vehicles: { verified: number; pending: number; rejected: number };
};

export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type QuoteStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'EXPIRED';
export type VehicleType = 'PANELVAN' | 'KAMYONET' | 'KAMYON' | 'TIR';

/** GET /company/profile (mobilde kullanılan alanlar) */
export type CompanyProfile = {
  id: string;
  legalName: string;
  displayName: string;
  cityName: string | null;
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  serviceCityCodes: string[];
};

/** Firmanın gördüğü talep: müşteri kimliği ve açık adres gizli */
export type CompanyRequestView = {
  id: string;
  status: RequestStatus;
  fromCityCode: string;
  fromCityName: string | null;
  fromDistrictName: string | null;
  fromFloor: number;
  fromHasElevator: boolean;
  toCityCode: string;
  toCityName: string | null;
  toDistrictName: string | null;
  toFloor: number;
  toHasElevator: boolean;
  homeType: string;
  moveDate: string;
  isDateFlexible: boolean;
  needsPacking: boolean;
  needsAssembly: boolean;
  needsStorage: boolean;
  specialItems: string[];
  notes: string | null;
  estimatedVolumeM3: number | null;
  estimatedCrew: number | null;
  estimatedHours: number | null;
  distanceKm: number | null;
  routeKm: number | null;
  routeMinutes: number | null;
  expiresAt: string;
  createdAt: string;
};

/** Firmanın kendi teklifi */
export type OwnQuote = {
  id: string;
  status: QuoteStatus;
  /** TL, ondalıklı metin: "12500" veya "12500.5" */
  priceTry: string;
  includesPacking: boolean;
  includesAssembly: boolean;
  includesInsurance: boolean;
  crewSize: number;
  vehicleType: VehicleType;
  message: string | null;
  validUntil: string;
  createdAt: string;
  /** Teklif verilirken düşülen kredi */
  creditCost: number;
  creditRefundedAt: string | null;
};

/** GET /company/requests */
export type CompanyRequest = CompanyRequestView & {
  /** Sınıra sayılan teklif sayısı (geri çekilenler hariç) */
  quoteCount: number;
  /** Bir talebe en fazla kaç firma teklif verebilir (yönetim ayarı) */
  quoteLimit: number;
  /** Sınır doldu: teklifi olmayan firma artık teklif veremez */
  quoteLimitReached: boolean;
  mediaCount: number;
  myQuote: OwnQuote | null;
};

export type RequestMedia = {
  id: string;
  type: 'PHOTO' | 'VIDEO';
  mimeType: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  /** Kısa süreli imzalı görüntüleme adresi */
  url: string;
};

/** Bu talebe teklifin kredi bedeli ve firmanın bakiyesi */
export type RequestCredit = { enabled: boolean; cost: number; balance: number };

/** GET /company/requests/:id */
/** Teklif veren firmaya açılan müşteri adı ve telefonu (açık adres kabulden sonra) */
export type CustomerContact = { fullName: string; phone: string };

export type CompanyRequestDetail = CompanyRequest & {
  media: RequestMedia[];
  credit: RequestCredit;
  customerContact: CustomerContact | null;
};

/** GET /company/quotes */
export type CompanyQuote = OwnQuote & { requestId: string; request: CompanyRequestView; customerContact: CustomerContact | null };

/** POST /company/requests/:id/quotes, PATCH /company/quotes/:id */
export type QuoteInput = {
  priceTry: number;
  crewSize: number;
  vehicleType: VehicleType;
  includesPacking: boolean;
  includesAssembly: boolean;
  includesInsurance: boolean;
  message?: string;
};

export type BookingStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';

/** Müşterinin ve firmanın kendi ekranında gördüğü değerlendirme */
export type OwnReview = {
  id: string;
  rating: number;
  comment: string | null;
  companyReply: string | null;
  companyReplyAt: string | null;
  /** Yönetici gizlediyse false */
  isPublished: boolean;
  hiddenReason: string | null;
  /** Müşterinin son düzenlemesi; null ise hiç düzenlenmedi */
  editedAt: string | null;
  createdAt: string;
  /** Müşteri yorumu firmanın yanıtından sonra düzenledi: firma yanıtını güncelleyebilir */
  replyOutdated: boolean;
};

export type BookingPlace = {
  cityName: string | null;
  districtName: string | null;
  address: string;
  floor: number;
  hasElevator: boolean;
  /** Müşterinin haritada işaretlediği nokta */
  location: { lat: number; lng: number } | null;
};

/** İşi kimin kapattığı: SYSTEM = taşınmadan 7 gün sonra itirazsız kendiliğinden, ADMIN = itiraz kararı */
export type BookingActor = 'CUSTOMER' | 'COMPANY' | 'SYSTEM' | 'ADMIN';

/** Taşınma sonrası: "taşınma yapılmadı" itirazı, yönetimin kararı ve otomatik tamamlama */
export type BookingFollowUpState = {
  completedBy: BookingActor | null;
  /** Taşınma günü geldi, iş tamamlanmadı: "taşınma yapılmadı" diye itiraz edilebilir */
  canDispute: boolean;
  /** İtiraz olmazsa işin kendiliğinden tamamlanacağı gün ("2026-10-22") */
  autoCompleteOn: string | null;
  disputedAt: string | null;
  disputedBy: BookingActor | null;
  disputeReason: string | null;
  disputeResolvedAt: string | null;
  disputeResolution: string | null;
};

/** GET /company/bookings, /company/bookings/:id: anlaşma sonrası müşteri bilgisi ve açık adres açılır */
export type CompanyBooking = BookingFollowUpState & {
  id: string;
  requestId: string;
  status: BookingStatus;
  scheduledAt: string;
  priceTry: string;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  /** Planlanmış ve taşınma günü gelmiş */
  canComplete: boolean;
  /** Planlanmış ve taşınma günü geçmemiş */
  canCancel: boolean;
  review: OwnReview | null;
  request: {
    id: string;
    from: BookingPlace;
    to: BookingPlace;
    routeKm: number | null;
    routeMinutes: number | null;
    homeType: string;
    moveDate: string;
    notes: string | null;
  };
  customer: { fullName: string; phone: string };
};

export type BookingMessage = {
  id: string;
  /** Hesabı silinen kullanıcının mesajı boş döner */
  body: string;
  mine: boolean;
  createdAt: string;
  readAt: string | null;
};

/** GET /bookings/:id/messages (eskiden yeniye) */
export type Conversation = {
  bookingId: string;
  requestId: string;
  /** Firmaya müşteri adı, müşteriye firma adı */
  counterpart: string;
  /** İptal edilen işte, karşı taraf hesabını kapattıysa ya da taraflardan biri engellediyse false */
  canSend: boolean;
  /** byMe: bu kullanıcı karşı tarafı engelledi (kaldırabilir); byThem: karşı taraf engelledi */
  blocked: { byMe: boolean; byThem: boolean };
  items: BookingMessage[];
};

/** Uygunsuz içerik bildirimi (App Store 1.2, Google Play kullanıcı içeriği kuralı) */
export type ReportTarget = 'MESSAGE' | 'REVIEW' | 'REVIEW_REPLY';
export type ReportReason = 'SPAM' | 'ABUSE' | 'INAPPROPRIATE' | 'FRAUD' | 'OTHER';
export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export type CreateReportInput = { target: ReportTarget; targetId: string; reason: ReportReason; note?: string };

export type ReportPerson = { id: string; name: string; role: 'CUSTOMER' | 'COMPANY' | 'ADMIN'; deleted: boolean };

export type AdminReport = {
  id: string;
  target: ReportTarget;
  targetId: string;
  reason: ReportReason;
  note: string | null;
  /** Bildirildiği andaki metin */
  content: string;
  status: ReportStatus;
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
  reporter: ReportPerson | null;
  author: ReportPerson | null;
  /** İlgili talep (yönetimde bağlantı için) */
  requestId: string | null;
};

export type AdminReportList = Paginated<AdminReport> & { counts: { open: number } };

/** GET /messages/unread */
export type UnreadMessages = { total: number; items: { bookingId: string; requestId: string; count: number }[] };

/** GET /company/bookings/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD (en fazla 42 gün) */
export type CompanyCalendar = {
  from: string;
  to: string;
  items: {
    id: string;
    status: BookingStatus;
    /** Taşınma günü, "2026-10-04" */
    day: string;
    scheduledAt: string;
    priceTry: string;
    homeType: string;
    from: { cityName: string | null; districtName: string | null };
    to: { cityName: string | null; districtName: string | null };
    customerName: string;
  }[];
};

// ─── Firma hesabı: belgeler, kredi, değerlendirmeler, müşteriler ──────────

export type DocumentType = 'K3_LICENSE' | 'TAX_CERTIFICATE' | 'TRADE_REGISTRY' | 'INSURANCE' | 'OTHER';

export type CompanyDocument = {
  id: string;
  type: DocumentType;
  status: VerificationStatus;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** YYYY-AA-GG */
  validUntil: string | null;
  expired: boolean;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  /** Kısa süreli imzalı görüntüleme adresi */
  url: string;
};

export type DocumentRequirement = {
  type: DocumentType;
  state: 'VERIFIED' | 'PENDING' | 'REJECTED' | 'EXPIRED' | 'MISSING';
};

/** GET /company/documents */
export type CompanyDocumentSummary = { documents: CompanyDocument[]; requirements: DocumentRequirement[] };

export type VehicleFileKind = 'REGISTRATION' | 'FRONT' | 'SIDE' | 'REAR';

/** GET /company/vehicles: firmanın aracı (ruhsat ve plakası görünen önden, yandan, arkadan fotoğraflar) */
export type CompanyVehicle = {
  id: string;
  /** Boşluksuz, büyük harf (34ABC123) */
  plate: string;
  type: VehicleType;
  authorization: 'K3' | 'L1';
  status: VerificationStatus;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  files: { kind: VehicleFileKind; fileName: string; mimeType: string; sizeBytes: number; url: string }[];
};

/** Araçlar isteğe bağlı; onaylı araç sayısı müşteriye güven işareti olarak gösterilir */
export type CompanyVehicleSummary = { vehicles: CompanyVehicle[]; verifiedCount: number };

/** Dosya yükleme adresi: dosya bu adrese PUT ile gönderilir */
export type UploadTicket = { key: string; url: string; method: 'PUT'; headers: Record<string, string> };

/** GET /company/credits (uygulamada yükleme yok: bakiye, ücretler ve kampanya kademeleri) */
export type CompanyCreditSummary = {
  enabled: boolean;
  balance: number;
  creditValueTry: number;
  quoteCostLocal: number;
  quoteCostIntercity: number;
  lowBalanceThreshold: number;
  /** Yükleme kampanyası açıksa bonus kademeleri (artan tutara göre) */
  bonusTiers: { minTry: number; percent: number }[] | null;
};

export type CreditTransactionType =
  | 'QUOTE'
  | 'QUOTE_REFUND'
  | 'ADMIN_CREDIT'
  | 'ADMIN_DEBIT'
  | 'WELCOME'
  | 'TRANSFER_TOPUP'
  | 'CARD_TOPUP'
  | 'TOPUP_BONUS';

export type CreditTransaction = {
  id: string;
  type: CreditTransactionType;
  amount: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
  request: { id: string; fromCityName: string | null; toCityName: string | null } | null;
};

export type RatingDistribution = Record<'1' | '2' | '3' | '4' | '5', number>;

/** GET /company/reviews */
export type CompanyReviews = Paginated<OwnReview & { customerName: string; bookingId: string; route: string; moveDate: string }> & {
  summary: {
    ratingAverage: string;
    ratingCount: number;
    distribution: RatingDistribution;
    counts: { total: number; unanswered: number; hidden: number };
  };
};

/** GET /company/customers */
export type CompanyCustomer = {
  fullName: string;
  phone: string;
  bookingCount: number;
  activeCount: number;
  totalTry: number;
  lastBooking: {
    id: string;
    status: BookingStatus;
    scheduledAt: string;
    from: { cityName: string | null; districtName: string | null };
    to: { cityName: string | null; districtName: string | null };
  };
};

// ─── Müşteri ──────────────────────────────────────────────

/** GET /locations/cities */
export type City = { code: string; name: string; slug: string };
/** GET /locations/cities/:code/districts */
export type District = { name: string; slug: string };

/** GET /auth/verification */
export type ContactVerification = {
  email: string | null;
  emailVerified: boolean;
  /** Geçerli kodun gönderildiği e-posta */
  emailCodeSentTo: string | null;
  emailResendAt: string | null;
  phone: string;
  phoneVerified: boolean;
  /** SMS/WhatsApp sağlayıcısı bağlıysa telefon doğrulaması zorunlu */
  phoneRequired: boolean;
  phoneChannel: 'sms' | 'whatsapp' | null;
  phoneCodeSent: boolean;
  phoneResendAt: string | null;
  complete: boolean;
};

/** GET /requests/:id: müşterinin kendi talebi, açık adresler ve medya dahil */
export type MovingRequestDetail = MovingRequest & {
  /** Açık adres; isteğe bağlı olduğu için boş olabilir */
  fromAddress: string;
  fromFloor: number;
  fromHasElevator: boolean;
  /** Haritada işaretlenen nokta; işaret yoksa null */
  fromLat: number | null;
  fromLng: number | null;
  toLat: number | null;
  toLng: number | null;
  toAddress: string;
  toFloor: number;
  toHasElevator: boolean;
  isDateFlexible: boolean;
  needsPacking: boolean;
  needsAssembly: boolean;
  needsStorage: boolean;
  specialItems: string[];
  notes: string | null;
  estimatedCrew: number | null;
  estimatedHours: number | null;
  media: RequestMedia[];
};

/** POST /requests gövdesi */
export type CreateRequestInput = {
  fromCityCode: string;
  fromDistrict: string;
  /** İsteğe bağlı; boş bırakılabilir */
  fromAddress?: string;
  fromFloor: number;
  fromHasElevator: boolean;
  /** Haritada işaretlenen nokta (enlem ve boylam birlikte) */
  fromLat?: number;
  fromLng?: number;
  toCityCode: string;
  toDistrict: string;
  toAddress?: string;
  toFloor: number;
  toHasElevator: boolean;
  toLat?: number;
  toLng?: number;
  homeType: string;
  /** YYYY-AA-GG */
  moveDate: string;
  isDateFlexible: boolean;
  needsPacking: boolean;
  needsAssembly: boolean;
  needsStorage: boolean;
  specialItems?: string[];
  notes?: string;
};

export type BadgeCode = 'DOCUMENTS_VERIFIED' | 'FAST_RESPONSE' | 'TOP_RATED';

export type PublicCompany = {
  id: string;
  displayName: string;
  logoUrl: string | null;
  cityName: string | null;
  verified: boolean;
  ratingAverage: string;
  ratingCount: number;
  completedJobs: number;
  badges?: BadgeCode[];
  /** Teklif listesinde: firmanın en yeni yazılı yorumu, kısaltılmış (yoksa null) */
  latestReview?: ReviewExcerpt | null;
  /** Teklif listesinde: onaylı sayılan zorunlu belgeler (yönetimin elle onayladığı firmada hepsi) */
  verifiedDocuments?: ('K3_LICENSE' | 'TAX_CERTIFICATE' | 'TRADE_REGISTRY')[];
  verifiedVehicles?: number;
  /** Teklif listesinde: platforma katılış (onay tarihi; yoksa kayıt) */
  memberSince?: string;
  /** Teklif listesinde: firmanın merkezi talebin ilinde değilse, hizmet verdiği talep ili */
  servesCityName?: string | null;
};

/** Yorum alıntısı: teklif kartında firma satırının altında */
export type ReviewExcerpt = {
  rating: number;
  excerpt: string;
  authorName: string;
  route: string;
  /** Taşınma günü (ISO) */
  moveDate: string;
};

/** GET /requests/:id/quotes: fiyata göre sıralı */
export type CustomerQuote = {
  id: string;
  status: QuoteStatus;
  priceTry: string;
  includesPacking: boolean;
  includesAssembly: boolean;
  includesInsurance: boolean;
  crewSize: number;
  vehicleType: VehicleType;
  message: string | null;
  validUntil: string;
  isExpired: boolean;
  /** Teklif bekliyorken ya da kabul edildiyse firmanın yetkili adı ve telefonu; değilse null */
  company: PublicCompany & { contactName: string | null; contactPhone: string | null };
};

/** GET /bookings: teklif kabulünden sonra firma iletişim bilgisi açılır */
export type CustomerBooking = BookingFollowUpState & {
  id: string;
  requestId: string;
  quoteId: string;
  status: BookingStatus;
  scheduledAt: string;
  priceTry: string;
  completedAt: string | null;
  /** Planlanmış ve taşınma günü gelmiş: tamamlandı olarak işaretlenebilir */
  canComplete: boolean;
  /** Planlanmış ve taşınma günü geçmemiş: gerekçeyle iptal edilebilir */
  canCancel: boolean;
  cancelledAt: string | null;
  cancelReason: string | null;
  review: OwnReview | null;
  company: PublicCompany & { contactName: string; contactPhone: string };
};

/** GET/PATCH /notifications/preferences */
export type NotificationPreferences = {
  email: string | null;
  /** Kullanıcının açıp kapatabildiği kanallar (EMAIL, PUSH) */
  channels: ('EMAIL' | 'PUSH')[];
  /** Anlık bildirim: bildirimi açık tarayıcı ve telefon sayısı */
  push?: { publicKey: string | null; devices: number; mobileDevices: number };
  items: {
    type: string;
    label: string;
    description: string;
    channels: Partial<Record<'EMAIL' | 'PUSH', boolean>>;
  }[];
};
