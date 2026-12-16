import { checkUpdate, compareVersions, normalizeAppVersionSettings } from './app-versions.js';

describe('compareVersions', () => {
  it('parça parça sayı olarak karşılaştırır', () => {
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.1.9', '1.2')).toBe(-1);
  });
});

describe('normalizeAppVersionSettings', () => {
  it('kayıt yoksa ya da bozuksa uyarı yok', () => {
    for (const raw of [null, undefined, 'x', {}, { firma: { ios: { enabled: true } } }]) {
      const s = normalizeAppVersionSettings(raw);
      expect(s.firma.ios).toEqual({ enabled: false, latestVersion: null, minVersion: null });
      expect(s.musteri.android.enabled).toBe(false);
    }
  });

  it('mağazadakinden yüksek zorunlu sürüm ve bozuk sürüm atılır', () => {
    const s = normalizeAppVersionSettings({
      musteri: { notes: '  Yeni  ', android: { enabled: true, latestVersion: '1.2.0', minVersion: '1.3.0' }, ios: { latestVersion: '1.x' } },
    });
    expect(s.musteri.notes).toBe('Yeni');
    expect(s.musteri.android).toEqual({ enabled: true, latestVersion: '1.2.0', minVersion: null });
    expect(s.musteri.ios.latestVersion).toBeNull();
  });
});

describe('checkUpdate', () => {
  const settings = normalizeAppVersionSettings({
    firma: {
      notes: 'Tek ekranda teklif',
      android: { enabled: true, latestVersion: '1.2.0', minVersion: '1.1.0' },
      ios: { enabled: false, latestVersion: '1.2.0', minVersion: '1.2.0' },
    },
  });

  it('güncel sürüme uyarı yok', () => {
    expect(checkUpdate(settings, 'firma', 'android', '1.2.0').status).toBe('current');
    expect(checkUpdate(settings, 'firma', 'android', '1.3.0').status).toBe('current');
  });

  it('eski sürüme kapatılabilir uyarı, en düşüğün altına zorunlu', () => {
    expect(checkUpdate(settings, 'firma', 'android', '1.1.0')).toEqual({ status: 'optional', latestVersion: '1.2.0', notes: 'Tek ekranda teklif' });
    expect(checkUpdate(settings, 'firma', 'android', '1.0.0').status).toBe('required');
  });

  it('anahtar kapalıyken (mağaza incelemesi sürerken) hiç uyarı yok', () => {
    expect(checkUpdate(settings, 'firma', 'ios', '1.0.0').status).toBe('current');
    expect(checkUpdate(settings, 'musteri', 'android', '0.1.0').status).toBe('current');
  });
});
