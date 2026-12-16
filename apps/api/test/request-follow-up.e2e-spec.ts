import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { CreditsService } from './../src/credits/credits.service.js';
import { DomainEvents } from './../src/events/domain-events.js';
import { todayInTurkey } from './../src/media/company-document-rules.js';
import { NOTIFICATION_CHANNELS, type ChannelProvider, type Recipient } from './../src/notifications/channels/channel.js';
import type { NotificationContent } from './../src/notifications/templates.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { RequestFollowUpService } from './../src/requests/request-follow-up.service.js';
import { moveWindowEnd, requestExpiresAt } from './../src/requests/request-rules.js';
import { addApprovedDocuments, markVerified, retryOnConflict } from './helpers.js';

class FakeEmail implements ChannelProvider {
  readonly channel = 'EMAIL' as const;
  sent: { to: string | null; content: NotificationContent }[] = [];
  async send(recipient: Recipient, content: NotificationContent) {
    this.sent.push({ to: recipient.email, content });
    return { status: 'SENT' as const };
  }
}

// Teklif seçilmeyen talepler: süre dolumu (esnek tarih dahil), teklif hatırlatması, "taşındın mı?" sorusu ve istatistik.
// Çalışan bir MariaDB/MySQL gerektirir.
describe('Talep süresi ve müşteri takibi (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let events: DomainEvents;
  let followUp: RequestFollowUpService;
  let credits: CreditsService;
  const email = new FakeEmail();
  const phones = {
    customer: '+905320007301',
    company: '+905320007302',
    company2: '+905320007303',
    admin: '+905320007304',
  };
  const customerEmail = 'musteri-talep-takip@test.local';
  const tokens: Record<string, string> = {};
  const companyIds: Record<'company' | 'company2', string> = { company: '', company2: '' };

  const http = () => request(app.getHttpServer());
  const auth = (who: keyof typeof phones) => ({ Authorization: `Bearer ${tokens[who]}` });
  const today = todayInTurkey();
  const DAY = 86_400_000;
  const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00.000Z`) + offset * DAY);
  const dayText = (offset: number) => day(offset).toISOString().slice(0, 10);
  /** Bugün 10:30 TSİ: bildirim saati */
  const morning = new Date(`${today}T07:30:00.000Z`);
  /** Bugün 22:30 TSİ: bildirim gitmez, süre dolumu çalışır */
  const night = new Date(`${today}T19:30:00.000Z`);
  const scope = () => ({ customer: { phone: phones.customer } });
  const run = (now = morning) => followUp.run(now, scope());
  const mails = (type: string) => email.sent.filter((m) => m.to === customerEmail && m.content.type === type);

  const cleanup = async () => {
    const users = { phone: { in: Object.values(phones) } };
    await prisma.creditTransaction.deleteMany({ where: { company: { owner: users } } });
    await prisma.creditAccount.deleteMany({ where: { company: { owner: users } } });
    await prisma.quote.deleteMany({ where: { request: { customer: users } } });
    await prisma.movingRequest.deleteMany({ where: { customer: users } });
    await prisma.vehicleFile.deleteMany({ where: { vehicle: { company: { owner: users } } } });
    await prisma.vehicle.deleteMany({ where: { company: { owner: users } } });
    await prisma.companyDocument.deleteMany({ where: { company: { owner: users } } });
    await prisma.company.deleteMany({ where: { owner: users } });
    await prisma.auditLog.deleteMany({ where: { actor: users } });
    await prisma.user.deleteMany({ where: users });
  };

  /** Müşteri talep açar (moveDate 5 gün sonra), istenen firmalar teklif verir; ardından taşınma günü `moveOffset`e çekilir */
  const open = async (moveOffset: number, flexible = false, quoters: ('company' | 'company2')[] = ['company']) => {
    const req = await http()
      .post('/v1/requests')
      .set(auth('customer'))
      .send({
        fromCityCode: '61', fromDistrict: 'ortahisar', fromFloor: 1, fromHasElevator: false,
        toCityCode: '61', toDistrict: 'akcaabat', toFloor: 2, toHasElevator: true,
        homeType: 'ONE_PLUS_ONE', moveDate: dayText(5), isDateFlexible: flexible,
      })
      .expect(201);
    const id = req.body.id as string;
    for (const [i, who] of quoters.entries()) {
      await http()
        .post(`/v1/company/requests/${id}/quotes`)
        .set(auth(who))
        .send({ priceTry: 9000 + i * 1000, crewSize: 2, vehicleType: 'KAMYONET' })
        .expect(201);
    }
    await events.drain();
    // Talebi geçmişe/geleceğe taşı: açılış ve teklifler 2 gün önce yapılmış sayılır
    const moveDate = day(moveOffset);
    const openedAt = new Date(morning.getTime() - 2 * DAY);
    const expiresAt = requestExpiresAt(moveDate, flexible, openedAt);
    await prisma.movingRequest.update({ where: { id }, data: { moveDate, expiresAt, createdAt: openedAt, publishedAt: openedAt } });
    await prisma.quote.updateMany({ where: { requestId: id }, data: { createdAt: openedAt, validUntil: expiresAt } });
    email.sent.length = 0;
    return id;
  };
  const status = async (id: string) => (await prisma.movingRequest.findUniqueOrThrow({ where: { id } })).status;
  const visibleToCompany = async (id: string) => {
    const res = await http().get('/v1/company/requests?limit=50').set(auth('company2')).expect(200);
    return res.body.items.some((r: { id: string }) => r.id === id);
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(NOTIFICATION_CHANNELS)
      .useValue([email])
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    events = app.get(DomainEvents);
    followUp = app.get(RequestFollowUpService);
    credits = app.get(CreditsService);
    await retryOnConflict(cleanup);

    for (const who of ['customer', 'company', 'company2'] as const) {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          role: who === 'customer' ? 'CUSTOMER' : 'COMPANY',
          fullName: who === 'customer' ? 'Ayşe Takip' : `Yetkili ${who}`,
          phone: phones[who],
          password: 'GucluSifre123',
          ...(who === 'customer' && { email: customerEmail }),
        })
        .expect(201);
      tokens[who] = res.body.accessToken;
    }
    await markVerified(prisma, Object.values(phones));
    await prisma.user.create({
      data: { role: 'ADMIN', fullName: 'Admin', phone: phones.admin, passwordHash: await bcrypt.hash('GucluSifre123', 4) },
    });
    tokens.admin = (await http().post('/v1/auth/login').send({ phone: phones.admin, password: 'GucluSifre123' }).expect(200)).body.accessToken;

    for (const [who, tax, name] of [['company', '7777777931', 'Takip Bir Nakliyat'], ['company2', '7777777932', 'Takip İki Nakliyat']] as const) {
      const profile = await http()
        .post('/v1/company/profile')
        .set(auth(who))
        .send({ legalName: `${name} Ltd.`, displayName: name, taxNumber: tax, cityCode: '61', serviceCityCodes: ['61'] })
        .expect(201);
      companyIds[who] = profile.body.id;
      await addApprovedDocuments(prisma, [profile.body.id]);
      await http().post(`/v1/admin/companies/${profile.body.id}/verify`).set(auth('admin')).expect(200);
    }
  });

  afterAll(async () => {
    await events.drain();
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('teklif toplama taşınma gününün sonuna, esnek tarihte 3 gün sonrasına kadar sürer (en fazla 30 gün)', async () => {
    const moveDate = new Date('2026-12-20T00:00:00.000Z');
    const opened = new Date('2026-12-10T09:00:00.000Z');
    // 20 Aralık 23:59:59.999 TSİ = 20 Aralık 20:59:59.999 UTC
    expect(moveWindowEnd(moveDate, false).toISOString()).toBe('2026-12-20T20:59:59.999Z');
    expect(moveWindowEnd(moveDate, true).toISOString()).toBe('2026-12-23T20:59:59.999Z');
    expect(requestExpiresAt(moveDate, true, opened).toISOString()).toBe('2026-12-23T20:59:59.999Z');
    expect(requestExpiresAt(new Date('2027-03-01T00:00:00.000Z'), false, opened).toISOString()).toBe('2027-01-09T09:00:00.000Z');

    // Yeni talep bu kuralla açılır; tarih ya da esneklik değişince yeniden hesaplanır
    const res = await http()
      .post('/v1/requests')
      .set(auth('customer'))
      .send({
        fromCityCode: '61', fromDistrict: 'ortahisar', fromFloor: 1, fromHasElevator: false,
        toCityCode: '61', toDistrict: 'akcaabat', toFloor: 2, toHasElevator: true,
        homeType: 'ONE_PLUS_ONE', moveDate: dayText(4),
      })
      .expect(201);
    expect(res.body.expiresAt).toBe(moveWindowEnd(day(4), false).toISOString());
    const patched = await http().patch(`/v1/requests/${res.body.id}`).set(auth('customer')).send({ isDateFlexible: true }).expect(200);
    expect(patched.body.expiresAt).toBe(moveWindowEnd(day(4), true).toISOString());
  });

  it('tarihi (esneklik dahil) geçen, teklif seçilmeyen talep "Süresi doldu" olur, firmalardan kalkar, kabul edilemez', async () => {
    const strict = await open(-1);
    const flexibleOpen = await open(-1, true);
    const flexiblePast = await open(-4, true);
    expect(await visibleToCompany(strict)).toBe(false); // süresi geçmiş: liste zaten gizliyordu
    expect(await visibleToCompany(flexibleOpen)).toBe(true); // esnek: 2 gün daha teklif alır

    const result = await run(night);
    expect(result.expired).toBe(2);
    expect(result).toMatchObject({ reminders: 0, asked: 0 }); // 21:00 TSİ sonrası bildirim yok
    expect(await status(strict)).toBe('EXPIRED');
    expect(await status(flexiblePast)).toBe('EXPIRED');
    expect(await status(flexibleOpen)).toBe('OPEN');
    const quotes = await prisma.quote.findMany({ where: { requestId: strict } });
    expect(quotes.map((q) => q.status)).toEqual(['EXPIRED']);

    // Kabul ve yeni teklif kapalı
    await http().post(`/v1/quotes/${quotes[0]!.id}/accept`).set(auth('customer')).expect(409);
    await http()
      .post(`/v1/company/requests/${strict}/quotes`)
      .set(auth('company2'))
      .send({ priceTry: 8000, crewSize: 2, vehicleType: 'KAMYONET' })
      .expect(409);
    // Firmanın teklif listesinde "Süresi doldu"
    const own = await http().get('/v1/company/quotes?limit=50').set(auth('company')).expect(200);
    expect(own.body.items.find((q: { requestId: string }) => q.requestId === strict)?.status).toBe('EXPIRED');
    expect((await run(night)).expired).toBe(0);
  });

  it('süresi dolan talebin kredi iadesi ayardaki oranla çalışmaya devam eder', async () => {
    const id = await open(-1);
    const quote = await prisma.quote.findFirstOrThrow({ where: { requestId: id } });
    await prisma.quote.update({ where: { id: quote.id }, data: { creditCost: 100 } });
    await run(night);
    expect(await status(id)).toBe('EXPIRED');
    const spy = vi.spyOn(credits, 'getSettings').mockResolvedValue({ settings: { expiredRefundPercent: 50 } } as never);
    try {
      await credits.refundExpired();
      const refunded = await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } });
      expect(refunded.creditRefundedAt).not.toBeNull();
      const tx = await prisma.creditTransaction.findFirstOrThrow({ where: { quoteId: quote.id, type: 'QUOTE_REFUND' } });
      expect(tx.amount).toBe(50);
    } finally {
      spy.mockRestore();
    }
  });

  it('ilk tekliften bir gün sonra seçim yoksa bir kez "teklifleri değerlendirdin mi?"; gece gönderilmez', async () => {
    const id = await open(3, false, ['company', 'company2']);
    expect((await run(night)).reminders).toBe(0);
    // Önceki testteki esnek tarihli, hâlâ açık talep de hatırlatma alır
    expect((await run()).reminders).toBe(2);
    await events.drain();
    const [mail] = mails('REQUEST_FOLLOW_UP').filter((m) => m.content.path.includes(id));
    expect(mail?.content).toMatchObject({ title: '2 teklifi değerlendirdin mi?', path: `/hesabim/talepler/${id}#teklifler` });
    expect(mail?.content.body).toContain('en uygunu');
    expect((await run()).reminders).toBe(0);
  });

  it('tarih geçince "taşındın mı?" sorulur; yanıt firmayla birlikte kaydedilir ve istatistiğe yansır', async () => {
    const id = await open(-1, false, ['company', 'company2']);
    // Henüz soru yok: "taşındın mı" kartı açık ama yanıt yok
    const before = await http().get(`/v1/requests/${id}`).set(auth('customer')).expect(200);
    expect(before.body).toMatchObject({ moveOutcomeOpen: true, moveOutcome: null });

    const result = await run();
    expect(result).toMatchObject({ asked: 1 });
    await events.drain();
    const [mail] = mails('REQUEST_FOLLOW_UP').filter((m) => m.content.title === 'Taşındın mı? Hangi firmayla?');
    expect(mail?.content.path).toBe(`/hesabim/talepler/${id}#tasinma-sorusu`);
    expect((await run()).asked).toBe(0);

    // Teklif vermemiş firma seçilemez
    await http().post(`/v1/requests/${id}/move-outcome`).set(auth('customer')).send({ outcome: 'PLATFORM_COMPANY', companyId: 'yok' }).expect(400);
    await http().post(`/v1/requests/${id}/move-outcome`).set(auth('customer')).send({ outcome: 'BILMEM' }).expect(400);
    await http().post(`/v1/requests/${id}/move-outcome`).set(auth('company')).send({ outcome: 'GAVE_UP' }).expect(403);
    const answered = await http()
      .post(`/v1/requests/${id}/move-outcome`)
      .set(auth('customer'))
      .send({ outcome: 'PLATFORM_COMPANY', companyId: companyIds.company2 })
      .expect(200);
    expect(answered.body).toMatchObject({ moveOutcome: 'PLATFORM_COMPANY', moveOutcomeCompanyId: companyIds.company2 });

    // Yanıt değiştirilebilir; başka yanıtta firma tutulmaz
    const other = await open(-2);
    await http().post(`/v1/requests/${other}/move-outcome`).set(auth('customer')).send({ outcome: 'OTHER_COMPANY', companyId: companyIds.company }).expect(200);
    expect((await prisma.movingRequest.findUniqueOrThrow({ where: { id: other } })).moveOutcomeCompanyId).toBeNull();

    const stats = await http().get('/v1/admin/stats?days=7').set(auth('admin')).expect(200);
    const m = stats.body.moveOutcomes;
    expect(m.platformCompany).toBeGreaterThanOrEqual(1);
    expect(m.otherCompany).toBeGreaterThanOrEqual(1);
    expect(m.topCompanies.some((c: { id: string; name: string }) => c.id === companyIds.company2 && c.name === 'Takip İki Nakliyat')).toBe(true);
    expect(stats.body.funnel.expired).toBeGreaterThanOrEqual(0);
  });

  it('taşınma günü gelmeden ya da teklifsiz talepte soru yanıtlanamaz; eski talepler sorulmaz', async () => {
    const future = await open(2);
    await http().post(`/v1/requests/${future}/move-outcome`).set(auth('customer')).send({ outcome: 'NOT_MOVED' }).expect(409);
    const noQuotes = await open(-1, false, []);
    await http().post(`/v1/requests/${noQuotes}/move-outcome`).set(auth('customer')).send({ outcome: 'NOT_MOVED' }).expect(409);
    const old = await open(-20);
    await run();
    expect((await prisma.movingRequest.findUniqueOrThrow({ where: { id: old } })).moveOutcomeAskedAt).toBeNull();
    expect(await status(old)).toBe('EXPIRED');
  });
});
