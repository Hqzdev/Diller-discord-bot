import { prisma } from '../db/client';
import { ensureServerConfig, getServerConfig } from '../config/serverConfigService';
import { ENV } from '../config/env';

function scheduleMultiAccountCheck(serverId: string, userId: string) {
  Promise.all([import('./antifraud'), import('./logs')]).then(([antifraud, logs]) => {
    const client = logs.getLogClient();
    if (client) {
      antifraud.checkMultiAccountActivity(client, serverId, userId).catch(() => {});
    }
  }).catch(() => {});
}

export async function getOrCreateProfile(serverId: string, userId: string) {
  const existing = await prisma.userProfile.findUnique({
    where: {
      userId_serverId: { userId, serverId },
    },
  });

  if (existing) return existing;

  const config = await ensureServerConfig(serverId);

  const profile = await prisma.userProfile.create({
    data: {
      userId,
      serverId,
      balance: config.startBalance,
    },
  });

  // Проверка мультиаккаунта при создании нового профиля
  scheduleMultiAccountCheck(serverId, userId);

  return profile;
}

export async function adjustBalance(options: {
  serverId: string;
  userId: string;
  delta: number;
  reason: string;
}) {
  const { serverId, userId, delta, reason } = options;

  const profile = await getOrCreateProfile(serverId, userId);

  const updateData: any = {
    balance: profile.balance + delta,
  };

  // Обновляем totalWon / totalLost
  if (delta > 0 && (reason.endsWith('_payout') || reason.endsWith('_win') || reason === 'blind_win' || reason === 'duel_win')) {
    updateData.totalWon = profile.totalWon + delta;
  } else if (delta < 0 && (reason.endsWith('_bet') || reason === 'blind_ante' || reason === 'blind_raise' || reason === 'duel_bet')) {
    updateData.totalLost = profile.totalLost + Math.abs(delta);
  }

  const updated = await prisma.userProfile.update({
    where: { userId_serverId: { userId, serverId } },
    data: updateData,
  });

  await prisma.balanceLog.create({
    data: {
      serverId,
      userId,
      change: delta,
      reason,
    },
  });

  // Лог изменения баланса в лог-канал (не блокируем)
  import('./logs').then(logs => {
    logs.logBalanceChange({ serverId, userId, delta, reason, newBalance: updated.balance }).catch(() => {});
  }).catch(() => {});

  return updated;
}

export async function getBalance(serverId: string, userId: string) {
  const profile = await getOrCreateProfile(serverId, userId);
  return profile.balance;
}

export async function claimDaily(serverId: string, userId: string) {
  const config = await ensureServerConfig(serverId);
  const profile = await getOrCreateProfile(serverId, userId);

  const now = new Date();
  const last = profile.lastDailyAt;

  if (last && now.getTime() - last.getTime() < 24 * 60 * 60 * 1000) {
    const nextAt = new Date(last.getTime() + 24 * 60 * 60 * 1000);
    return {
      ok: false as const,
      nextAt,
    };
  }

  const updated = await prisma.userProfile.update({
    where: { userId_serverId: { userId, serverId } },
    data: {
      balance: profile.balance + config.dailyBonus,
      lastDailyAt: now,
    },
  });

  await prisma.balanceLog.create({
    data: {
      serverId,
      userId,
      change: config.dailyBonus,
      reason: 'daily_bonus',
    },
  });

  return {
    ok: true as const,
    amount: config.dailyBonus,
    profile: updated,
  };
}

export async function getTopRich(serverId: string, limit = 10) {
  const users = await prisma.userProfile.findMany({
    where: { serverId },
    orderBy: { balance: 'desc' },
    take: limit,
  });
  return users;
}

/**
 * Проверяет, имеет ли пользователь VIP-роль на сервере.
 * memberRoleIds - массив ID ролей, которые есть у пользователя.
 */
export async function isVip(serverId: string, memberRoleIds: string[]): Promise<boolean> {
  const config = await getServerConfig(serverId);
  if (!config) return false;

  const vipRole = config.roles.find((r: any) => r.type === 'VIP');
  if (!vipRole) return false;

  return memberRoleIds.includes(vipRole.roleId);
}

/**
 * Возвращает множитель VIP-роли (1.0 если нет VIP, 1.25 если VIP).
 */
export async function getVipMultiplier(serverId: string, memberRoleIds: string[]): Promise<number> {
  const vip = await isVip(serverId, memberRoleIds);
  return vip ? 1.25 : 1.0;
}

/**
 * Рассчитывает итоговую выплату с учётом:
 *  - DEFAULT_RTP (базовый возврат, например 0.96)
 *  - GLOBAL_COMMISSION (комиссия казино, например 0.02)
 *  - VIP-множитель
 *
 * rawPayout - «сырая» выплата до коррекций (например betAmount * 2).
 */
export function calculatePayout(rawPayout: number, vipMultiplier: number): number {
  const afterRtp = rawPayout * ENV.DEFAULT_RTP;
  const afterCommission = afterRtp * (1 - ENV.GLOBAL_COMMISSION);
  const afterVip = afterCommission * vipMultiplier;
  return Math.floor(afterVip);
}


