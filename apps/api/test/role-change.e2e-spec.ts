import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { OAUTH_ONLY_PASSWORD } from './../src/auth/auth.service.js';
import { DomainEvents } from './../src/events/domain-events.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { markVerified, retryOnConflict } from './helpers.js';

// Yanlış türde açılan hesabı düzeltme: müşteri → firma (kendisi ya da yönetici), firma → müşteri (yönetici).
describe('Hesap türü değiştirme (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phones = {
    fresh: '+905320024001',
    active: '+905320024002',
    company: '+905320024003',
    admin: '+905320024004',
    byAdmin: '+905320024005',
  };
  const password = 'GucluSifre123';
  const tokens: Record<string, string> = {};
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  const requestBody = () => ({
    fromCityCode: '34',
    fromDistrict: 'kadikoy',
    fromAddress: 'Caferağa Mah. Moda Cad. No:1 D:5',
    fromFloor: 3,
    fromHasElevator: false,
    toCityCode: '06',
    toDistrict: 'cankaya',
    toAddress: 'Kızılay Mah. Atatürk Blv. No:10 D:2',
    toFloor: 2,
    toHasElevator: true,
    homeType: 'TWO_PLUS_ONE',
    moveDate: inDays(20),
    needsPacking: false,
  });

  const http = () => request(app.getHttpServer());
  const auth = (who: keyof typeof phones) => ({ Authorization: `Bearer ${tokens[who]}` });
  const userOf = (who: keyof typeof phones) => prisma.user.findUniqueOrThrow({ where: { phone: phones[who] } });

  const cleanup = async () => {
    const users = await prisma.user.findMany({ where: { phone: { in: Object.values(phones) } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entityId: { in: ids } }] } });
    await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
    await prisma.movingRequest.deleteMany({ where: { customerId: { in: ids } } });
    await prisma.company.deleteMany({ where: { ownerId: { in: ids } } });
    await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
    await prisma.verificationCode.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await retryOnConflict(cleanup);
    for (const [who, role] of [
      ['fresh', 'CUSTOMER'],
      ['active', 'CUSTOMER'],
      ['company', 'COMPANY'],
      ['byAdmin', 'CUSTOMER'],
    ] as const) {
      const res = await http()
        .post('/v1/auth/register')
        .send({ role, fullName: `Tür ${who}`, phone: phones[who], email: `tur-${who}@example.com`, password })
        .expect(201);
      tokens[who] = res.body.accessToken;
    }
    await markVerified(prisma, Object.values(phones));
    const admin = await prisma.user.create({
      data: { role: 'ADMIN', fullName: 'Tür Yönetici', phone: phones.admin, passwordHash: OAUTH_ONLY_PASSWORD },
    });
    tokens.admin = await app.get(JwtService).signAsync({ sub: admin.id, role: 'ADMIN' });
  });

  afterAll(async () => {
    await app.get(DomainEvents).drain();
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('yeni müşteri hesabı firmaya çevrilebilir görünür', async () => {
    const res = await http().get('/v1/auth/me/company-conversion').set(auth('fresh')).expect(200);
    expect(res.body).toEqual({ allowed: true, blockers: [], draftRequests: 0 });
  });

  it('firma hesabı kendini çeviremez, oturumsuz istek reddedilir', async () => {
    await http().get('/v1/auth/me/company-conversion').set(auth('company')).expect(403);
    await http().post('/v1/auth/me/company-conversion').set(auth('company')).expect(403);
    await http().post('/v1/auth/me/company-conversion').expect(401);
  });

  it('yayında talebi olan müşteri çeviremez, nedeni söylenir', async () => {
    await http().post('/v1/requests').set(auth('active')).send(requestBody()).expect(201);
    const check = await http().get('/v1/auth/me/company-conversion').set(auth('active')).expect(200);
    expect(check.body.allowed).toBe(false);
    expect(check.body.blockers.map((b: { code: string }) => b.code)).toEqual(['ACTIVE_REQUESTS']);
    const res = await http().post('/v1/auth/me/company-conversion').set(auth('active')).expect(409);
    expect(res.body.message).toContain('iptal');
    expect((await userOf('active')).role).toBe('CUSTOMER');
  });

  it('müşteri kendi hesabını firmaya çevirir: aynı kişi bilgileri, yeni anahtar, taslak talep iptal, denetim kaydı', async () => {
    const before = await userOf('fresh');
    // Doğrulanmamış müşterinin talebi gibi yayınlanmamış bir talep
    const draft = await http().post('/v1/requests').set(auth('fresh')).send(requestBody()).expect(201);
    await prisma.movingRequest.update({ where: { id: draft.body.id }, data: { status: 'DRAFT' } });
    expect((await http().get('/v1/auth/me/company-conversion').set(auth('fresh')).expect(200)).body.draftRequests).toBe(1);

    const res = await http().post('/v1/auth/me/company-conversion').set(auth('fresh')).expect(200);
    expect(res.body.user).toMatchObject({ id: before.id, role: 'COMPANY', phone: phones.fresh, emailVerified: true });
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();

    const after = await userOf('fresh');
    expect(after).toMatchObject({ role: 'COMPANY', passwordHash: before.passwordHash, email: before.email });
    expect((await prisma.movingRequest.findUniqueOrThrow({ where: { id: draft.body.id } })).status).toBe('CANCELLED');
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.role_change', entityId: before.id } });
    expect(log).toMatchObject({ actorId: before.id, details: { from: 'CUSTOMER', to: 'COMPANY', source: 'self', cancelledDraftRequests: 1 } });

    // Eski anahtar da artık firma yetkisiyle çalışır (rol veritabanından okunur); firma sihirbazı açılır
    const setup = await http().get('/v1/company/setup').set({ Authorization: `Bearer ${res.body.accessToken}` }).expect(200);
    expect(setup.body).toBeTruthy();
    await http().post('/v1/auth/me/company-conversion').set({ Authorization: `Bearer ${res.body.accessToken}` }).expect(403);
  });

  it('yönetici müşteri hesabını firmaya çevirir, kullanıcının oturumları kapanır', async () => {
    const user = await userOf('byAdmin');
    const check = await http().get(`/v1/admin/users/${user.id}/role-change?role=COMPANY`).set(auth('admin')).expect(200);
    expect(check.body.allowed).toBe(true);
    await http().post(`/v1/admin/users/${user.id}/role`).set(auth('byAdmin')).send({ role: 'COMPANY' }).expect(403);
    const res = await http().post(`/v1/admin/users/${user.id}/role`).set(auth('admin')).send({ role: 'COMPANY' }).expect(200);
    expect(res.body.role).toBe('COMPANY');
    expect(await prisma.refreshToken.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
    const admin = await userOf('admin');
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.role_change', entityId: user.id } });
    expect(log).toMatchObject({ actorId: admin.id, details: { from: 'CUSTOMER', to: 'COMPANY', source: 'admin' } });
    // Aynı türe tekrar çevirmek anlamsız
    await http().post(`/v1/admin/users/${user.id}/role`).set(auth('admin')).send({ role: 'COMPANY' }).expect(400);
  });

  it('yönetici firma bilgisi girilmemiş firma hesabını müşteriye çevirir; firma bilgisi varsa çeviremez', async () => {
    const user = await userOf('byAdmin');
    await http().post(`/v1/admin/users/${user.id}/role`).set(auth('admin')).send({ role: 'CUSTOMER' }).expect(200);
    expect((await userOf('byAdmin')).role).toBe('CUSTOMER');

    const company = await userOf('company');
    await prisma.company.create({
      data: { ownerId: company.id, legalName: 'Tür Nakliyat Ltd.', displayName: 'Tür Nakliyat', taxNumber: '9990240030', cityCode: '34' },
    });
    const check = await http().get(`/v1/admin/users/${company.id}/role-change?role=CUSTOMER`).set(auth('admin')).expect(200);
    expect(check.body.blockers.map((b: { code: string }) => b.code)).toEqual(['COMPANY_PROFILE']);
    await http().post(`/v1/admin/users/${company.id}/role`).set(auth('admin')).send({ role: 'CUSTOMER' }).expect(409);
    await http().post(`/v1/admin/users/${company.id}/role`).set(auth('admin')).send({ role: 'ADMIN' }).expect(400);
    const admin = await userOf('admin');
    await http().post(`/v1/admin/users/${admin.id}/role`).set(auth('admin')).send({ role: 'COMPANY' }).expect(400);
  });
});
