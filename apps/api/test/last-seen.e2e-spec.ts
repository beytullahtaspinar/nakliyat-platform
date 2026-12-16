import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { retryOnConflict } from './helpers.js';

// Son görülme ve yönetimde aktif/pasif süzgeci. Çalışan bir MariaDB/MySQL gerektirir.
describe('Son görülme (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phones = {
    admin: '+905320025001',
    active: '+905320025002',
    passive: '+905320025003',
    never: '+905320025004',
  };
  const allPhones = Object.values(phones);
  const taxNumber = '7777725003';
  const password = 'GucluSifre123';
  let adminToken: string;
  const DAY = 24 * 60 * 60 * 1000;

  const http = () => request(app.getHttpServer());
  const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });
  const seenOf = async (phone: string) => (await prisma.user.findUniqueOrThrow({ where: { phone } })).lastSeenAt;
  /** Yazma beklemeden yapılır: kısa bir süre içinde görünür */
  const waitFor = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 50 && !(await check()); i++) await new Promise((r) => setTimeout(r, 20));
  };

  const cleanup = async () => {
    const users = { phone: { in: allPhones } };
    await prisma.auditLog.deleteMany({ where: { actor: users } });
    await prisma.company.deleteMany({ where: { OR: [{ owner: users }, { taxNumber }] } });
    await prisma.refreshToken.deleteMany({ where: { user: users } });
    await prisma.user.deleteMany({ where: users });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await retryOnConflict(cleanup);
    const passwordHash = await bcrypt.hash(password, 4);
    await prisma.user.create({ data: { role: 'ADMIN', fullName: 'Görülme Yönetici', phone: phones.admin, passwordHash } });
    await prisma.user.create({ data: { role: 'CUSTOMER', fullName: 'Görülme Aktif', phone: phones.active, passwordHash } });
    const passive = await prisma.user.create({
      data: { role: 'COMPANY', fullName: 'Görülme Pasif', phone: phones.passive, passwordHash, lastSeenAt: new Date(Date.now() - 45 * DAY) },
    });
    await prisma.company.create({
      data: { ownerId: passive.id, legalName: 'Görülme Nakliyat Ltd.', displayName: 'Görülme Nakliyat', taxNumber, cityCode: '34' },
    });
    await prisma.user.create({ data: { role: 'CUSTOMER', fullName: 'Görülme Hiç', phone: phones.never, passwordHash } });
    const login = await http().post('/v1/auth/login').send({ phone: phones.admin, password }).expect(200);
    adminToken = login.body.accessToken;
  });

  afterAll(async () => {
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('giriş ve oturum yenileme son görülmeyi yazar', async () => {
    expect(await seenOf(phones.active)).toBeNull();
    const login = await http().post('/v1/auth/login').send({ phone: phones.active, password }).expect(200);
    const first = await seenOf(phones.active);
    expect(first).not.toBeNull();

    await prisma.user.update({ where: { phone: phones.active }, data: { lastSeenAt: new Date(Date.now() - 3 * DAY) } });
    await http().post('/v1/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(200);
    expect(Date.now() - (await seenOf(phones.active))!.getTime()).toBeLessThan(60_000);
  });

  it('oturumlu istek saatte en fazla bir kez yazar; yönetici görüntülemesi yazmaz', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: phones.active } });
    const token = await app.get(JwtService).signAsync({ sub: user.id, role: user.role });

    // Bir saatten yeni: dokunulmaz
    const recent = new Date(Date.now() - 30 * 60 * 1000);
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: recent } });
    await http().get('/v1/auth/me').set({ Authorization: `Bearer ${token}` }).expect(200);
    await new Promise((r) => setTimeout(r, 200));
    expect((await seenOf(phones.active))!.getTime()).toBe(recent.getTime());

    // Bir saatten eski: güncellenir
    const old = new Date(Date.now() - 2 * DAY);
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: old } });
    await http().get('/v1/auth/me').set({ Authorization: `Bearer ${token}` }).expect(200);
    await waitFor(async () => (await seenOf(phones.active))!.getTime() !== old.getTime());
    expect(Date.now() - (await seenOf(phones.active))!.getTime()).toBeLessThan(60_000);

    // Yönetici müşteri hesabını açar: son görülme değişmez
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: old } });
    const imp = await http().post(`/v1/admin/users/${user.id}/impersonate`).set(asAdmin()).expect(200);
    await http().get('/v1/auth/me').set({ Authorization: `Bearer ${imp.body.accessToken}` }).expect(200);
    await new Promise((r) => setTimeout(r, 200));
    expect((await seenOf(phones.active))!.getTime()).toBe(old.getTime());
    await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  });

  it('yönetim kullanıcı listesi son görülmeyi döner ve aktif/pasif süzer', async () => {
    const list = async (activity?: string) => {
      const res = await http()
        .get('/v1/admin/users')
        .query({ q: 'Görülme', limit: 50, ...(activity && { activity }) })
        .set(asAdmin())
        .expect(200);
      return res.body.items as { phone: string; lastSeenAt: string | null }[];
    };
    const phonesOf = (items: { phone: string }[]) => items.map((u) => u.phone);

    const all = await list();
    expect(all.find((u) => u.phone === phones.never)?.lastSeenAt).toBeNull();
    expect(phonesOf(await list('active7'))).toEqual(expect.arrayContaining([phones.active, phones.admin]));
    expect(phonesOf(await list('active7'))).not.toContain(phones.passive);
    expect(phonesOf(await list('active30'))).not.toContain(phones.passive);
    const passive = phonesOf(await list('passive'));
    expect(passive).toEqual(expect.arrayContaining([phones.passive, phones.never]));
    expect(passive).not.toContain(phones.active);
    // Süzgeçte en son görülen önce, hiç görülmeyen en sonda
    expect(passive.indexOf(phones.passive)).toBeLessThan(passive.indexOf(phones.never));

    await http().get('/v1/admin/users').query({ activity: 'yanlis' }).set(asAdmin()).expect(400);
  });

  it('yönetim firma listesi yetkilinin son görülmesiyle süzer', async () => {
    const list = async (activity: string) => {
      const res = await http().get('/v1/admin/companies').query({ q: 'Görülme', activity }).set(asAdmin()).expect(200);
      return res.body.items as { displayName: string; owner: { lastSeenAt: string | null } }[];
    };
    const passive = await list('passive');
    expect(passive.map((c) => c.displayName)).toContain('Görülme Nakliyat');
    expect(passive[0].owner.lastSeenAt).not.toBeNull();
    expect(await list('active7')).toHaveLength(0);
  });
});
