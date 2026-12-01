-- Firma kayıt sihirbazı: hizmet bölgesi adımı ve "Onaya gönder" adımı

-- AlterTable
ALTER TABLE `Company` ADD COLUMN `serviceAreaSetAt` DATETIME(3) NULL,
    ADD COLUMN `reviewRequestedAt` DATETIME(3) NULL;

-- Mevcut firmalar hizmet illerini eski formda zaten seçti
UPDATE `Company` SET `serviceAreaSetAt` = `createdAt`;

-- Zorunlu belgelerini ve aracını yüklemiş, onay bekleyen firmalar zaten incelemede sayılır
UPDATE `Company` c SET c.`reviewRequestedAt` = c.`updatedAt`
WHERE c.`verificationStatus` = 'PENDING'
  AND EXISTS (SELECT 1 FROM `CompanyDocument` d WHERE d.`companyId` = c.`id` AND d.`type` = 'K3_LICENSE' AND d.`status` <> 'REJECTED')
  AND EXISTS (SELECT 1 FROM `CompanyDocument` d WHERE d.`companyId` = c.`id` AND d.`type` = 'TAX_CERTIFICATE' AND d.`status` <> 'REJECTED')
  AND EXISTS (SELECT 1 FROM `CompanyDocument` d WHERE d.`companyId` = c.`id` AND d.`type` = 'TRADE_REGISTRY' AND d.`status` <> 'REJECTED')
  AND EXISTS (SELECT 1 FROM `Vehicle` v WHERE v.`companyId` = c.`id` AND v.`status` <> 'REJECTED');
