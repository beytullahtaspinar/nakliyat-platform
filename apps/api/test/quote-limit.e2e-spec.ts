import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DomainEvents } from './../src/events/domain-events.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import type { QuoteSettings } from './../src/quotes/quote-settings.js';
import { QuoteSettingsService } from './../src/quotes/quote-settings.service.js';
import { addApprovedDocuments, markVerified, retryOnConflict } from './helpers.js';

// Talep başına teklif sınırı: yönetim ayarı, API'de zorunlu sınır, geri çekilen teklifin yer açması, aynı anda gelen
// teklifler. Çalışan bir MariaDB/MySQL gerektirir.
// Ayar tek satırlık ortak kayıt: diğer test dosyaları paralel koştuğu için küçük sınır veritabanına yazılmaz,
// bu dosyanın uygulamasında get üzerine yazılarak verilir.
describe('Teklif sınırı (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phones = {
    customer: '+905320003001',
    companyA: '+905320003002',
    companyB: '+905320003003',
    companyC: '+905320003004',
    companyD: '+905320003005',
    admin: '+905320003006',
  };
  const companies = ['companyA', 'companyB', 'companyC', 'companyD'] as const;
  type Company = (typeof companies)[number];
  const tokens: Record<string, string> = {};
  let overrides: Partial<QuoteSettings> = {};
  let requestId: string;
  const quoteIds: Partial<Record<Company, string>> = {};

  const http = () => request(app.getHttpServer());
  const auth = (who: keyof typeof phones) => ({ Authorization: `Bearer ${tokens[who]}` });
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const quoteBody = { priceTry: 20000, crewSize: 3, vehicleType: 'KAMYON' };
  const quote = (who: Company, id = requestId) => http().post(`/v1/company/requests/${id}/quotes`).set(auth(who)).send(quoteBody);

  const cleanup = async () => {
    const users = { phone: { in: Object.values(phones) } };
    await prisma.quoteSettings.deleteMany();
    await prisma.quote.deleteMany({ where: { request: { customer: users } } });
    await prisma.movingRequest.deleteMany({ where: { customer: users } });
    await prisma.company.deleteMany({ where: { owner: users } });
    await prisma.auditLog.deleteMany({ where: { actor: users } });
    await prisma.user.deleteMany({ where: users });
  };

  const newRequest = async () => {
    const res = await http()
      .post('/v1/requests')
      .set(auth('customer'))
      .send({
        fromCityCode: '34', fromDistrict: 'kadikoy', fromAddress: 'Moda Cad. No:1', fromFloor: 1, fromHasElevator: true,
        toCityCode: '06', toDistrict: 'cankaya', toAddress: 'Atatürk Blv. No:10', toFloor: 1, toHasElevator: true,
        homeType: 'TWO_PLUS_ONE', moveDate: inDays(20),
      })
      .expect(201);
    return res.body.id as string;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await retryOnConflict(cleanup);

    const settings = app.get(QuoteSettingsService);
    const real = settings.get.bind(settings);
    vi.spyOn(settings, 'get').mockImplementation(async () => {
      const r = await real();
      return { ...r, settings: { ...r.settings, ...overrides } };
    });

    for (const who of ['customer', ...companies] as const) {
      const res = await http()
        .post('/v1/auth/register')
        .send({ role: who === 'customer' ? 'CUSTOMER' : 'COMPANY', fullName: `Sınır ${who}`, phone: phones[who], password: 'GucluSifre123' })
        .expect(201);
      tokens[who] = res.body.accessToken;
    }
    await markVerified(prisma, Object.values(phones));
    const ids: string[] = [];
    for (const [i, who] of companies.entries()) {
      const res = await http()
        .post('/v1/company/profile')
        .set(auth(who))
        .send({ legalName: `${who} Sınır Ltd.`, displayName: `${who} Sınır`, taxNumber: `555000300${i + 1}`, cityCode: '34', serviceCityCodes: ['34', '06'] })
        .expect(201);
      ids.push(res.body.id);
    }
    await addApprovedDocuments(prisma, ids);
    await prisma.company.updateMany({ where: { id: { in: ids } }, data: { verificationStatus: 'VERIFIED', verifiedAt: new Date() } });
    await prisma.user.create({
      data: { role: 'ADMIN', fullName: 'Sınır Admin', phone: phones.admin, passwordHash: await bcrypt.hash('GucluSifre123', 4) },
    });
    tokens.admin = (await http().post('/v1/auth/login').send({ phone: phones.admin, password: 'GucluSifre123' }).expect(200)).body.accessToken;
    requestId = await newRequest();
  });

  afterAll(async () => {
    await app.get(DomainEvents).drain();
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('varsayılan sınır 10; yalnızca yönetici değiştirir, geçersiz değeri reddeder, karar geçmişine yazar', async () => {
    const res = await http().get('/v1/admin/quote-settings').set(auth('admin')).expect(200);
    expect(res.body).toMatchObject({ settings: { maxQuotesPerRequest: 10 }, defaults: { maxQuotesPerRequest: 10 } });

    await http().get('/v1/admin/quote-settings').set(auth('companyA')).expect(403);
    await http().patch('/v1/admin/quote-settings').set(auth('companyA')).send({ maxQuotesPerRequest: 12 }).expect(403);
    for (const bad of [0, 51, 2.5, '12']) {
      await http().patch('/v1/admin/quote-settings').set(auth('admin')).send({ maxQuotesPerRequest: bad }).expect(400);
    }
    await http().patch('/v1/admin/quote-settings').set(auth('admin')).send({ bilinmeyen: 1 }).expect(400);

    // Paralel testler etkilenmesin: varsayılandan büyük değer yazılır
    const saved = await http().patch('/v1/admin/quote-settings').set(auth('admin')).send({ maxQuotesPerRequest: 12 }).expect(200);
    expect(saved.body.settings).toEqual({ maxQuotesPerRequest: 12 });
    const log = await prisma.auditLog.findFirst({ where: { action: 'quote-settings.update', actor: { phone: phones.admin } } });
    expect(log?.details).toMatchObject({ before: { maxQuotesPerRequest: 10 }, after: { maxQuotesPerRequest: 12 } });

    const list = await http().get('/v1/company/requests').set(auth('companyA')).expect(200);
    expect(list.body.items.find((r: { id: string }) => r.id === requestId)).toMatchObject({ quoteCount: 0, quoteLimit: 12, quoteLimitReached: false });
  });

  it('sınır dolunca yeni firma teklif veremez; listede ve ayrıntıda "sınır doldu" görünür', async () => {
    overrides = { maxQuotesPerRequest: 2 };
    quoteIds.companyA = (await quote('companyA').expect(201)).body.id;
    quoteIds.companyB = (await quote('companyB').expect(201)).body.id;

    const full = await quote('companyC').expect(409);
    expect(full.body.message).toBe('Bu talebe en fazla 2 firma teklif verebilir; teklif sınırı doldu');
    // Zaten teklif veren firmaya sınır değil, mevcut teklifi gösterilir
    expect((await quote('companyA').expect(409)).body.message).toContain('zaten teklif verdiniz');
    expect(await prisma.quote.count({ where: { requestId } })).toBe(2);

    const list = await http().get('/v1/company/requests').set(auth('companyC')).expect(200);
    expect(list.body.items.find((r: { id: string }) => r.id === requestId)).toMatchObject({
      quoteCount: 2,
      quoteLimit: 2,
      quoteLimitReached: true,
      myQuote: null,
    });
    const detail = await http().get(`/v1/company/requests/${requestId}`).set(auth('companyC')).expect(200);
    expect(detail.body).toMatchObject({ quoteCount: 2, quoteLimit: 2, quoteLimitReached: true });

    // Sınır doluyken teklif veren firma kendi teklifini güncelleyebilir
    await http().patch(`/v1/company/quotes/${quoteIds.companyA}`).set(auth('companyA')).send({ priceTry: 19000 }).expect(200);
  });

  it('geri çekilen teklif sayılmaz: yeri başka firmaya açılır', async () => {
    await http().post(`/v1/company/quotes/${quoteIds.companyB}/withdraw`).set(auth('companyB')).expect(200);
    const list = await http().get('/v1/company/requests').set(auth('companyC')).expect(200);
    expect(list.body.items.find((r: { id: string }) => r.id === requestId)).toMatchObject({ quoteCount: 1, quoteLimitReached: false });

    await quote('companyC').expect(201);
    await quote('companyD').expect(409);
    // Geri çeken firma yeniden teklif veremez (firma başına tek teklif kuralı)
    expect((await quote('companyB').expect(409)).body.message).toContain('zaten teklif verdiniz');
  });

  it('aynı anda gelen tekliflerde sınır aşılmaz', async () => {
    overrides = { maxQuotesPerRequest: 2 };
    const id = await newRequest();
    const results = await Promise.all(companies.map((who) => quote(who, id)));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 409, 409]);
    expect(await prisma.quote.count({ where: { requestId: id } })).toBe(2);
  });
});
