import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';
import { DomainEvents } from './../src/events/domain-events.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { addApprovedDocuments, retryOnConflict } from './helpers.js';

// Firma kayıt sihirbazı: adımlar ve "Onaya gönder". Çalışan bir MariaDB/MySQL gerektirir.
describe('Firma kayıt sihirbazı (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const phones = { company: '+905320009501', admin: '+905320009502', legacy: '+905320009503' };
  const tokens: Record<string, string> = {};
  let companyId = '';

  const http = () => request(app.getHttpServer());
  const auth = (who: keyof typeof phones) => ({ Authorization: `Bearer ${tokens[who]}` });
  const setup = (who: keyof typeof phones = 'company') =>
    http().get('/v1/company/setup').set(auth(who)).expect(200).then((r) => r.body);
  const doneKeys = (body: { steps: { key: string; done: boolean }[] }) => body.steps.filter((s) => s.done).map((s) => s.key);
  const taxNumber = () => `7${String(Date.now()).slice(-9)}`;

  const cleanup = async () => {
    const users = { phone: { in: Object.values(phones) } };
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
    for (const who of ['company', 'legacy'] as const) {
      const res = await http()
        .post('/v1/auth/register')
        .send({ role: 'COMPANY', fullName: `Sihirbaz ${who}`, phone: phones[who], password: 'GucluSifre123' })
        .expect(201);
      tokens[who] = res.body.accessToken;
    }
    await prisma.user.create({
      data: { role: 'ADMIN', fullName: 'Admin', phone: phones.admin, passwordHash: await bcrypt.hash('GucluSifre123', 4) },
    });
    tokens.admin = (await http().post('/v1/auth/login').send({ phone: phones.admin, password: 'GucluSifre123' }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    await app.get(DomainEvents).drain();
    await retryOnConflict(cleanup);
    await app.close();
  });

  it('firma bilgisi yokken sihirbaz ilk adımda başlar', async () => {
    const body = await setup();
    expect(body).toMatchObject({ status: 'NO_PROFILE', doneCount: 0, total: 6, current: 'firma', canSubmit: false });
    await http().post('/v1/company/setup/submit').set(auth('company')).expect(404);
  });

  it('1. adım yalnızca ad, unvan, vergi no ve merkez ille firmayı açar; bölge sonraki adım', async () => {
    const res = await http()
      .post('/v1/company/profile')
      .set(auth('company'))
      .send({ displayName: 'Sihirbaz Nakliyat', legalName: 'Sihirbaz Nakliyat Ltd. Şti.', taxNumber: taxNumber(), cityCode: '35' })
      .expect(201);
    companyId = res.body.id;
    expect(res.body.serviceCityCodes).toEqual(['35']);
    const body = await setup();
    expect(body.status).toBe('INCOMPLETE');
    expect(doneKeys(body)).toEqual(['firma']);
    expect(body.current).toBe('bolge');
    // Bölge seçilmeden onaya gönderilemez
    await http().post('/v1/company/setup/submit').set(auth('company')).expect(400);

    await http().patch('/v1/company/profile').set(auth('company')).send({ cityCode: '35', serviceCityCodes: ['35', '45'] }).expect(200);
    expect(doneKeys(await setup())).toEqual(['firma', 'bolge']);
  });

  it('belge ve araç eksikken onaya gönderilebilir gösterilir; eksikler listelenir; tanıtım yazısı isteğe bağlı', async () => {
    const incomplete = await setup();
    expect(incomplete).toMatchObject({ status: 'INCOMPLETE', current: 'belgeler', canSubmit: true });
    expect(incomplete.missingForApproval).toHaveLength(4);
    await addApprovedDocuments(prisma, [companyId]);
    const ready = await setup();
    expect(ready).toMatchObject({ status: 'READY', current: 'onay', canSubmit: true });
    expect(doneKeys(ready)).not.toContain('tanitim');
  });

  it('onaya gönderilince incelemede; yönetim reddederse gerekçeyle yeniden gönderilebilir', async () => {
    const sent = await http().post('/v1/company/setup/submit').set(auth('company')).expect(200);
    expect(sent.body).toMatchObject({ status: 'IN_REVIEW', canSubmit: false, doneCount: 5 });
    // İkinci gönderim hata vermez, durum aynı kalır
    await http().post('/v1/company/setup/submit').set(auth('company')).expect(200);

    await http()
      .post(`/v1/admin/companies/${companyId}/reject`)
      .set(auth('admin'))
      .send({ reason: 'Vergi levhası okunmuyor' })
      .expect(200);
    const rejected = await setup();
    expect(rejected).toMatchObject({ status: 'REJECTED', verificationNote: 'Vergi levhası okunmuyor', canSubmit: true });

    await http().post('/v1/company/setup/submit').set(auth('company')).expect(200);
    const company = await prisma.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(company.verificationStatus).toBe('PENDING');
    const log = await prisma.auditLog.count({ where: { action: 'company.review_requested', entityId: companyId } });
    expect(log).toBe(2);
  });

  it('hizmet illerini birlikte gönderen eski form/mobil uygulama bölge adımını tamamlar', async () => {
    await http()
      .post('/v1/company/profile')
      .set(auth('legacy'))
      .send({ displayName: 'Eski Form', legalName: 'Eski Form Ltd.', taxNumber: `8${String(Date.now()).slice(-9)}`, cityCode: '06', serviceCityCodes: ['06'] })
      .expect(201);
    expect(doneKeys(await setup('legacy'))).toEqual(['firma', 'bolge']);
  });

  it('belgesiz ve araçsız firma onaya gönderir; eksikler kayda yazılır, yönetim gerekçesiz onaylayamaz', async () => {
    const sent = await http().post('/v1/company/setup/submit').set(auth('legacy')).expect(200);
    expect(sent.body).toMatchObject({ status: 'IN_REVIEW', canSubmit: false });
    expect(sent.body.missingForApproval).toEqual(expect.arrayContaining(['K3 yetki belgesi', 'Araç (ruhsat ve plakalı fotoğraflar)']));

    const company = await prisma.company.findFirstOrThrow({ where: { owner: { phone: phones.legacy } } });
    expect(company.reviewRequestedAt).not.toBeNull();
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'company.review_requested', entityId: company.id } });
    expect((log.details as { missing: string[] }).missing).toHaveLength(4);

    // Mevcut onay kuralı değişmedi: eksik varken gerekçesiz onay 409
    await http().post(`/v1/admin/companies/${company.id}/verify`).set(auth('admin')).send({}).expect(409);
  });
});
