-- Kullanıcının son görülme zamanı (yönetimde aktif/pasif ayrımı)

-- AlterTable
ALTER TABLE `User` ADD COLUMN `lastSeenAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `User_lastSeenAt_idx` ON `User`(`lastSeenAt`);

-- Eski kayıtlar: her giriş ve oturum yenilemesi yeni bir yenileme anahtarı açar; en sonuncusu yaklaşık son görülmedir
UPDATE `User` u
JOIN (SELECT `userId`, MAX(`createdAt`) AS `seen` FROM `RefreshToken` GROUP BY `userId`) r ON r.`userId` = u.`id`
SET u.`lastSeenAt` = r.`seen`;
