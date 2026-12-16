import type { Prisma } from '../generated/prisma/client.js';

/** Son görülme en fazla bu sıklıkla yazılır: her istekte veritabanına yazmamak için */
export const LAST_SEEN_WRITE_GAP_MS = 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Yönetim listelerindeki etkinlik süzgeci: son 7 / 30 günde görülen, 30 günden uzun süredir (ya da hiç) görülmeyen */
export const ACTIVITY_FILTERS = ['active7', 'active30', 'passive'] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

export function lastSeenWhere(activity: ActivityFilter, now = new Date()): Prisma.UserWhereInput {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  if (activity === 'active7') return { lastSeenAt: { gte: daysAgo(7) } };
  if (activity === 'active30') return { lastSeenAt: { gte: daysAgo(30) } };
  return { OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: daysAgo(30) } }] };
}

/** Yazma gerekiyor mu: hiç görülmemiş ya da son yazmanın üzerinden bir saat geçmiş */
export const shouldTouchLastSeen = (lastSeenAt: Date | null, now = Date.now()) =>
  !lastSeenAt || now - lastSeenAt.getTime() >= LAST_SEEN_WRITE_GAP_MS;
