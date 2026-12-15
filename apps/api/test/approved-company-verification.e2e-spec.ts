import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DomainEvents } from './../src/events/domain-events.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addApprovedDocuments, markVerified, retryOnConflict } from './helpers.js';

// Yönetimin onayladığı firma, e-posta kodunu girmemiş olsa da teklif verir (kullanıcı kararı 2026-12-15).
// Onaysız firmada ve müşteride kural aynı. Çalışan bir MariaDB/MySQL gerektirir.
describe('Onaylı firmada hesap doğrulaması (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phones = { customer: '+905320007201', company: '+905320007202' };
  const tokens: Record<string, string> = {};
  let companyId: string;
  let requestId: string;

  const http = () => request(app.getHttpServer());
  const auth = (who: keyof typeof phones) => ({ Authorization: `Bearer ${tokens[who]}` });
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const quoteBody = { priceTry: 20000, crewSize: 3, vehicleType: 'KAMYON' };

  const cleanup = async () => {
    const users = { phone: { in: Object.values(phones) } };
    await prisma.quote.deleteMany({ where: { request: { customer: users } } });
    await prisma.movingRequest.deleteMany({ where: { customer: users } });
    await prisma.company.deleteMany({ where: { owner: users } });
    await prisma.auditLog.deleteMany({ where: { actor: users } });
    await prisma.user.deleteMany({ where: users });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await retryOnConflict(cleanup);

    tokens.customer = (
      await http()
        .post('/v1/auth/register')
        .send({ role: 'CUSTOMER', fullName: 'Onay Müşteri', phone: phones.customer, password: 'GucluSifre123' })
        .expect(201)
    ).body.accessToken;
    tokens.company = (
      await http()
        .post('/v1/auth/register')
        .send({ role: 'COMPANY', fullName: 'Onay Firma', phone: phones.company, email: 'onayli-firma@test.local', password: 'GucluSifre123' })
        .expect(201)
    ).body.accessToken;
    // Yalnızca müşteri doğrulanır; firma sahibinin e-postası doğrulanmamış kalır
    await markVerified(prisma, [phones.customer]);

    companyId = (
      await http()
        .post('/v1/company/profile')
        .set(auth('company'))
        .send({ legalName: 'Onay Nakliyat Ltd.', displayName: 'Onay Nakliyat', taxNumber: '5550007201', cityCode: '34', serviceCityCodes: ['34', '06'] })
        .expect(201)
    ).body.id;
    await addApprovedDocuments(prisma, [companyId]);

    requestId = (
      await http()
        .post('/v1/requests')
        .set(auth('customer'))
        .send({
          fromCityCode: '34', fromDistrict: 'kadikoy', fromAddress: 'Moda Cad. No:1', fromFloor: 1, fromHasElevator: true,
          toCityCode: '06', toDistrict: 'cankaya', toAddress: 'Atatürk Blv. No:10', toFloor: 1, toHasElevator: true,
          homeType: 'TWO_PLUS_ONE', moveDate: inDays(20),
        })
        .expect(201)
    ).body.id;
  });

  afterAll(async () => {
    await app.get(DomainEvents).drain();
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('onaysız firmada hesap doğrulanmamış görünür (kart ve kod adımı kalır)', async () => {
    const me = await http().get('/v1/auth/me').set(auth('company')).expect(200);
    expect(me.body).toMatchObject({ emailVerified: false, verified: false });
  });

  it('yönetim onaylayınca kod girmeden doğrulanmış sayılır ve teklif verir', async () => {
    await prisma.company.update({ where: { id: companyId }, data: { verificationStatus: 'VERIFIED', verifiedAt: new Date() } });

    const me = await http().get('/v1/auth/me').set(auth('company')).expect(200);
    // Gerçek e-posta durumu değişmez; yalnızca teklif için doğrulama aranmaz
    expect(me.body).toMatchObject({ emailVerified: false, verified: true });

    await http().post(`/v1/company/requests/${requestId}/quotes`).set(auth('company')).send(quoteBody).expect(201);
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: phones.company } });
    expect(user.emailVerifiedAt).toBeNull();
  });

  it('firma yeniden incelemeye düşerse doğrulama yine istenir', async () => {
    await prisma.company.update({ where: { id: companyId }, data: { verificationStatus: 'PENDING' } });
    const me = await http().get('/v1/auth/me').set(auth('company')).expect(200);
    expect(me.body.verified).toBe(false);
    await prisma.company.update({ where: { id: companyId }, data: { verificationStatus: 'VERIFIED' } });
  });
});
