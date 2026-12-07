import type { Prisma } from '../generated/prisma/client.js';
import { CompanyDocumentType, UserRole, VerificationStatus } from '../generated/prisma/enums.js';
import { DOCUMENT_LABELS, REQUIRED_DOCUMENT_TYPES } from '../media/company-document-rules.js';

/**
 * Kayıt olup firma profilini oluşturmayan firma hesaplarına giden hatırlatmaların kuralları.
 * Saatler Türkiye saatine göredir.
 */

/**
 * Otomatik hatırlatmalar: son ilerlemeden kaç gün sonra (1. gün, 3. gün, 1 hafta, 1 ay).
 * Aydan sonra otomatik hatırlatma gitmez (kullanıcı kararı 2026-11-23).
 */
export const ONBOARDING_REMINDER_DAYS = [1, 3, 7, 30] as const;
/**
 * Bundan eski hesaplara otomatik hatırlatma gitmez. Son hatırlatmanın (30. gün) gönderim saatine
 * (TSİ 09-21) denk gelmesi için bir gün pay bırakılır.
 */
export const ONBOARDING_MAX_AGE_DAYS = 31;
/** Yöneticinin elle gönderdiği hatırlatmadan sonra bu süre içinde yenisi gönderilmez (otomatik ya da elle) */
export const ONBOARDING_MIN_GAP_HOURS = 12;
/** Hatırlatmalar yalnızca bu saatler arasında gönderilir (gece anlık bildirim gitmesin) */
export const ONBOARDING_SEND_HOURS = { from: 9, to: 21 } as const;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const turkeyHour = (now: Date) =>
  Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Istanbul' }).format(now));

/** Şu an hatırlatma gönderilebilecek saat mi (TSİ 09:00-21:00) */
export const isSendingHour = (now: Date) => {
  const hour = turkeyHour(now);
  return hour >= ONBOARDING_SEND_HOURS.from && hour < ONBOARDING_SEND_HOURS.to;
};

/**
 * Gönderilmesi gereken hatırlatmanın sırası (1 ya da 2); gerekmiyorsa null.
 * createdAt: sayacın başladığı an (bkz. lastOnboardingProgress). Birkaç adım birden geçmişse
 * (ör. sunucu kapalıydı) yalnızca sonuncusu gönderilir.
 */
export function dueOnboardingStep(
  user: { createdAt: Date; onboardingReminderStep: number; onboardingRemindedAt: Date | null },
  now: Date,
): number | null {
  const age = now.getTime() - user.createdAt.getTime();
  if (age > ONBOARDING_MAX_AGE_DAYS * DAY_MS) return null;
  if (user.onboardingRemindedAt && now.getTime() - user.onboardingRemindedAt.getTime() < ONBOARDING_MIN_GAP_HOURS * HOUR_MS) {
    return null;
  }
  let due = 0;
  ONBOARDING_REMINDER_DAYS.forEach((days, i) => {
    if (age >= days * DAY_MS) due = i + 1;
  });
  return due > user.onboardingReminderStep ? due : null;
}

/** Yönetici elle hatırlatma gönderebilir mi: son hatırlatmanın üzerinden yeterli süre geçti mi */
export const canRemindManually = (remindedAt: Date | null, now: Date) =>
  !remindedAt || now.getTime() - remindedAt.getTime() >= ONBOARDING_MIN_GAP_HOURS * HOUR_MS;

/** Hiç firma bilgisi girilmemiş hesabın eksiği */
export const MISSING_PROFILE_LABEL = 'Firma bilgileri';
export const MISSING_VEHICLE_LABEL = 'Araç (ruhsat ve plakalı fotoğraflar)';

type OnboardingCompany = {
  verificationStatus: VerificationStatus;
  documents: { type: CompanyDocumentType; status: VerificationStatus }[];
  vehicles: { status: VerificationStatus }[];
} | null;

/** Yüklenmiş ve reddedilmemiş (onaylı ya da incelemede) */
const alive = (s: VerificationStatus) => s !== VerificationStatus.REJECTED;

/** Yüklenmemiş (ya da yalnızca reddedilmiş) zorunlu belgeler */
export const missingDocumentTypes = (documents: { type: CompanyDocumentType; status: VerificationStatus }[]) =>
  REQUIRED_DOCUMENT_TYPES.filter((type) => !documents.some((d) => d.type === type && alive(d.status)));

/** Yüklenmiş ve reddedilmemiş en az bir aracı var mı */
export const hasLiveVehicle = (vehicles: { status: VerificationStatus }[]) => vehicles.some((v) => alive(v.status));

/**
 * Firmanın kendisinin yapması gereken eksikler; firmanın yapacağı bir şey yoksa null.
 * Yüklenip incelemede olan belge ve araç eksik sayılmaz (sıra yönetimde); reddedilen sayılır.
 * Onaylanmış ya da reddedilmiş firmalar için null (onların kendi bildirimleri var).
 */
export function onboardingMissing(company: OnboardingCompany): string[] | null {
  if (!company) return [MISSING_PROFILE_LABEL];
  if (company.verificationStatus !== VerificationStatus.PENDING) return null;
  const missing = missingDocumentTypes(company.documents).map((type) => DOCUMENT_LABELS[type]);
  if (!hasLiveVehicle(company.vehicles)) missing.push(MISSING_VEHICLE_LABEL);
  return missing.length ? missing : null;
}

/**
 * Firma paneli kayıt sihirbazının adımları, sırasıyla. Hatırlatmalar ve yönetimdeki "kaydı yarım" listesi
 * (onboardingMissing) aynı belge/araç kurallarını kullanır.
 * - firma: görünen ad, ticari unvan, vergi no ve merkez il (firma kaydı bu adımda açılır)
 * - bolge: hizmet verdiği iller
 * - tanitim: tanıtım yazısı (isteğe bağlı; onaya göndermeyi engellemez)
 * - belgeler: K3, vergi levhası, ticaret sicil
 * - arac: ruhsat + plakalı 3 fotoğraf
 * - onay: "Onaya gönder"; karar yönetimde
 */
export const SETUP_STEPS = ['firma', 'bolge', 'tanitim', 'belgeler', 'arac', 'onay'] as const;
export type SetupStepKey = (typeof SETUP_STEPS)[number];
/** Atlanabilen adımlar */
export const OPTIONAL_SETUP_STEPS: readonly SetupStepKey[] = ['tanitim'];
/**
 * Onaya göndermek için yeterli adımlar (kullanıcı kararı 2026-12-07: firmalar belgeleri toplamakta zorlanıyor,
 * eksik belge/araçla da gönderebilsin). Belge ve araç yine zorunlu adımdır: yönetim onayı için gerekir
 * (eksikse yönetim yalnızca gerekçeyle onaylar) ve firma gönderdikten sonra da yükleyebilir.
 */
export const SUBMIT_REQUIRED_STEPS: readonly SetupStepKey[] = ['firma', 'bolge'];

/**
 * Sihirbazın gösterdiği durum:
 * NO_PROFILE firma bilgisi yok · INCOMPLETE zorunlu adım eksik · READY onaya gönderilebilir ·
 * IN_REVIEW gönderildi, yönetimde · VERIFIED onaylı · REJECTED reddedildi (düzeltip yeniden gönderir)
 */
export type SetupStatus = 'NO_PROFILE' | 'INCOMPLETE' | 'READY' | 'IN_REVIEW' | 'VERIFIED' | 'REJECTED';

export type SetupCompany = {
  verificationStatus: VerificationStatus;
  verificationNote: string | null;
  description: string | null;
  serviceAreaSetAt: Date | null;
  reviewRequestedAt: Date | null;
  documents: { type: CompanyDocumentType; status: VerificationStatus }[];
  vehicles: { status: VerificationStatus }[];
} | null;

export function companySetup(company: SetupCompany) {
  const missingDocs = company ? missingDocumentTypes(company.documents) : REQUIRED_DOCUMENT_TYPES;
  const done: Record<SetupStepKey, boolean> = {
    firma: !!company,
    bolge: !!company?.serviceAreaSetAt,
    tanitim: !!company?.description?.trim(),
    belgeler: !!company && missingDocs.length === 0,
    arac: !!company && hasLiveVehicle(company.vehicles),
    onay: false,
  };
  const requiredDone = SETUP_STEPS.every((key) => key === 'onay' || OPTIONAL_SETUP_STEPS.includes(key) || done[key]);
  const submittable = SUBMIT_REQUIRED_STEPS.every((key) => done[key]);
  const verified = company?.verificationStatus === VerificationStatus.VERIFIED;
  done.onay =
    verified || (company?.verificationStatus === VerificationStatus.PENDING && !!company.reviewRequestedAt && submittable);
  /** Onay için eksik kalanlar (yüklenmemiş ya da reddedilmiş belge/araç); gönderilmiş başvuruda da gösterilir */
  const missingForApproval = company && !verified
    ? [
        ...missingDocs.map((type) => DOCUMENT_LABELS[type]),
        ...(hasLiveVehicle(company.vehicles) ? [] : [MISSING_VEHICLE_LABEL]),
      ]
    : [];

  let status: SetupStatus;
  if (!company) status = 'NO_PROFILE';
  else if (verified) status = 'VERIFIED';
  else if (company.verificationStatus === VerificationStatus.REJECTED) status = 'REJECTED';
  else if (done.onay) status = 'IN_REVIEW';
  else status = requiredDone ? 'READY' : 'INCOMPLETE';

  const steps = SETUP_STEPS.map((key) => ({ key, done: done[key], optional: OPTIONAL_SETUP_STEPS.includes(key) }));
  return {
    status,
    steps,
    doneCount: steps.filter((s) => s.done).length,
    total: steps.length,
    /** Sıradaki adım: tamamlanmamış ilk zorunlu adım; zorunlular bittiyse onay */
    current: (steps.find((s) => !s.done && !s.optional)?.key ?? 'onay') as SetupStepKey,
    /**
     * Onaya gönder düğmesi açık mı: firma bilgisi ve bölge yeterli, belge/araç eksik olabilir
     * (reddedilen firma düzeltip yeniden gönderebilir)
     */
    canSubmit: submittable && (status === 'READY' || status === 'INCOMPLETE' || status === 'REJECTED'),
    missingDocuments: missingDocs.map((type) => ({ type, label: DOCUMENT_LABELS[type] })),
    missingForApproval,
    verificationNote: company?.verificationStatus === VerificationStatus.REJECTED ? company.verificationNote : null,
    reviewRequestedAt: company?.reviewRequestedAt ?? null,
  };
}

export type CompanySetup = ReturnType<typeof companySetup>;

/** companySetup için firma alanları */
export const SETUP_COMPANY_SELECT = {
  verificationStatus: true,
  verificationNote: true,
  description: true,
  serviceAreaSetAt: true,
  reviewRequestedAt: true,
  documents: { select: { type: true, status: true } },
  vehicles: { select: { status: true } },
} satisfies Prisma.CompanySelect;

/** onboardingMissing'in veritabanı karşılığı: firma bilgisi ya da yüklenmesi gereken belge/aracı eksik firma hesapları */
export const onboardingIncompleteWhere = (): Prisma.UserWhereInput => ({
  role: UserRole.COMPANY,
  deletedAt: null,
  OR: [
    { company: { is: null } },
    {
      company: {
        is: {
          deletedAt: null,
          verificationStatus: VerificationStatus.PENDING,
          OR: [
            ...REQUIRED_DOCUMENT_TYPES.map((type) => ({
              documents: { none: { type, status: { not: VerificationStatus.REJECTED } } },
            })),
            { vehicles: { none: { status: { not: VerificationStatus.REJECTED } } } },
          ],
        },
      },
    },
  ],
});

/** Eksiklerin hesaplanması için firma alanları (onboardingMissing ile birlikte) */
export const ONBOARDING_COMPANY_SELECT = {
  verificationStatus: true,
  createdAt: true,
  documents: { select: { type: true, status: true, createdAt: true } },
  vehicles: { select: { status: true, createdAt: true } },
} satisfies Prisma.CompanySelect;

/**
 * Hatırlatma sayacının başladığı an: kayıt, firma bilgisi, son belge ya da araç yüklemesi.
 * Firma ilerleme kaydettikçe hatırlatmalar yeniden 1., 3., 7. ve 30. günde gider.
 */
export function lastOnboardingProgress(user: {
  createdAt: Date;
  company: { createdAt: Date; documents: { createdAt: Date }[]; vehicles: { createdAt: Date }[] } | null;
}): Date {
  const times = [user.createdAt.getTime()];
  if (user.company) {
    times.push(user.company.createdAt.getTime());
    for (const d of user.company.documents) times.push(d.createdAt.getTime());
    for (const v of user.company.vehicles) times.push(v.createdAt.getTime());
  }
  return new Date(Math.max(...times));
}
