import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { EMAIL_CODE_SENDER, PHONE_CODE_SENDER, type CodeSender } from './../src/verification/senders/code-sender.js';
import { markVerified, retryOnConflict } from './helpers.js';

// SMS sağlayıcısı yokken (bugünkü canlı durum) telefon değişikliği kapalıdır; e-posta değişikliği çalışır.
describe('İletişim bilgisi değişikliği, SMS sağlayıcısı yok (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  const phones = ['+905320000711'];
  const sent: { to: string; code: string }[] = [];
  const emailSender: CodeSender = { provider: 'brevo', send: async (to, code) => void sent.push({ to: to.address, code }) };

  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const cleanup = async () => {
    const users = { phone: { in: [...phones, '+905320000712'] } };
    await prisma.auditLog.deleteMany({ where: { actor: users } });
    await prisma.user.deleteMany({ where: users });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EMAIL_CODE_SENDER)
      .useValue(emailSender)
      .overrideProvider(PHONE_CODE_SENDER)
      .useValue(null)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await retryOnConflict(cleanup);
    const res = await http()
      .post('/v1/auth/register')
      .send({ role: 'COMPANY', fullName: 'İletişim Firma', phone: phones[0], email: 'iletisim-eski@test.local', password: 'GucluSifre123' })
      .expect(201);
    token = res.body.accessToken;
    await markVerified(prisma, phones);
  });

  afterAll(async () => {
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('telefon değişikliği SMS doğrulaması açılana kadar kapalı; numara değişmez', async () => {
    const status = await http().get('/v1/auth/verification').set(auth()).expect(200);
    expect(status.body).toMatchObject({ phoneRequired: false, phoneChangeAvailable: false, phoneChangeTo: null });
    const res = await http().post('/v1/auth/verification/phone/change/send').set(auth()).send({ phone: '0532 000 07 12' }).expect(503);
    expect(res.body.message).toMatch(/SMS doğrulaması açılınca/);
    await http().post('/v1/auth/verification/phone/change/confirm').set(auth()).send({ code: '123456' }).expect(400);
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: phones[0] } });
    expect(user.phone).toBe(phones[0]);
  });

  it('doğrulanmış e-posta değişirken eski adres yeni adres onaylanana kadar geçerli kalır; teklif yetkisi kesilmez', async () => {
    // Kayıtta giden kodun 60 saniyelik beklemesini geç
    await prisma.verificationCode.updateMany({ where: { user: { phone: phones[0] } }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });
    const res = await http().post('/v1/auth/verification/email/send').set(auth()).send({ email: 'iletisim-yeni@test.local' }).expect(200);
    expect(res.body).toMatchObject({ email: 'iletisim-eski@test.local', emailVerified: true, emailCodeSentTo: 'iletisim-yeni@test.local', complete: true });
    expect(sent.at(-1)?.to).toBe('iletisim-yeni@test.local');
    // Kod onaylanmadan giriş eski adresle sürer
    await http().post('/v1/auth/login').send({ login: 'iletisim-eski@test.local', password: 'GucluSifre123' }).expect(200);
    await http().post('/v1/auth/login').send({ login: 'iletisim-yeni@test.local', password: 'GucluSifre123' }).expect(401);

    const ok = await http().post('/v1/auth/verification/email/confirm').set(auth()).send({ code: sent.at(-1)!.code }).expect(200);
    expect(ok.body).toMatchObject({ email: 'iletisim-yeni@test.local', emailVerified: true, complete: true });
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: phones[0] } });
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'user.email_changed', entityId: user.id } });
    expect(log.details).toEqual({ from: 'iletisim-eski@test.local', to: 'iletisim-yeni@test.local' });
  });

  it('yönetici görünümünde e-posta ya da telefon değiştirilemez', async () => {
    const admin = await prisma.user.create({ data: { role: 'ADMIN', fullName: 'Görünüm Yönetici', phone: '+905320000712', passwordHash: 'x' } });
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: phones[0] } });
    const jwt = app.get(JwtService);
    const impersonated = await jwt.signAsync({ sub: user.id, role: user.role, imp: admin.id });
    const headers = { Authorization: `Bearer ${impersonated}` };
    await http().post('/v1/auth/verification/email/send').set(headers).send({ email: 'gorunum@test.local' }).expect(403);
    await http().post('/v1/auth/verification/phone/change/send').set(headers).send({ phone: '0532 000 07 13' }).expect(403);
  });
});
