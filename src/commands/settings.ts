import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ModalBuilder,
  ModalSubmitInteraction,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import { UI_CONFIG } from '../config/ui';
import {
  ensureServerConfig,
  getServerConfig,
  updateEnabledGames,
  updateServerChannels,
  updateServerEconomy,
  updateServerRoles,
  updateServerLimits,
} from '../config/serverConfigService';

// ─── Slash command handler ───

export async function handleSettingsRoot(interaction: ChatInputCommandInteraction) {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  const isAdmin =
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    interaction.guild!.ownerId === interaction.user.id;

  if (!isAdmin) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Доступ к \`/settings\` есть только у админов и владельца сервера.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  await ensureServerConfig(interaction.guild!.id);
  const config = await getServerConfig(interaction.guild!.id);

  // Подсказки о ненастроенных каналах
  const missingChannels: string[] = [];
  if (!config?.logChannelId) missingChannels.push('Канал логов');
  if (!config?.announceChannelId) missingChannels.push('Канал объявлений');
  if (!config?.ratingChannelId) missingChannels.push('Канал рейтинга');
  if (!config?.gamesChannelId) missingChannels.push('Канал игр');

  let description = 'Используйте кнопки ниже, чтобы настроить каналы, роли, экономику и игры.';

  if (missingChannels.length > 0) {
    description += `\n\n${UI_CONFIG.EMOJI.WARNING} **Не настроены:** ${missingChannels.join(', ')}.\n` +
      `Нажмите **Каналы**, чтобы указать их. Без этих каналов некоторые функции (логи, объявления побед) не работают.`;
  }

  const embed = new EmbedBuilder()
    .setTitle('Настройки игрового бота')
    .setDescription(description)
    .setColor(missingChannels.length > 0 ? UI_CONFIG.COLORS.WARNING : UI_CONFIG.COLORS.PRIMARY);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('settings:channels')
      .setLabel('Каналы')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('settings:roles')
      .setLabel('Роли')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('settings:economy')
      .setLabel('Экономика')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('settings:games')
      .setLabel('Игры')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('settings:access')
      .setLabel('Доступ')
      .setStyle(ButtonStyle.Secondary),
  );

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('settings:limits')
      .setLabel('Лимиты')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('settings:save')
      .setLabel('Сохранить')
      .setStyle(ButtonStyle.Success),
  );

  return interaction.reply({
    embeds: [embed],
    components: [row, row2],
    flags: MessageFlags.Ephemeral,
  });
}

// ─── Button handler ───

export async function handleSettingsButton(interaction: ButtonInteraction) {
  const { customId } = interaction;

  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Настройки доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (customId === 'settings:channels') {
    const modal = new ModalBuilder()
      .setCustomId('settings:channelsModal')
      .setTitle('Настройки каналов');

    const gamesInput = new TextInputBuilder()
      .setCustomId('gamesChannelId')
      .setLabel('Канал игр (ID или #упоминание)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const logInput = new TextInputBuilder()
      .setCustomId('logChannelId')
      .setLabel('Канал логов (ID или #упоминание)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const ratingInput = new TextInputBuilder()
      .setCustomId('ratingChannelId')
      .setLabel('Канал рейтинга (ID или #упоминание)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const announceInput = new TextInputBuilder()
      .setCustomId('announceChannelId')
      .setLabel('Канал объявлений (ID или #упоминание)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(gamesInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(logInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(ratingInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(announceInput),
    );

    return interaction.showModal(modal);
  }

  if (customId === 'settings:economy') {
    const modal = new ModalBuilder()
      .setCustomId('settings:economyModal')
      .setTitle('Экономика');

    const startBalance = new TextInputBuilder()
      .setCustomId('startBalance')
      .setLabel('Стартовый баланс (число)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const dailyBonus = new TextInputBuilder()
      .setCustomId('dailyBonus')
      .setLabel('Ежедневный бонус (число)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const minBet = new TextInputBuilder()
      .setCustomId('minBet')
      .setLabel('Мин. ставка')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const maxBet = new TextInputBuilder()
      .setCustomId('maxBet')
      .setLabel('Макс. ставка')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const commission = new TextInputBuilder()
      .setCustomId('casinoCommission')
      .setLabel('Комиссия казино (0.02 = 2%)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(startBalance),
      new ActionRowBuilder<TextInputBuilder>().addComponents(dailyBonus),
      new ActionRowBuilder<TextInputBuilder>().addComponents(minBet),
      new ActionRowBuilder<TextInputBuilder>().addComponents(maxBet),
      new ActionRowBuilder<TextInputBuilder>().addComponents(commission),
    );

    return interaction.showModal(modal);
  }

  if (customId === 'settings:roles') {
    const modal = new ModalBuilder()
      .setCustomId('settings:rolesModal')
      .setTitle('Роли');

    const playerRole = new TextInputBuilder()
      .setCustomId('playerRoleId')
      .setLabel('Роль игрока (ID или @роль)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const modRole = new TextInputBuilder()
      .setCustomId('moderatorRoleId')
      .setLabel('Роль модератора (ID или @роль)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    const vipRole = new TextInputBuilder()
      .setCustomId('vipRoleId')
      .setLabel('VIP роль (ID или @роль)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(playerRole),
      new ActionRowBuilder<TextInputBuilder>().addComponents(modRole),
      new ActionRowBuilder<TextInputBuilder>().addComponents(vipRole),
    );

    return interaction.showModal(modal);
  }

  if (customId === 'settings:games') {
    const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('settings:gamesSelect')
        .setPlaceholder('Выберите доступные игры')
        .setMinValues(0)
        .setMaxValues(6)
        .addOptions(
          { label: 'Кости', value: 'dice' },
          { label: 'Слепая ставка', value: 'blind' },
          { label: 'Дуэль', value: 'duel' },
          { label: 'Перетягивание каната', value: 'tug' },
          { label: 'Интервенция 21.5', value: 'intervention' },
          { label: 'Столы', value: 'table' },
        ),
    );

    return interaction.reply({
      content: 'Выберите, какие игры будут доступны на сервере.',
      components: [row],
      flags: MessageFlags.Ephemeral,
    });
  }

  if (customId === 'settings:limits') {
    const modal = new ModalBuilder()
      .setCustomId('settings:limitsModal')
      .setTitle('Лимиты и пороги');

    const betPerMin = new TextInputBuilder()
      .setCustomId('betPerMinute')
      .setLabel('Макс. ставок в минуту (0 = без лимита)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder('Например: 5');

    const winPerHour = new TextInputBuilder()
      .setCustomId('winPerHour')
      .setLabel('Макс. выигрыш в час (0 = без лимита)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder('Например: 10000');

    const bigWin = new TextInputBuilder()
      .setCustomId('bigWinThreshold')
      .setLabel('Порог крупной победы (для объявлений)')
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setPlaceholder('Например: 500');

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(betPerMin),
      new ActionRowBuilder<TextInputBuilder>().addComponents(winPerHour),
      new ActionRowBuilder<TextInputBuilder>().addComponents(bigWin),
    );

    return interaction.showModal(modal);
  }

  if (customId === 'settings:save') {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.SUCCESS} Настройки сохранены.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

// ─── Select menu handler ───

export async function handleSettingsSelect(interaction: StringSelectMenuInteraction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Настройки доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const selected = interaction.values;
  await updateEnabledGames(interaction.guild.id, selected);

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Список доступных игр обновлён.`,
    flags: MessageFlags.Ephemeral,
  });
}

// ─── Modal handlers ───

function extractId(input: string | undefined | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\d{5,}/);
  return match ? match[0] : null;
}

export async function handleSettingsChannelsModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Настройки доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const gamesChannelRaw = interaction.fields.getTextInputValue('gamesChannelId');
  const logChannelRaw = interaction.fields.getTextInputValue('logChannelId');
  const ratingChannelRaw = interaction.fields.getTextInputValue('ratingChannelId');
  const announceChannelRaw = interaction.fields.getTextInputValue('announceChannelId');

  const data: any = {};
  const gamesId = extractId(gamesChannelRaw);
  const logId = extractId(logChannelRaw);
  const ratingId = extractId(ratingChannelRaw);
  const announceId = extractId(announceChannelRaw);

  if (gamesChannelRaw.trim().length > 0) data.gamesChannelId = gamesId;
  if (logChannelRaw.trim().length > 0) data.logChannelId = logId;
  if (ratingChannelRaw.trim().length > 0) data.ratingChannelId = ratingId;
  if (announceChannelRaw.trim().length > 0) data.announceChannelId = announceId;

  if (Object.keys(data).length === 0) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.INFO} Каналы не изменены (все поля пустые).`,
      flags: MessageFlags.Ephemeral,
    });
  }

  await updateServerChannels(interaction.guild.id, data);

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Каналы обновлены.`,
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleSettingsEconomyModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Настройки доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const startBalanceRaw = interaction.fields.getTextInputValue('startBalance');
  const dailyBonusRaw = interaction.fields.getTextInputValue('dailyBonus');
  const minBetRaw = interaction.fields.getTextInputValue('minBet');
  const maxBetRaw = interaction.fields.getTextInputValue('maxBet');
  const commissionRaw = interaction.fields.getTextInputValue('casinoCommission');

  const data: any = {};

  function parseIntField(raw: string, field: string) {
    if (!raw.trim()) return;
    const num = Number.parseInt(raw, 10);
    if (Number.isNaN(num) || num < 0) {
      throw new Error(`Поле "${field}" должно быть неотрицательным числом.`);
    }
    (data as any)[field] = num;
  }

  function parseFloatField(raw: string, field: string) {
    if (!raw.trim()) return;
    const num = Number.parseFloat(raw);
    if (Number.isNaN(num) || num < 0) {
      throw new Error(`Поле "${field}" должно быть неотрицательным числом.`);
    }
    (data as any)[field] = num;
  }

  try {
    parseIntField(startBalanceRaw, 'startBalance');
    parseIntField(dailyBonusRaw, 'dailyBonus');
    parseIntField(minBetRaw, 'minBet');
    parseIntField(maxBetRaw, 'maxBet');
    parseFloatField(commissionRaw, 'casinoCommission');
  } catch (e: any) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} ${e.message}`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (Object.keys(data).length === 0) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.INFO} Экономика не изменена (все поля пустые).`,
      flags: MessageFlags.Ephemeral,
    });
  }

  await updateServerEconomy(interaction.guild.id, data);

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Параметры экономики обновлены.`,
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleSettingsLimitsModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Настройки доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const betPerMinRaw = interaction.fields.getTextInputValue('betPerMinute');
  const winPerHourRaw = interaction.fields.getTextInputValue('winPerHour');
  const bigWinRaw = interaction.fields.getTextInputValue('bigWinThreshold');

  const limits: { betPerMinute?: number | null; winPerHour?: number | null } = {};
  let bigWinThreshold: number | undefined;

  if (betPerMinRaw.trim()) {
    const num = Number.parseInt(betPerMinRaw, 10);
    if (Number.isNaN(num) || num < 0) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Ставок в минуту должно быть неотрицательным числом.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    limits.betPerMinute = num === 0 ? null : num;
  }

  if (winPerHourRaw.trim()) {
    const num = Number.parseInt(winPerHourRaw, 10);
    if (Number.isNaN(num) || num < 0) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Выигрыш в час должен быть неотрицательным числом.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    limits.winPerHour = num === 0 ? null : num;
  }

  if (bigWinRaw.trim()) {
    const num = Number.parseInt(bigWinRaw, 10);
    if (Number.isNaN(num) || num < 0) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Порог крупной победы должен быть неотрицательным числом.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    bigWinThreshold = num;
  }

  const hasLimits = Object.keys(limits).length > 0;
  const hasBigWin = bigWinThreshold !== undefined;

  if (!hasLimits && !hasBigWin) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.INFO} Настройки не изменены (все поля пустые).`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (hasLimits) {
    await updateServerLimits(interaction.guild.id, limits);
  }
  if (hasBigWin) {
    await updateServerEconomy(interaction.guild.id, { bigWinThreshold });
  }

  const parts: string[] = [];
  if (limits.betPerMinute !== undefined) {
    parts.push(`Ставок/мин: **${limits.betPerMinute ?? 'без лимита'}**`);
  }
  if (limits.winPerHour !== undefined) {
    parts.push(`Выигрыш/час: **${limits.winPerHour ?? 'без лимита'}**`);
  }
  if (hasBigWin) {
    parts.push(`Порог крупной победы: **${bigWinThreshold}**`);
  }

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Настройки обновлены.\n${parts.join('\n')}`,
    flags: MessageFlags.Ephemeral,
  });
}

export async function handleSettingsRolesModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Настройки доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const playerRaw = interaction.fields.getTextInputValue('playerRoleId');
  const modRaw = interaction.fields.getTextInputValue('moderatorRoleId');
  const vipRaw = interaction.fields.getTextInputValue('vipRoleId');

  const playerId = extractId(playerRaw);
  const modId = extractId(modRaw);
  const vipId = extractId(vipRaw);

  await updateServerRoles(interaction.guild.id, {
    playerRoleId: playerRaw.trim().length > 0 ? playerId : undefined,
    moderatorRoleId: modRaw.trim().length > 0 ? modId : undefined,
    vipRoleId: vipRaw.trim().length > 0 ? vipId : undefined,
  });

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Роли обновлены.`,
    flags: MessageFlags.Ephemeral,
  });
}
