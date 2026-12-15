-- AlterTable
ALTER TABLE `RefreshToken` ADD COLUMN `replacedAt` DATETIME(3) NULL,
    ADD COLUMN `replacedById` VARCHAR(191) NULL;
