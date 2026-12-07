-- Hizmet ili seçimi: yalnızca merkez ilde görünen firmalardan hizmet illerini seçmeleri istenir.
-- 20261201090000 tüm firmaları "bölge seçildi" saymıştı; oysa merkez il dışında il seçmeyen firma
-- yalnızca kendi ilinin taleplerini görüyor. Bu firmalarda bölge adımı yeniden açılır, panelde
-- "Hizmet verdiğin illeri seç" uyarısı çıkar. Firma yalnızca merkez ilini seçip kaydederse uyarı kalkar.
UPDATE `Company` c SET c.`serviceAreaSetAt` = NULL
WHERE NOT EXISTS (
  SELECT 1 FROM `CompanyServiceCity` s WHERE s.`companyId` = c.`id` AND s.`cityCode` <> c.`cityCode`
);
