import { prisma } from '../db/client';

export async function getServerConfig(serverId: string) {
  return prisma.serverConfig.findUnique({
    where: { serverId },
    include: {
      roles: true,
      limits: true,
      enabledGames: true,
    },
  });
}

export async function ensureServerConfig(serverId: string) {
  const existing = await getServerConfig(serverId);
  if (existing) return existing;

  return prisma.serverConfig.create({
    data: {
      serverId,
    },
  });
}

export async function updateServerChannels(serverId: string, data: {
  gamesChannelId?: string | null;
  logChannelId?: string | null;
  ratingChannelId?: string | null;
  announceChannelId?: string | null;
}) {
  return prisma.serverConfig.update({
    where: { serverId },
    data,
  });
}

export async function updateServerEconomy(serverId: string, data: {
  startBalance?: number;
  dailyBonus?: number;
  casinoCommission?: number;
  minBet?: number;
  maxBet?: number;
  bigWinThreshold?: number;
}) {
  return prisma.serverConfig.update({
    where: { serverId },
    data,
  });
}

export async function updateServerRoles(serverId: string, roles: {
  playerRoleId?: string | null;
  moderatorRoleId?: string | null;
  vipRoleId?: string | null;
}) {
  const serverConfig = await ensureServerConfig(serverId);

  // Удаляем старые записи по типам, которые будем изменять
  const typesToTouch: string[] = [];
  if (roles.playerRoleId !== undefined) typesToTouch.push('PLAYER');
  if (roles.moderatorRoleId !== undefined) typesToTouch.push('MODERATOR');
  if (roles.vipRoleId !== undefined) typesToTouch.push('VIP');

  if (typesToTouch.length > 0) {
    await prisma.roleConfig.deleteMany({
      where: {
        serverConfigId: serverConfig.id,
        type: { in: typesToTouch as any },
      },
    });
  }

  const toCreate: { roleId: string; type: any }[] = [];
  if (roles.playerRoleId) {
    toCreate.push({ roleId: roles.playerRoleId, type: 'PLAYER' });
  }
  if (roles.moderatorRoleId) {
    toCreate.push({ roleId: roles.moderatorRoleId, type: 'MODERATOR' });
  }
  if (roles.vipRoleId) {
    toCreate.push({ roleId: roles.vipRoleId, type: 'VIP' });
  }

  if (toCreate.length > 0) {
    await prisma.roleConfig.createMany({
      data: toCreate.map((r) => ({
        serverConfigId: serverConfig.id,
        roleId: r.roleId,
        type: r.type,
      })),
    });
  }

  return getServerConfig(serverId);
}

export async function updateServerLimits(serverId: string, limits: {
  betPerMinute?: number | null;
  winPerHour?: number | null;
}) {
  const serverConfig = await ensureServerConfig(serverId);

  if (limits.betPerMinute !== undefined) {
    const existing = await prisma.limitConfig.findFirst({
      where: { serverConfigId: serverConfig.id, type: 'BET_PER_MINUTE' },
    });
    if (limits.betPerMinute === null || limits.betPerMinute <= 0) {
      if (existing) await prisma.limitConfig.delete({ where: { id: existing.id } });
    } else if (existing) {
      await prisma.limitConfig.update({ where: { id: existing.id }, data: { value: limits.betPerMinute } });
    } else {
      await prisma.limitConfig.create({
        data: { serverConfigId: serverConfig.id, type: 'BET_PER_MINUTE', value: limits.betPerMinute },
      });
    }
  }

  if (limits.winPerHour !== undefined) {
    const existing = await prisma.limitConfig.findFirst({
      where: { serverConfigId: serverConfig.id, type: 'WIN_PER_HOUR' },
    });
    if (limits.winPerHour === null || limits.winPerHour <= 0) {
      if (existing) await prisma.limitConfig.delete({ where: { id: existing.id } });
    } else if (existing) {
      await prisma.limitConfig.update({ where: { id: existing.id }, data: { value: limits.winPerHour } });
    } else {
      await prisma.limitConfig.create({
        data: { serverConfigId: serverConfig.id, type: 'WIN_PER_HOUR', value: limits.winPerHour },
      });
    }
  }

  return getServerConfig(serverId);
}

export async function updateEnabledGames(serverId: string, gameKeys: string[]) {
  const serverConfig = await ensureServerConfig(serverId);

  // Отключаем все игры, которые не в списке
  await prisma.enabledGame.updateMany({
    where: {
      serverConfigId: serverConfig.id,
      gameKey: { notIn: gameKeys },
    },
    data: { enabled: false },
  });

  // Включаем или создаём игры из списка
  for (const key of gameKeys) {
    const existing = await prisma.enabledGame.findFirst({
      where: {
        serverConfigId: serverConfig.id,
        gameKey: key,
      },
    });

    if (existing) {
      if (!existing.enabled) {
        await prisma.enabledGame.update({
          where: { id: existing.id },
          data: { enabled: true },
        });
      }
    } else {
      await prisma.enabledGame.create({
        data: {
          serverConfigId: serverConfig.id,
          gameKey: key,
          enabled: true,
        },
      });
    }
  }

  return getServerConfig(serverId);
}



