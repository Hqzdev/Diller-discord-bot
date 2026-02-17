import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ModalBuilder,
  ModalSubmitInteraction,
  StringSelectMenuBuilder,
  StringSelectMenuInteraction,
  TextInputBuilder,
  TextInputStyle,
  type GuildMember,
  MessageFlags,
} from 'discord.js';
import { UI_CONFIG } from '../config/ui';
import { getServerConfig } from '../config/serverConfigService';
import {
  EVENT_TYPES,
  BROADCAST_TEMPLATES,
  createEvent,
  getUpcomingEvents,
  getEventById,
  cancelEvent,
  completeEvent,
  forceAnnounceEvent,
  broadcastTemplate,
  buildEventAnnouncementEmbed,
  buildEventListEmbed,
} from '../services/events';
import { getLogClient } from '../services/logs';

// ─── /event (корневая команда) ───

export async function handleEventRoot(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только на сервере.`, flags: MessageFlags.Ephemeral });
  }

  const sub = interaction.options.getSubcommand();

  switch (sub) {
    case 'create':
      return showEventCreateModal(interaction);
    case 'list':
      return handleEventList(interaction);
    case 'cancel':
      return handleEventCancel(interaction);
    case 'announce':
      return handleEventAnnounce(interaction);
    case 'broadcast':
      return handleBroadcastSelect(interaction);
    default:
      return interaction.reply({ content: 'Неизвестная подкоманда.', flags: MessageFlags.Ephemeral });
  }
}

// ─── /event create - показать модалку ───

async function showEventCreateModal(interaction: ChatInputCommandInteraction) {
  if (!isModeratorOrAdmin(interaction)) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только модераторы/админы.`, flags: MessageFlags.Ephemeral });
  }

  const modal = new ModalBuilder()
    .setCustomId('event:createModal')
    .setTitle('Создать мероприятие');

  const titleInput = new TextInputBuilder()
    .setCustomId('event_title')
    .setLabel('Название')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('Ночь костей, Турнир дуэлей...')
    .setMaxLength(100)
    .setRequired(true);

  const descInput = new TextInputBuilder()
    .setCustomId('event_description')
    .setLabel('Описание')
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder('Подробности мероприятия...')
    .setMaxLength(1000)
    .setRequired(true);

  const dateInput = new TextInputBuilder()
    .setCustomId('event_date')
    .setLabel('Дата и время (ДД.ММ.ГГГГ ЧЧ:ММ, МСК)')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('25.02.2026 20:00')
    .setRequired(true);

  const prizeInput = new TextInputBuilder()
    .setCustomId('event_prize')
    .setLabel('Приз (необязательно)')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('1000 монет, VIP-роль...')
    .setRequired(false);

  const typeInput = new TextInputBuilder()
    .setCustomId('event_type')
    .setLabel('Тип события')
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('dice_night / blind_tourney / duel_tourney / fight / custom')
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(descInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(dateInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(prizeInput),
    new ActionRowBuilder<TextInputBuilder>().addComponents(typeInput),
  );

  return interaction.showModal(modal);
}

// ─── Обработка модалки создания ───

export async function handleEventCreateModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) return;

  const serverId = interaction.guild.id;
  const userId = interaction.user.id;

  const title = interaction.fields.getTextInputValue('event_title');
  const description = interaction.fields.getTextInputValue('event_description');
  const dateRaw = interaction.fields.getTextInputValue('event_date');
  const prize = interaction.fields.getTextInputValue('event_prize') || undefined;
  const eventType = interaction.fields.getTextInputValue('event_type') || 'custom';

  // Парсинг даты (формат: ДД.ММ.ГГГГ ЧЧ:ММ)
  const scheduledAt = parseDateMSK(dateRaw);
  if (!scheduledAt) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Неверный формат даты. Используйте: \`ДД.ММ.ГГГГ ЧЧ:ММ\` (например, \`25.02.2026 20:00\`)`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (scheduledAt.getTime() <= Date.now()) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Дата должна быть в будущем.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const config = await getServerConfig(serverId);
  const channelId = config?.announceChannelId ?? undefined;

  const event = await createEvent({
    serverId,
    createdBy: userId,
    title,
    description,
    eventType,
    scheduledAt,
    channelId,
    prize,
  });

  const embed = buildEventAnnouncementEmbed(event);

  const previewEmbed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.SUCCESS} Мероприятие создано!`)
    .setDescription(
      `**#${event.id}** - ${title}\n\n` +
        `Анонс будет автоматически отправлен в канал объявлений.\n` +
        `Напоминания: за 1 час и за 15 минут до начала.\n\n` +
        `Используйте \`/event announce ${event.id}\` для ручного анонса.`,
    )
    .setColor(UI_CONFIG.COLORS.SUCCESS);

  return interaction.reply({ embeds: [previewEmbed, embed], flags: MessageFlags.Ephemeral });
}

// ─── /event list ───

async function handleEventList(interaction: ChatInputCommandInteraction) {
  const serverId = interaction.guild!.id;
  const events = await getUpcomingEvents(serverId);
  const embed = buildEventListEmbed(events);
  return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

// ─── /event cancel <id> ───

async function handleEventCancel(interaction: ChatInputCommandInteraction) {
  if (!isModeratorOrAdmin(interaction)) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только модераторы/админы.`, flags: MessageFlags.Ephemeral });
  }

  const eventId = interaction.options.getInteger('id', true);
  const event = await getEventById(eventId);

  if (!event || event.serverId !== interaction.guild!.id) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Событие #${eventId} не найдено.`, flags: MessageFlags.Ephemeral });
  }

  if (event.status === 'cancelled' || event.status === 'completed') {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.INFO} Событие уже ${event.status === 'cancelled' ? 'отменено' : 'завершено'}.`, flags: MessageFlags.Ephemeral });
  }

  await cancelEvent(eventId);

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Мероприятие **#${eventId}** «${event.title}» отменено.`,
    flags: MessageFlags.Ephemeral,
  });
}

// ─── /event announce <id> ───

async function handleEventAnnounce(interaction: ChatInputCommandInteraction) {
  if (!isModeratorOrAdmin(interaction)) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только модераторы/админы.`, flags: MessageFlags.Ephemeral });
  }

  const eventId = interaction.options.getInteger('id', true);
  const event = await getEventById(eventId);

  if (!event || event.serverId !== interaction.guild!.id) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Событие #${eventId} не найдено.`, flags: MessageFlags.Ephemeral });
  }

  const client = getLogClient();
  if (!client) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Бот не инициализирован.`, flags: MessageFlags.Ephemeral });
  }

  const ok = await forceAnnounceEvent(client, eventId);
  if (!ok) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Не удалось отправить анонс. Проверьте канал объявлений.`, flags: MessageFlags.Ephemeral });
  }

  return interaction.reply({
    content: `${UI_CONFIG.EMOJI.SUCCESS} Анонс мероприятия **#${eventId}** «${event.title}» отправлен!`,
    flags: MessageFlags.Ephemeral,
  });
}

// ─── /event broadcast - выбор шаблона ───

async function handleBroadcastSelect(interaction: ChatInputCommandInteraction) {
  if (!isModeratorOrAdmin(interaction)) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только модераторы/админы.`, flags: MessageFlags.Ephemeral });
  }

  const options = Object.entries(BROADCAST_TEMPLATES).map(([key, tpl]) => ({
    label: tpl.label,
    value: key,
    emoji: tpl.emoji,
  }));

  const select = new StringSelectMenuBuilder()
    .setCustomId('event:broadcastSelect')
    .setPlaceholder('Выберите шаблон рассылки...')
    .addOptions(options);

  const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);

  return interaction.reply({
    content: '📢 Выберите шаблон для рассылки в канал объявлений:',
    components: [row],
    flags: MessageFlags.Ephemeral,
  });
}

// ─── Обработка select-menu шаблона ───

export async function handleBroadcastSelectMenu(interaction: StringSelectMenuInteraction) {
  if (!interaction.guild) return;

  const templateKey = interaction.values[0];
  const template = BROADCAST_TEMPLATES[templateKey];
  if (!template) {
    return interaction.update({ content: `${UI_CONFIG.EMOJI.ERROR} Шаблон не найден.`, components: [] });
  }

  // Показываем превью с кнопкой подтверждения
  const embed = template.build();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`event:confirmBroadcast:${templateKey}`)
      .setLabel('Отправить в канал')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('event:cancelBroadcast')
      .setLabel('Отмена')
      .setStyle(ButtonStyle.Secondary),
  );

  return interaction.update({ content: '**Превью рассылки:**', embeds: [embed], components: [row] });
}

// ─── Обработка кнопок event ───

export async function handleEventButton(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const { customId } = interaction;

  if (customId.startsWith('event:confirmBroadcast:')) {
    const templateKey = customId.replace('event:confirmBroadcast:', '');
    const client = getLogClient();
    if (!client) {
      return interaction.update({ content: `${UI_CONFIG.EMOJI.ERROR} Бот не инициализирован.`, embeds: [], components: [] });
    }

    const ok = await broadcastTemplate(client, interaction.guild.id, templateKey);
    if (!ok) {
      return interaction.update({
        content: `${UI_CONFIG.EMOJI.ERROR} Не удалось отправить. Проверьте, что настроен канал объявлений (\`/settings\`).`,
        embeds: [],
        components: [],
      });
    }

    return interaction.update({
      content: `${UI_CONFIG.EMOJI.SUCCESS} Рассылка «${BROADCAST_TEMPLATES[templateKey]?.label}» отправлена!`,
      embeds: [],
      components: [],
    });
  }

  if (customId === 'event:cancelBroadcast') {
    return interaction.update({ content: 'Отменено.', embeds: [], components: [] });
  }
}

// ─── Утилиты ───

function parseDateMSK(raw: string): Date | null {
  // Формат: ДД.ММ.ГГГГ ЧЧ:ММ
  const match = raw.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})$/);
  if (!match) return null;

  const [, day, month, year, hour, minute] = match;
  const d = Number.parseInt(day, 10);
  const m = Number.parseInt(month, 10) - 1;
  const y = Number.parseInt(year, 10);
  const h = Number.parseInt(hour, 10);
  const min = Number.parseInt(minute, 10);

  if (m < 0 || m > 11 || d < 1 || d > 31 || h > 23 || min > 59) return null;

  // Создаём дату в МСК (UTC+3)
  const utcMs = Date.UTC(y, m, d, h - 3, min);
  const date = new Date(utcMs);

  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function isModeratorOrAdmin(interaction: ChatInputCommandInteraction | ButtonInteraction): boolean {
  const member = interaction.member as GuildMember | null;
  if (!member) return false;
  if (member.permissions.has('Administrator')) return true;
  if (member.permissions.has('ManageGuild')) return true;
  return false;
}
