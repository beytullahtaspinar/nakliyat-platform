import { canRemindManually, dueOnboardingStep, isSendingHour, lastOnboardingProgress, companySetup, onboardingMissing } from './onboarding-rules.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// 2 Kasım 2026 12:00 TSİ
const now = new Date('2026-11-02T09:00:00Z');
const user = (ageMs: number, step = 0, remindedAgoMs?: number) => ({
  createdAt: new Date(now.getTime() - ageMs),
  onboardingReminderStep: step,
  onboardingRemindedAt: remindedAgoMs === undefined ? null : new Date(now.getTime() - remindedAgoMs),
});

describe('firma kaydı hatırlatma kuralları', () => {
  it('ilk gün dolmadan hatırlatma yok', () => {
    expect(dueOnboardingStep(user(23 * HOUR), now)).toBeNull();
  });

  it('1. gün birinci, 3. gün ikinci hatırlatma', () => {
    expect(dueOnboardingStep(user(DAY), now)).toBe(1);
    expect(dueOnboardingStep(user(2 * DAY, 1), now)).toBeNull();
    expect(dueOnboardingStep(user(3 * DAY, 1), now)).toBe(2);
    expect(dueOnboardingStep(user(5 * DAY, 2), now)).toBeNull();
  });

  it('1 hafta ve 1 ay sonra birer hatırlatma daha, aydan sonra hiç', () => {
    expect(dueOnboardingStep(user(6 * DAY, 2), now)).toBeNull();
    expect(dueOnboardingStep(user(7 * DAY, 2), now)).toBe(3);
    expect(dueOnboardingStep(user(29 * DAY, 3), now)).toBeNull();
    expect(dueOnboardingStep(user(30 * DAY, 3), now)).toBe(4);
    expect(dueOnboardingStep(user(30 * DAY + 20 * HOUR, 4), now)).toBeNull();
    // Ay dolduktan bir gün sonra, hiç hatırlatma almamış eski hesaba da gitmez
    expect(dueOnboardingStep(user(32 * DAY), now)).toBeNull();
  });

  it('iki adım birden geçmişse yalnızca sonuncusu gider', () => {
    expect(dueOnboardingStep(user(4 * DAY), now)).toBe(2);
  });

  it('31 günden eski hesaplara otomatik hatırlatma gitmez', () => {
    expect(dueOnboardingStep(user(31 * DAY + HOUR), now)).toBeNull();
  });

  it('yönetici 12 saat içinde hatırlattıysa otomatik hatırlatma bekler', () => {
    expect(dueOnboardingStep(user(DAY, 0, 2 * HOUR), now)).toBeNull();
    expect(dueOnboardingStep(user(DAY, 0, 13 * HOUR), now)).toBe(1);
    expect(canRemindManually(new Date(now.getTime() - 11 * HOUR), now)).toBe(false);
    expect(canRemindManually(null, now)).toBe(true);
  });

  it('yalnızca TSİ 09:00-21:00 arasında gönderilir', () => {
    expect(isSendingHour(new Date('2026-11-02T05:59:00Z'))).toBe(false); // 08:59 TSİ
    expect(isSendingHour(new Date('2026-11-02T06:00:00Z'))).toBe(true); // 09:00 TSİ
    expect(isSendingHour(new Date('2026-11-02T17:59:00Z'))).toBe(true); // 20:59 TSİ
    expect(isSendingHour(new Date('2026-11-02T18:00:00Z'))).toBe(false); // 21:00 TSİ
  });
});

describe('kaydı yarım firmanın eksikleri', () => {
  const company = (documents: { type: 'K3_LICENSE' | 'TAX_CERTIFICATE' | 'TRADE_REGISTRY'; status: 'PENDING' | 'VERIFIED' | 'REJECTED' }[], vehicles: ('PENDING' | 'VERIFIED' | 'REJECTED')[] = [], verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED' = 'PENDING') => ({
    verificationStatus,
    documents,
    vehicles: vehicles.map((status) => ({ status })),
  });

  it('firma bilgisi yoksa yalnızca firma bilgileri eksik', () => {
    expect(onboardingMissing(null)).toEqual(['Firma bilgileri']);
  });

  it('yalnızca vergi levhası onaylıysa yalnızca K3/L1 yetki belgesi eksik (ticaret sicil ve araç isteğe bağlı)', () => {
    expect(onboardingMissing(company([{ type: 'TAX_CERTIFICATE', status: 'VERIFIED' }]))).toEqual(['K3 veya L1 yetki belgesi']);
  });

  it('incelemedeki belge eksik sayılmaz, reddedilen sayılır', () => {
    const docs = [
      { type: 'K3_LICENSE' as const, status: 'PENDING' as const },
      { type: 'TAX_CERTIFICATE' as const, status: 'REJECTED' as const },
    ];
    expect(onboardingMissing(company(docs))).toEqual(['Vergi levhası']);
    expect(onboardingMissing(company([...docs, { type: 'TAX_CERTIFICATE', status: 'PENDING' }], ['REJECTED']))).toBeNull();
  });

  it('her şey yüklüyse ya da firma onaylı/reddedilmişse firmanın yapacağı bir şey yok', () => {
    const all = (['K3_LICENSE', 'TAX_CERTIFICATE'] as const).map((type) => ({ type, status: 'PENDING' as const }));
    expect(onboardingMissing(company(all))).toBeNull();
    expect(onboardingMissing(company([], [], 'VERIFIED'))).toBeNull();
    expect(onboardingMissing(company([], [], 'REJECTED'))).toBeNull();
  });

  it('hatırlatma sayacı son ilerlemeden başlar', () => {
    const d = (day: number) => new Date(`2026-11-0${day}T09:00:00Z`);
    expect(lastOnboardingProgress({ createdAt: d(1), company: null })).toEqual(d(1));
    expect(
      lastOnboardingProgress({ createdAt: d(1), company: { createdAt: d(2), documents: [{ createdAt: d(4) }], vehicles: [{ createdAt: d(3) }] } }),
    ).toEqual(d(4));
  });
});

describe('firma kayıt sihirbazı adımları (companySetup)', () => {
  const doc = (type: 'K3_LICENSE' | 'TAX_CERTIFICATE' | 'TRADE_REGISTRY', status: 'PENDING' | 'VERIFIED' | 'REJECTED' = 'PENDING') =>
    ({ type, status }) as never;
  const allDocs = [doc('K3_LICENSE'), doc('TAX_CERTIFICATE')];
  const company = (over: Record<string, unknown> = {}) =>
    ({
      verificationStatus: 'PENDING',
      verificationNote: null,
      description: null,
      serviceAreaSetAt: null,
      reviewRequestedAt: null,
      documents: [],
      vehicles: [],
      ...over,
    }) as never;
  const doneKeys = (setup: ReturnType<typeof companySetup>) => setup.steps.filter((s) => s.done).map((s) => s.key);

  it('firma bilgisi yoksa hiçbir adım tamam değil, sıradaki adım firma adı', () => {
    const setup = companySetup(null);
    expect(setup.status).toBe('NO_PROFILE');
    expect(setup.doneCount).toBe(0);
    expect(setup.total).toBe(6);
    expect(setup.current).toBe('firma');
    expect(setup.canSubmit).toBe(false);
    expect(setup.missingDocuments).toHaveLength(2);
  });

  it('adımlar sırayla tamamlanır; tanıtım isteğe bağlıdır ve sıradaki adım sayılmaz', () => {
    expect(companySetup(company()).current).toBe('bolge');
    const setup = companySetup(company({ serviceAreaSetAt: now }));
    expect(setup.current).toBe('belgeler');
    expect(setup.steps.find((s) => s.key === 'tanitim')?.optional).toBe(true);
    expect(setup.steps.find((s) => s.key === 'arac')?.optional).toBe(true);
    expect(doneKeys(companySetup(company({ serviceAreaSetAt: now, description: '  ' })))).toEqual(['firma', 'bolge']);
    expect(doneKeys(companySetup(company({ serviceAreaSetAt: now, description: 'Yazı' })))).toEqual(['firma', 'bolge', 'tanitim']);
  });

  it('reddedilen belge eksik sayılır; araç isteğe bağlı, eksik sayılmaz', () => {
    const setup = companySetup(
      company({
        serviceAreaSetAt: now,
        documents: [doc('K3_LICENSE', 'REJECTED'), doc('TAX_CERTIFICATE'), doc('TRADE_REGISTRY', 'VERIFIED')],
        vehicles: [{ status: 'REJECTED' }],
      }),
    );
    expect(setup.missingDocuments.map((d) => d.type)).toEqual(['K3_LICENSE']);
    expect(setup.current).toBe('belgeler');
    expect(setup.status).toBe('INCOMPLETE');
    expect(setup.missingForApproval).toEqual(['K3 veya L1 yetki belgesi']);
  });

  it('firma bilgisi ve bölge yeterli: belge/araç eksikken de onaya gönderilebilir', () => {
    expect(companySetup(company()).canSubmit).toBe(false);
    const setup = companySetup(company({ serviceAreaSetAt: now }));
    expect(setup.status).toBe('INCOMPLETE');
    expect(setup.canSubmit).toBe(true);
    expect(setup.current).toBe('belgeler');

    const sent = companySetup(company({ serviceAreaSetAt: now, reviewRequestedAt: now }));
    expect(sent.status).toBe('IN_REVIEW');
    expect(sent.canSubmit).toBe(false);
    expect(sent.missingForApproval).toHaveLength(2);
    expect(doneKeys(sent)).toEqual(['firma', 'bolge', 'onay']);
  });

  it('zorunlular bitince onaya gönderilebilir (araçsız da); gönderince incelemede', () => {
    const noVehicle = companySetup(company({ serviceAreaSetAt: now, documents: allDocs }));
    expect(noVehicle.status).toBe('READY');
    expect(noVehicle.current).toBe('onay');
    expect(noVehicle.missingForApproval).toEqual([]);
    const ready = company({ serviceAreaSetAt: now, documents: allDocs, vehicles: [{ status: 'PENDING' }] });
    const setup = companySetup(ready);
    expect(setup.status).toBe('READY');
    expect(setup.current).toBe('onay');
    expect(setup.canSubmit).toBe(true);
    expect(setup.doneCount).toBe(4);

    const sent = companySetup(company({ serviceAreaSetAt: now, documents: allDocs, vehicles: [{ status: 'PENDING' }], reviewRequestedAt: now }));
    expect(sent.status).toBe('IN_REVIEW');
    expect(sent.canSubmit).toBe(false);
    expect(sent.missingForApproval).toEqual([]);
    expect(doneKeys(sent)).toContain('onay');
  });

  it('gönderdikten sonra belge silinirse başvuru incelemede kalır, eksik listesinde görünür', () => {
    const setup = companySetup(company({ serviceAreaSetAt: now, documents: allDocs.slice(1), vehicles: [{ status: 'PENDING' }], reviewRequestedAt: now }));
    expect(setup.status).toBe('IN_REVIEW');
    expect(setup.missingForApproval).toEqual(['K3 veya L1 yetki belgesi']);
  });

  it('onaylı firma tamam; reddedilen firma gerekçeyi görür ve yeniden gönderebilir', () => {
    expect(companySetup(company({ verificationStatus: 'VERIFIED' })).status).toBe('VERIFIED');
    const rejected = companySetup(
      company({
        verificationStatus: 'REJECTED',
        verificationNote: 'Vergi levhası okunmuyor',
        serviceAreaSetAt: now,
        documents: allDocs,
        vehicles: [{ status: 'VERIFIED' }],
        reviewRequestedAt: now,
      }),
    );
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.verificationNote).toBe('Vergi levhası okunmuyor');
    expect(rejected.canSubmit).toBe(true);
    expect(doneKeys(rejected)).not.toContain('onay');
  });
});
