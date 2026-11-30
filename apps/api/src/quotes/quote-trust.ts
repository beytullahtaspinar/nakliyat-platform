import { getCityByCode } from '@nakliyat/locations';

/**
 * Firmanın merkezi talebin il(ler)inden biri değilse, hizmet illeri arasından talebe uyan il:
 * "Uşak merkezli · İstanbul'a hizmet veriyor". Merkez talebin ilindeyse ya da eşleşme yoksa null.
 */
export function servedRequestCity(
  companyCityCode: string,
  serviceCities: { cityCode: string }[],
  request: { fromCityCode: string; toCityCode: string },
): string | null {
  const requestCities = [request.fromCityCode, request.toCityCode];
  if (requestCities.includes(companyCityCode)) return null;
  const served = requestCities.find((code) =>
    serviceCities.some((s) => s.cityCode === code),
  );
  return served ? (getCityByCode(served)?.name ?? null) : null;
}
