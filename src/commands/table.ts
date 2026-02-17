import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ModalBuilder,
  ModalSubmitInteraction,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import crypto from 'node:crypto';
import { UI_CONFIG } from '../config/ui';

export async function handleTableRoot(interaction: ChatInputCommandInteraction) {
  const sub = interaction.options.getSubcommand();

  switch (sub) {
    case 'create':
      return showTableCreateModal(interaction);
    case 'list':
      return interaction.reply({
        content:
          `${UI_CONFIG.EMOJI.INFO} Список столов будет реализован позже, ` +
          'но UI для создания приватных столов уже готов.',
        flags: MessageFlags.Ephemeral,
      });
    case 'join':
    case 'leave':
      return interaction.reply({
        content:
          `${UI_CONFIG.EMOJI.INFO} Вход/выход из столов будет реализован после завершения игровой логики.`,
        flags: MessageFlags.Ephemeral,
      });
    default:
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Неизвестная подкоманда /table.`,
        flags: MessageFlags.Ephemeral,
      });
  }
}

async function showTableCreateModal(interaction: ChatInputCommandInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('table:createModal')
    .setTitle('Создание стола');

  const gameType = new TextInputBuilder()
    .setCustomId('gameType')
    .setLabel('Тип игры (dice/blind/duel/tug/intervention)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const minBet = new TextInputBuilder()
    .setCustomId('minBet')
    .setLabel('Мин. ставка')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const maxBet = new TextInputBuilder()
    .setCustomId('maxBet')
    .setLabel('Макс. ставка')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const privacy = new TextInputBuilder()
    .setCustomId('privacy')
    .setLabel('Приватность (public/private)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const password = new TextInputBuilder()
    .setCustomId('password')
    .setLabel('Пароль (опционально)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(gameType),
    new ActionRowBuilder<TextInputBuilder>().addComponents(minBet),
    new ActionRowBuilder<TextInputBuilder>().addComponents(maxBet),
    new ActionRowBuilder<TextInputBuilder>().addComponents(privacy),
    new ActionRowBuilder<TextInputBuilder>().addComponents(password),
  );

  return interaction.showModal(modal);
}

export async function handleTableCreateModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Столы доступны только на сервере.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const gameType = interaction.fields.getTextInputValue('gameType');
  const minBetRaw = interaction.fields.getTextInputValue('minBet');
  const maxBetRaw = interaction.fields.getTextInputValue('maxBet');
  const privacy = interaction.fields.getTextInputValue('privacy');
  const password = interaction.fields.getTextInputValue('password');

  const minBet = Number.parseInt(minBetRaw, 10);
  const maxBet = Number.parseInt(maxBetRaw, 10);

  if (Number.isNaN(minBet) || Number.isNaN(maxBet) || minBet <= 0 || maxBet < minBet) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Неверные значения мин/макс ставки.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const tableId = crypto.randomInt(100, 999).toString();

  const embed = new EmbedBuilder()
    .setTitle(`🪑 Стол #${tableId}`)
    .setDescription(
      `Игра: **${gameType}**\n` +
        `Ставка: **${minBet}–${maxBet}**\n` +
        `Приватность: **${privacy.toLowerCase()}**${password ? '\nПароль установлен.' : ''}`,
    )
    .setColor(UI_CONFIG.COLORS.PRIMARY);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`table:join:${tableId}`)
      .setLabel('Войти')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`table:leave:${tableId}`)
      .setLabel('Выйти')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`table:start:${tableId}`)
      .setLabel('Старт')
      .setStyle(ButtonStyle.Primary),
  );

  return interaction.reply({ embeds: [embed], components: [row], flags: MessageFlags.Ephemeral });
}
