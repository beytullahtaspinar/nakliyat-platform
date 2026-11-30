import { DEFAULT_QUOTE_SETTINGS, normalizeQuoteSettings } from './quote-settings.js';

describe('normalizeQuoteSettings', () => {
  it('kayıt yoksa ya da bozuksa varsayılan 10', () => {
    expect(DEFAULT_QUOTE_SETTINGS.maxQuotesPerRequest).toBe(10);
    for (const raw of [null, undefined, 'x', {}, { maxQuotesPerRequest: 0 }, { maxQuotesPerRequest: 51 }, { maxQuotesPerRequest: 2.5 }, { maxQuotesPerRequest: '5' }]) {
      expect(normalizeQuoteSettings(raw)).toEqual({ maxQuotesPerRequest: 10 });
    }
  });

  it('geçerli değeri korur', () => {
    expect(normalizeQuoteSettings({ maxQuotesPerRequest: 1 })).toEqual({ maxQuotesPerRequest: 1 });
    expect(normalizeQuoteSettings({ maxQuotesPerRequest: 50, fazla: true })).toEqual({ maxQuotesPerRequest: 50 });
  });
});
