import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Çalışan bir MariaDB/MySQL gerektirir (DATABASE_URL).
describe('API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phone = '0532 000 00 01';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await prisma.refreshToken.deleteMany({ where: { user: { phone: '+905320000001' } } });
    await prisma.user.deleteMany({ where: { phone: '+905320000001' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /v1/health', () => {
    return request(app.getHttpServer())
      .get('/v1/health')
      .expect(200)
      .expect('X-Request-Id', /^[0-9a-f]{12}$/)
      .expect((res) => expect(res.body).toMatchObject({ status: 'ok', database: 'up' }));
  });

  it('hata yanıtları istek kimliğini taşır', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/olmayan-adres')
      .set('X-Request-Id', 'web-istek-123')
      .expect(404);
    expect(res.headers['x-request-id']).toBe('web-istek-123');
    expect(res.body).toMatchObject({ statusCode: 404, requestId: 'web-istek-123' });
  });

  it('bozuk JSON 400 döner', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bozuk')
      .expect(400);
    expect(res.body.requestId).toEqual(expect.any(String));
  });

  it('GET /docs-json OpenAPI şemasını döner', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(res.body.paths).toHaveProperty('/v1/auth/login');
  });

  describe('Kimlik doğrulama', () => {
    let refreshToken: string;

    it('kayıt olur ve token döner', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ role: 'CUSTOMER', fullName: 'Test Müşteri', phone, password: 'GucluSifre123' })
        .expect(201);
      expect(res.body.user).toMatchObject({ role: 'CUSTOMER', phone: '+905320000001', phoneVerified: false });
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.accessToken).toEqual(expect.any(String));
    });

    it('kayıtta kabul edilen koşul sürümü ve ileti izni saklanır', async () => {
      await prisma.user.deleteMany({ where: { phone: '+905320000009' } });
      await request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({
          role: 'CUSTOMER',
          fullName: 'Onaylı Müşteri',
          phone: '0532 000 00 09',
          password: 'GucluSifre123',
          termsVersion: '2026-10-02',
          marketingConsent: true,
        })
        .expect(201);
      const user = await prisma.user.findUniqueOrThrow({ where: { phone: '+905320000009' } });
      expect(user.termsVersion).toBe('2026-10-02');
      expect(user.termsAcceptedAt).toBeInstanceOf(Date);
      expect(user.marketingConsentAt).toBeInstanceOf(Date);
      await prisma.user.delete({ where: { id: user.id } });
    });

    it('aynı telefonla ikinci kayıt 409 döner', () => {
      return request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ role: 'CUSTOMER', fullName: 'Başka Biri', phone: '+905320000001', password: 'GucluSifre123' })
        .expect(409);
    });

    it('admin rolüyle kayıt kabul edilmez', () => {
      return request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ role: 'ADMIN', fullName: 'Sahte Admin', phone: '05320000002', password: 'GucluSifre123' })
        .expect(400);
    });

    it('geçersiz telefon 400 döner', () => {
      return request(app.getHttpServer())
        .post('/v1/auth/register')
        .send({ role: 'CUSTOMER', fullName: 'Test', phone: '0212 000 00 00', password: 'GucluSifre123' })
        .expect(400);
    });

    it('yanlış şifre 401 döner', () => {
      return request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ phone, password: 'YanlisSifre' })
        .expect(401);
    });

    it('e-posta adresiyle de giriş yapılır; büyük harf fark etmez', async () => {
      await prisma.user.update({ where: { phone: '+905320000001' }, data: { email: 'giris-eposta@test.local' } });
      const res = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ login: ' Giris-Eposta@Test.local ', password: 'GucluSifre123' })
        .expect(200);
      expect(res.body.user.phone).toBe('+905320000001');
      // Aynı alana telefon da yazılabilir
      await request(app.getHttpServer()).post('/v1/auth/login').send({ login: phone, password: 'GucluSifre123' }).expect(200);
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ login: 'giris-eposta@test.local', password: 'YanlisSifre' })
        .expect(401);
      await request(app.getHttpServer()).post('/v1/auth/login').send({ password: 'GucluSifre123' }).expect(401);
    });

    it('giriş yapar ve /me ile kullanıcıyı görür', async () => {
      const login = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ phone, password: 'GucluSifre123' })
        .expect(200);
      refreshToken = login.body.refreshToken;

      const me = await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);
      expect(me.body.fullName).toBe('Test Müşteri');
    });

    it('token olmadan /me 401 döner', () => {
      return request(app.getHttpServer()).get('/v1/auth/me').expect(401);
    });

    const refresh = (token: string) => request(app.getHttpServer()).post('/v1/auth/refresh').send({ refreshToken: token });
    const freshLogin = async () =>
      (await request(app.getHttpServer()).post('/v1/auth/login').send({ phone, password: 'GucluSifre123' }).expect(200)).body
        .refreshToken as string;

    it('yenileme anahtarı tek kullanımlıktır; yedeği kullanılmışken eski anahtar gelirse tüm oturumlar kapanır', async () => {
      const first = await refresh(refreshToken).expect(200);
      const second = await refresh(first.body.refreshToken).expect(200);

      // Eski anahtar, yerine verilen anahtar da kullanıldıktan sonra geldi: iki yerde, çalınmış olabilir
      await refresh(refreshToken).expect(401);
      await refresh(second.body.refreshToken).expect(401);
    });

    it('yanıtı kaybolan yenileme oturumu düşürmez (ağ koptu, uygulama kapandı)', async () => {
      const r0 = await freshLogin();
      const lost = await refresh(r0).expect(200);
      // Yanıt telefona ulaşmadı; bir dakikadan uzun süre sonra aynı anahtarla tekrar denenir
      await prisma.refreshToken.updateMany({
        where: { replacedById: null, revokedAt: null, replacedAt: null, user: { phone: '+905320000001' } },
        data: { createdAt: new Date(Date.now() - 5 * 60_000) },
      });
      const retried = await refresh(r0).expect(200);
      await refresh(retried.body.refreshToken).expect(200);
      // Hiçbir yere ulaşmamış eski yedek artık geçersiz
      await refresh(lost.body.refreshToken).expect(401);
    });

    it('aynı anahtarla aynı anda gelen iki yenileme ikisini de açık bırakır', async () => {
      const r0 = await freshLogin();
      const [a, b] = await Promise.all([refresh(r0), refresh(r0)]);
      expect([a.status, b.status]).toEqual([200, 200]);
      await refresh(a.body.refreshToken).expect(200);
      await refresh(b.body.refreshToken).expect(200);
    });

    it('çıkış yapılan anahtar bir daha kullanılamaz', async () => {
      const r0 = await freshLogin();
      await request(app.getHttpServer()).post('/v1/auth/logout').send({ refreshToken: r0 }).expect(204);
      await refresh(r0).expect(401);
    });

    it('yenilenen anahtar bir yıl geçerlidir (kaydırmalı)', async () => {
      const r0 = await freshLogin();
      await refresh(r0).expect(200);
      const latest = await prisma.refreshToken.findFirstOrThrow({
        where: { user: { phone: '+905320000001' } },
        orderBy: { createdAt: 'desc' },
      });
      expect(latest.expiresAt.getTime() - Date.now()).toBeGreaterThan(364 * 86_400_000);
    });
  });
});
