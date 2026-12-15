import {
  bonusCredits,
  bonusPercent,
  creditsForAmount,
  DEFAULT_CREDIT_SETTINGS,
  expiredRefund,
  formatIban,
  isValidTrIban,
  makeTransferCode,
  normalizeCreditSettings,
  normalizeBonusTiers,
  quoteCost,
} from './credit-rules.js';
import { transferBonus } from './bank-transfers.service.js';

describe('kredi kuralları', () => {
  it('kayıt yoksa ya da bozuksa varsayılanı verir', () => {
    expect(normalizeCreditSettings(null)).toEqual(DEFAULT_CREDIT_SETTINGS);
    expect(normalizeCreditSettings('x')).toEqual(DEFAULT_CREDIT_SETTINGS);
  });

  it('geçersiz alanı varsayılanla değiştirir, geçerlileri korur', () => {
    const s = normalizeCreditSettings({ enabled: true, quoteCostLocal: 30, quoteCostIntercity: 2.5, expiredRefundPercent: 150, creditValueTry: 1.5 });
    expect(s).toMatchObject({ enabled: true, quoteCostLocal: 30, creditValueTry: 1.5 });
    expect(s.quoteCostIntercity).toBe(DEFAULT_CREDIT_SETTINGS.quoteCostIntercity);
    expect(s.expiredRefundPercent).toBe(DEFAULT_CREDIT_SETTINGS.expiredRefundPercent);
  });

  it('teklif kredisi il içi ve iller arası ayrı, kapalıyken 0', () => {
    const on = { ...DEFAULT_CREDIT_SETTINGS, enabled: true, quoteCostLocal: 40, quoteCostIntercity: 90 };
    expect(quoteCost({ fromCityCode: '34', toCityCode: '34' }, on)).toBe(40);
    expect(quoteCost({ fromCityCode: '34', toCityCode: '06' }, on)).toBe(90);
    expect(quoteCost({ fromCityCode: '34', toCityCode: '06' }, DEFAULT_CREDIT_SETTINGS)).toBe(0);
  });

  it('süre dolumu iadesini aşağı yuvarlar', () => {
    expect(expiredRefund(75, 50)).toBe(37);
    expect(expiredRefund(100, 0)).toBe(0);
    expect(expiredRefund(100, 100)).toBe(100);
  });

  it('IBAN: TR + 24 rakam ve mod 97 denetimi', () => {
    expect(isValidTrIban('TR330006100519786457841326')).toBe(true);
    expect(isValidTrIban('TR340006100519786457841326')).toBe(false);
    expect(isValidTrIban('DE89370400440532013000')).toBe(false);
    expect(formatIban('TR330006100519786457841326')).toBe('TR33 0006 1005 1978 6457 8413 26');
  });

  it('banka hesaplarını temizler, geçersizleri atar, en fazla 3 tutar', () => {
    const iban = 'TR33 0006 1005 1978 6457 8413 26';
    const s = normalizeCreditSettings({
      bankAccounts: [
        { bank: ' Ziraat ', holder: 'Örnek A.Ş.', iban: iban.toLowerCase() },
        { bank: 'X', holder: 'Y', iban: 'TR340006100519786457841326' },
        'bozuk',
        ...Array.from({ length: 4 }, () => ({ bank: 'B', holder: 'H', iban })),
      ],
    });
    expect(s.bankAccounts).toHaveLength(3);
    expect(s.bankAccounts[0]).toEqual({ bank: 'Ziraat', holder: 'Örnek A.Ş.', iban: 'TR330006100519786457841326' });
    expect(normalizeCreditSettings({ bankAccounts: 'x' }).bankAccounts).toEqual([]);
  });

  it('tutarın kredi karşılığı kuruş hesabıyla, aşağı yuvarlanır', () => {
    expect(creditsForAmount(1500, 1)).toBe(1500);
    expect(creditsForAmount(1000, 0.1)).toBe(10000);
    expect(creditsForAmount(100, 3)).toBe(33);
    expect(creditsForAmount(0.3, 0.1)).toBe(3);
    expect(creditsForAmount(0.5, 1)).toBe(0);
  });

  it('havale kodu karışan harf içermez', () => {
    let i = 0;
    const code = makeTransferCode((n) => i++ % n);
    expect(code).toMatch(/^EN-[2-9A-HJKMNP-Z]{6}$/);
    expect(code).toBe('EN-234567');
  });
});

describe('teklif güncelleme ücreti', () => {
  it('varsayılanı kapalı: güncelleme ücretsiz', () => {
    expect(DEFAULT_CREDIT_SETTINGS.chargeQuoteUpdates).toBe(false);
    expect(normalizeCreditSettings({}).chargeQuoteUpdates).toBe(false);
  });

  it('açık ayar kaydedilir, bozuk değer varsayılana döner', () => {
    expect(normalizeCreditSettings({ chargeQuoteUpdates: true }).chargeQuoteUpdates).toBe(true);
    expect(normalizeCreditSettings({ chargeQuoteUpdates: 'evet' }).chargeQuoteUpdates).toBe(false);
  });

  describe('yükleme kampanyası', () => {
    const tiers = [
      { minTry: 2500, percent: 5 },
      { minTry: 5000, percent: 10 },
      { minTry: 10000, percent: 15 },
    ];

    it('tutara uyan en yüksek kademeyi seçer, kapalıyken 0', () => {
      const on = { bonusEnabled: true, bonusTiers: tiers };
      expect(bonusPercent(1000, on)).toBe(0);
      expect(bonusPercent(2500, on)).toBe(5);
      expect(bonusPercent(9999.99, on)).toBe(10);
      expect(bonusPercent(50000, on)).toBe(15);
      expect(bonusPercent(50000, { ...on, bonusEnabled: false })).toBe(0);
    });

    it('bonus krediyi aşağı yuvarlar', () => {
      expect(bonusCredits(7500, 10)).toBe(750);
      expect(bonusCredits(333, 5)).toBe(16);
    });

    it('kademeleri sıralar, geçersizi ve aynı tutarı atar', () => {
      expect(
        normalizeBonusTiers([{ minTry: 5000, percent: 10 }, { minTry: 2500, percent: 5 }, { minTry: 2500, percent: 7 }, { minTry: 0, percent: 5 }, { minTry: 100, percent: 150 }, 'x']),
      ).toEqual([
        { minTry: 2500, percent: 5 },
        { minTry: 5000, percent: 10 },
      ]);
      expect(normalizeCreditSettings({ bonusEnabled: true, bonusTiers: [] })).toMatchObject({ bonusEnabled: true, bonusTiers: [] });
      expect(DEFAULT_CREDIT_SETTINGS.bonusEnabled).toBe(false);
    });

    it('havalede bildirim ve onay anındaki kampanyadan firmanın lehine olanı alır', () => {
      const off = { bonusEnabled: false, bonusTiers: tiers };
      expect(transferBonus(6000, tiers, off)).toBe(10);
      expect(transferBonus(6000, null, { ...off, bonusEnabled: true })).toBe(10);
      expect(transferBonus(6000, [{ minTry: 1000, percent: 20 }], { ...off, bonusEnabled: true })).toBe(20);
      expect(transferBonus(6000, null, off)).toBe(0);
    });
  });
});
