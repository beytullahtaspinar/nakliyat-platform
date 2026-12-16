-- Tarihi geçen talepler "Süresi doldu" olur; müşteriye teklif hatırlatması ve "taşındın mı?" sorusu

-- AlterTable
ALTER TABLE `MovingRequest` ADD COLUMN `quoteReminderSentAt` DATETIME(3) NULL,
    ADD COLUMN `moveOutcomeAskedAt` DATETIME(3) NULL,
    ADD COLUMN `moveOutcome` ENUM('PLATFORM_COMPANY', 'OTHER_COMPANY', 'NOT_MOVED', 'GAVE_UP') NULL,
    ADD COLUMN `moveOutcomeCompanyId` VARCHAR(191) NULL,
    ADD COLUMN `moveOutcomeAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `MovingRequest_status_expiresAt_idx` ON `MovingRequest`(`status`, `expiresAt`);
CREATE INDEX `MovingRequest_moveOutcomeAt_idx` ON `MovingRequest`(`moveOutcomeAt`);

-- AddForeignKey
ALTER TABLE `MovingRequest` ADD CONSTRAINT `MovingRequest_moveOutcomeCompanyId_fkey` FOREIGN KEY (`moveOutcomeCompanyId`) REFERENCES `Company`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Hâlâ açık taleplerde teklif toplama artık taşınma gününün sonuna (TSİ 23:59:59.999 = 20:59:59.999 UTC), esnek tarihte
-- 3 gün sonrasına kadar sürer; en fazla açılıştan 30 gün (requests/request-rules.ts ile aynı kural).
-- Talebin süresini varsayılan alan bekleyen teklifler de aynı ana uzar. Süresi geçmiş talepler değişmez:
-- uygulama açılınca süre dolumu işi onları "Süresi doldu" yapar.
UPDATE `Quote` q
JOIN `MovingRequest` r ON r.`id` = q.`requestId`
SET q.`validUntil` = GREATEST(q.`validUntil`, LEAST(
    DATE_ADD(r.`moveDate`, INTERVAL ((IF(r.`isDateFlexible`, 3, 0) + 1) * 86400 - 3 * 3600) SECOND) - INTERVAL 1000 MICROSECOND,
    DATE_ADD(r.`createdAt`, INTERVAL 30 DAY)))
WHERE q.`status` = 'PENDING'
  AND q.`validUntil` = r.`expiresAt`
  AND r.`status` IN ('OPEN', 'DRAFT')
  AND r.`expiresAt` > NOW(3);

UPDATE `MovingRequest`
SET `expiresAt` = GREATEST(`expiresAt`, LEAST(
    DATE_ADD(`moveDate`, INTERVAL ((IF(`isDateFlexible`, 3, 0) + 1) * 86400 - 3 * 3600) SECOND) - INTERVAL 1000 MICROSECOND,
    DATE_ADD(`createdAt`, INTERVAL 30 DAY)))
WHERE `status` IN ('OPEN', 'DRAFT')
  AND `expiresAt` > NOW(3);
