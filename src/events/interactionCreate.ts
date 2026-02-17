import {
  ButtonInteraction,
  Interaction,
  ModalSubmitInteraction,
  StringSelectMenuInteraction,
  type GuildMember,
  MessageFlags,
} from 'discord.js';
import { UI_CONFIG } from '../config/ui';
import { getServerConfig } from '../config/serverConfigService';
import type { CommandName } from '../commands/definitions';

// Commands
import { handleHelp } from '../commands/help';
import { handleBalance } from '../commands/balance';
import { handleDaily } from '../commands/daily';
import { handleProfile } from '../commands/profile';
import { handleTop, handleRating } from '../commands/top';
import { handleSettingsRoot, handleSettingsButton, handleSettingsChannelsModal, handleSettingsEconomyModal, handleSettingsRolesModal, handleSettingsLimitsModal, handleSettingsSelect } from '../commands/settings';
import { handleTableRoot, handleTableCreateModal } from '../commands/table';
import { handleDiceRoot, handleBlindRoot, handleDuelRoot, handleTugRoot, handleInterventionRoot } from '../commands/games';

// Game button/modal handlers
import { showDiceBetModal, handleDiceBetModal, handleDiceReroll } from '../games/dice';
import { handleInterventionBetModal, handleInterventionButton } from '../games/intervention';
import { handleBlindButton, handleBlindRaiseSubmit } from '../games/blind';
import { handleDuelButton, handleDuelBetModal } from '../games/duel';
import { handleTugButton, handleTugBetModal } from '../games/tug';
import { handleShop, handleShopButton } from '../services/shop';
import { handleEventRoot, handleEventCreateModal, handleEventButton, handleBroadcastSelectMenu } from '../commands/event';
import { handleStats, handleStatsSelect } from '../commands/stats';

export async function onInteractionCreate(interaction: Interaction) {
  try {
    if (interaction.isChatInputCommand()) {
      await handleSlashCommand(interaction);
    } else if (interaction.isButton()) {
      await handleButton(interaction);
    } else if (interaction.isModalSubmit()) {
      await handleModal(interaction);
    } else if (interaction.isAnySelectMenu()) {
      await handleSelect(interaction as StringSelectMenuInteraction);
    }
  } catch (err) {
    console.error('Interaction error', err);
    if (interaction.isRepliable()) {
      const payload: { content: string; flags: typeof MessageFlags.Ephemeral } = {
        content: 'Произошла ошибка при обработке команды.',
        flags: MessageFlags.Ephemeral,
      };
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(payload);
      } else {
        await interaction.reply(payload);
      }
    }
  }
}

// ─── Slash command router ───

async function handleSlashCommand(interaction: any) {
  const { commandName, guild } = interaction;

  if (!guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Бот работает только на серверах.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const isSettings = commandName === 'settings';

  const config = await getServerConfig(guild.id);
  if (!isSettings && !config) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Бот не настроен. Используйте \`/settings\`, чтобы включить игры на этом сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const gameCommands: CommandName[] = [
    'dice', 'blind', 'duel', 'tug', 'intervention', 'table',
  ];
  const isGameCommand = gameCommands.includes(commandName as CommandName);

  if (isGameCommand && config) {
    if (config.gamesChannelId && interaction.channelId !== config.gamesChannelId) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Игровые команды доступны только в <#${config.gamesChannelId}>.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const member = interaction.member as GuildMember;
    const playerRole = config.roles.find((r: any) => r.type === 'PLAYER');
    if (playerRole && !member.roles.cache.has(playerRole.roleId)) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Для игры требуется роль <@&${playerRole.roleId}>.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const gameKey = commandName === 'table' ? 'table' : (commandName as CommandName);
    const enabled = config.enabledGames.find(
      (g: any) => g.gameKey === gameKey && g.enabled,
    );
    if (!enabled) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.INFO} Эта игра сейчас отключена в настройках.`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  switch (commandName as CommandName) {
    case 'settings':
      return handleSettingsRoot(interaction);
    case 'help':
      return handleHelp(interaction);
    case 'dice':
      return handleDiceRoot(interaction);
    case 'balance':
      return handleBalance(interaction);
    case 'daily':
      return handleDaily(interaction);
    case 'top':
      return handleTop(interaction);
    case 'profile':
      return handleProfile(interaction);
    case 'rating':
      return handleRating(interaction);
    case 'blind':
      return handleBlindRoot(interaction);
    case 'duel':
      return handleDuelRoot(interaction);
    case 'tug':
      return handleTugRoot(interaction);
    case 'intervention':
      return handleInterventionRoot(interaction);
    case 'shop':
      return handleShop(interaction);
    case 'table':
      return handleTableRoot(interaction);
    case 'event':
      return handleEventRoot(interaction);
    case 'stats':
      return handleStats(interaction);
    default:
      return interaction.reply({
        content: 'Эта команда ещё не реализована.',
        flags: MessageFlags.Ephemeral,
      });
  }
}

// ─── Button router ───

async function handleButton(interaction: ButtonInteraction) {
  const { customId } = interaction;

  if (customId.startsWith('settings:')) {
    return handleSettingsButton(interaction);
  }

  if (customId === 'dice:bet') {
    return showDiceBetModal(interaction);
  }
  if (customId === 'dice:reroll') {
    return handleDiceReroll(interaction);
  }

  if (customId.startsWith('blind:')) {
    return handleBlindButton(interaction);
  }

  if (customId.startsWith('duel:')) {
    return handleDuelButton(interaction);
  }

  if (customId.startsWith('tug:')) {
    return handleTugButton(interaction);
  }

  if (customId.startsWith('intervention:')) {
    return handleInterventionButton(interaction);
  }

  if (customId.startsWith('shop:')) {
    return handleShopButton(interaction);
  }

  if (customId.startsWith('event:')) {
    return handleEventButton(interaction);
  }
}

// ─── Modal router ───

async function handleModal(interaction: ModalSubmitInteraction) {
  const { customId } = interaction;

  if (customId === 'settings:channelsModal') {
    return handleSettingsChannelsModal(interaction);
  }
  if (customId === 'settings:economyModal') {
    return handleSettingsEconomyModal(interaction);
  }
  if (customId === 'settings:rolesModal') {
    return handleSettingsRolesModal(interaction);
  }
  if (customId === 'settings:limitsModal') {
    return handleSettingsLimitsModal(interaction);
  }

  if (customId === 'dice:betModal') {
    return handleDiceBetModal(interaction);
  }
  if (customId === 'intervention:betModal') {
    return handleInterventionBetModal(interaction);
  }
  if (customId === 'blind:raiseModal') {
    return handleBlindRaiseSubmit(interaction);
  }
  if (customId.startsWith('duel:betModal')) {
    return handleDuelBetModal(interaction);
  }
  if (customId === 'tug:betModal') {
    return handleTugBetModal(interaction);
  }
  if (customId === 'table:createModal') {
    return handleTableCreateModal(interaction);
  }
  if (customId === 'event:createModal') {
    return handleEventCreateModal(interaction);
  }
}

// ─── Select menu router ───

async function handleSelect(interaction: StringSelectMenuInteraction) {
  const { customId } = interaction;

  if (customId === 'settings:gamesSelect') {
    return handleSettingsSelect(interaction);
  }

  if (customId === 'event:broadcastSelect') {
    return handleBroadcastSelectMenu(interaction);
  }

  if (customId === 'stats:gameSelect') {
    return handleStatsSelect(interaction);
  }
}
