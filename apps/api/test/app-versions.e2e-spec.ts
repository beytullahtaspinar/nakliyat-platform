import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { retryOnConflict } from './helpers.js';

// Mobil sürüm uyarısı: uygulama herkese açık uca sorar, yalnızca yönetici ayarlar.
// Çalışan bir MariaDB/MySQL gerektirir.
describe('Mobil sürüm uyarısı (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phones = { customer: '+905320009601', admin: '+905320009602' };
  const tokens: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const auth = (who: keyof typeof phones) => ({ Authorization: `Bearer ${tokens[who]}` });
  const check = (app: string, platform: string, version: string) =>
    http().get('/v1/app-versions/check').query({ app, platform, version });
  const off = { enabled: false, latestVersion: null, minVersion: null };

  const cleanup = async () => {
    const users = { phone: { in: Object.values(phones) } };
    await prisma.appVersionSettings.deleteMany();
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
        .send({ role: 'CUSTOMER', fullName: 'Sürüm Müşteri', phone: phones.customer, password: 'GucluSifre123' })
        .expect(201)
    ).body.accessToken;
    await prisma.user.create({
      data: { role: 'ADMIN', fullName: 'Admin', phone: phones.admin, passwordHash: await bcrypt.hash('GucluSifre123', 4) },
    });
    tokens.admin = (await http().post('/v1/auth/login').send({ phone: phones.admin, password: 'GucluSifre123' }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('ayar yokken uyarı yok; hatalı sorgu 400', async () => {
    const res = await check('firma', 'android', '1.0.0').expect(200);
    expect(res.body).toEqual({ status: 'current', latestVersion: null, notes: '' });
    await check('baska', 'android', '1.0.0').expect(400);
    await check('firma', 'windows', '1.0.0').expect(400);
    await check('firma', 'ios', 'bir').expect(400);
  });

  it('yalnızca yönetici değiştirir', async () => {
    await http().get('/v1/admin/app-versions').expect(401);
    await http().patch('/v1/admin/app-versions/firma').set(auth('customer')).send({ ios: off, android: off }).expect(403);
  });

  it('tutarsız ayar reddedilir', async () => {
    const patch = (body: object) => http().patch('/v1/admin/app-versions/firma').set(auth('admin')).send(body);
    let res = await patch({ ios: off, android: { enabled: true, latestVersion: '', minVersion: '' } }).expect(400);
    expect(res.body.message).toContain('mağazadaki son sürümü');
    res = await patch({ ios: off, android: { enabled: true, latestVersion: '1.2.0', minVersion: '1.3.0' } }).expect(400);
    expect(res.body.message).toContain('büyük olamaz');
    await patch({ ios: off, android: { enabled: true, latestVersion: '1.2.x', minVersion: null } }).expect(400);
    await http().patch('/v1/admin/app-versions/yonetim').set(auth('admin')).send({ ios: off, android: off }).expect(400);
  });

  it('anahtar açıkken eski sürüme uyarı, en düşüğün altına zorunlu; platform ve uygulama ayrı', async () => {
    await http()
      .patch('/v1/admin/app-versions/firma')
      .set(auth('admin'))
      .send({
        notes: 'Tek ekranda teklif',
        android: { enabled: true, latestVersion: '1.2.0', minVersion: '1.1.0' },
        // iOS incelemesi sürüyor: sürüm yazılı ama anahtar kapalı
        ios: { enabled: false, latestVersion: '1.2.0', minVersion: '' },
      })
      .expect(200);

    expect((await check('firma', 'android', '1.2.0').expect(200)).body.status).toBe('current');
    expect((await check('firma', 'android', '1.1.0').expect(200)).body).toEqual({
      status: 'optional',
      latestVersion: '1.2.0',
      notes: 'Tek ekranda teklif',
    });
    expect((await check('firma', 'android', '1.0.0').expect(200)).body.status).toBe('required');
    expect((await check('firma', 'ios', '1.0.0').expect(200)).body.status).toBe('current');
    expect((await check('musteri', 'android', '1.0.0').expect(200)).body.status).toBe('current');

    const view = (await http().get('/v1/admin/app-versions').set(auth('admin')).expect(200)).body;
    expect(view.settings.firma.ios).toEqual({ enabled: false, latestVersion: '1.2.0', minVersion: null });
    expect(view.updatedAt).toBeTruthy();
    const log = await prisma.auditLog.findFirst({ where: { action: 'app-versions.update', entityId: 'firma' } });
    expect(log).not.toBeNull();
  });
});
