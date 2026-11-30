import { describe, expect, it } from 'vitest';
import { servedRequestCity } from './quote-trust.js';

describe('servedRequestCity', () => {
  const request = { fromCityCode: '34', toCityCode: '06' };

  it('merkezi başka ildeki firmanın talebe hizmet verdiği ili döner', () => {
    expect(
      servedRequestCity(
        '64',
        [{ cityCode: '64' }, { cityCode: '34' }],
        request,
      ),
    ).toBe('İstanbul');
  });

  it('çıkış ili yoksa varış ilini döner', () => {
    expect(servedRequestCity('64', [{ cityCode: '06' }], request)).toBe(
      'Ankara',
    );
  });

  it('merkez talebin ilindeyse ya da eşleşme yoksa null', () => {
    expect(servedRequestCity('34', [{ cityCode: '34' }], request)).toBeNull();
    expect(servedRequestCity('64', [{ cityCode: '64' }], request)).toBeNull();
  });
});
