-- Teklifle açılan telefonda "Ara" düğmesine basışlar (istatistik)

-- CreateTable
CREATE TABLE `QuoteCall` (
    `id` VARCHAR(191) NOT NULL,
    `quoteId` VARCHAR(191) NOT NULL,
    `callerId` VARCHAR(191) NOT NULL,
    `callerRole` ENUM('CUSTOMER', 'COMPANY', 'ADMIN') NOT NULL,
    `channel` VARCHAR(8) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `QuoteCall_createdAt_idx`(`createdAt`),
    INDEX `QuoteCall_quoteId_idx`(`quoteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `QuoteCall` ADD CONSTRAINT `QuoteCall_quoteId_fkey` FOREIGN KEY (`quoteId`) REFERENCES `Quote`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
