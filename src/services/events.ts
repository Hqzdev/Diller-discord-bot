import { EmbedBuilder, type Client, type TextChannel } from 'discord.js';
import { prisma } from '../db/client';
import { getServerConfig } from '../config/serverConfigService';
import { UI_CONFIG } from '../config/ui';

// ─── Типы событий и шаблоны ───

export const EVENT_TYPES: Record<string, { label: string; emoji: string; color: number }> = {
  dice_night:   { label: 'Ночь костей',          emoji: '🎲', color: UI_CONFIG.COLORS.DICE },
  blind_tourney:{ label: 'Турнир «Слепая ставка»', emoji: '🃏', color: UI_CONFIG.COLORS.BLIND },
  duel_tourney: { label: 'Турнир дуэлей',         emoji: '⚔️', color: UI_CONFIG.COLORS.DUEL },
  tug_battle:   { label: 'Битва «Перетягивание»',  emoji: '🪢', color: UI_CONFIG.COLORS.TUG },
  intervention: { label: 'Марафон «Интервенция»',  emoji: '🃏', color: UI_CONFIG.COLORS.INTERVENTION },
  fight:        { label: 'Бой / Поединок',         emoji: '🥊', color: UI_CONFIG.COLORS.EVENT_FIGHT },
  tournament:   { label: 'Общий турнир',           emoji: '🏆', color: UI_CONFIG.COLORS.EVENT_TOURNAMENT },
  special:      { label: 'Особое событие',         emoji: '🌟', color: UI_CONFIG.COLORS.EVENT_SPECIAL },
  custom:       { label: 'Пользовательское',       emoji: '📢', color: UI_CONFIG.COLORS.EVENT_CUSTOM },
};

function getEventMeta(eventType: string) {
  return EVENT_TYPES[eventType] ?? EVENT_TYPES.custom;
}

// ─── Форматирование даты ───

function formatDate(date: Date): string {
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  });
}

function discordTimestamp(date: Date, style: 'R' | 'F' | 'f' | 't' | 'T' | 'D' | 'd' = 'F'): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:${style}>`;
}

// ─── Построение embed-ов ───

export function buildEventAnnouncementEmbed(event: {
  title: string;
  description: string;
  eventType: string;
  scheduledAt: Date;
  prize?: string | null;
  maxPlayers?: number | null;
  createdBy: string;
}) {
  const meta = getEventMeta(event.eventType);

  const embed = new EmbedBuilder()
    .setTitle(`${meta.emoji} ${event.title}`)
    .setDescription(event.description)
    .addFields(
      { name: '📅 Дата и время', value: `${discordTimestamp(event.scheduledAt, 'F')}\n${discordTimestamp(event.scheduledAt, 'R')}`, inline: true },
      { name: '🏷️ Тип', value: meta.label, inline: true },
    )
    .setColor(meta.color)
    .setFooter({ text: `Создал мероприятие` })
    .setTimestamp();

  if (event.prize) {
    embed.addFields({ name: '🎁 Приз', value: event.prize, inline: true });
  }
  if (event.maxPlayers) {
    embed.addFields({ name: '👥 Макс. участников', value: `${event.maxPlayers}`, inline: true });
  }

  return embed;
}

export function buildReminderEmbed(event: {
  title: string;
  description: string;
  eventType: string;
  scheduledAt: Date;
  prize?: string | null;
}, timeLabel: string) {
  const meta = getEventMeta(event.eventType);

  return new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.CLOCK} Напоминание: ${event.title}`)
    .setDescription(
      `${meta.emoji} **${meta.label}** начнётся ${timeLabel}!\n\n` +
        `${discordTimestamp(event.scheduledAt, 'R')}\n\n` +
        (event.prize ? `🎁 Приз: **${event.prize}**\n\n` : '') +
        `Не пропустите!`,
    )
    .setColor(meta.color)
    .setTimestamp();
}

export function buildEventStartEmbed(event: {
  title: string;
  description: string;
  eventType: string;
  prize?: string | null;
}) {
  const meta = getEventMeta(event.eventType);

  return new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.FIRE} НАЧИНАЕТСЯ: ${event.title}`)
    .setDescription(
      `${meta.emoji} **${meta.label}** стартует прямо сейчас!\n\n` +
        event.description + '\n\n' +
        (event.prize ? `🎁 Приз: **${event.prize}**` : ''),
    )
    .setColor(meta.color)
    .setTimestamp();
}

export function buildEventListEmbed(events: Array<{
  id: number;
  title: string;
  eventType: string;
  scheduledAt: Date;
  status: string;
  prize?: string | null;
}>) {
  if (events.length === 0) {
    return new EmbedBuilder()
      .setTitle('📋 Мероприятия')
      .setDescription('Нет запланированных мероприятий.')
      .setColor(UI_CONFIG.COLORS.PRIMARY);
  }

  const lines = events.map((e, i) => {
    const meta = getEventMeta(e.eventType);
    const statusIcon = e.status === 'scheduled' ? '🟢'
      : e.status === 'active' ? '🔴'
      : e.status === 'completed' ? '✅'
      : '⚫';
    return `${statusIcon} **#${e.id}** ${meta.emoji} ${e.title}\n` +
      `     ${discordTimestamp(e.scheduledAt, 'f')} (${discordTimestamp(e.scheduledAt, 'R')})` +
      (e.prize ? ` | 🎁 ${e.prize}` : '');
  });

  return new EmbedBuilder()
    .setTitle('📋 Предстоящие мероприятия')
    .setDescription(lines.join('\n\n'))
    .setColor(UI_CONFIG.COLORS.PRIMARY)
    .setTimestamp();
}

// ─── Шаблоны быстрой рассылки ───

export const BROADCAST_TEMPLATES: Record<string, {
  label: string;
  emoji: string;
  build: () => EmbedBuilder;
}> = {
  dice_night: {
    label: 'Ночь костей',
    emoji: '🎲',
    build: () => new EmbedBuilder()
      .setTitle('🎲 НОЧЬ КОСТЕЙ')
      .setDescription(
        '**Сегодня вечером - Ночь костей!**\n\n' +
          'Бросайте кубики, ловите комбинации и забирайте банк!\n\n' +
          '`4-5-6` - x2 | `Трипс` - x3 | `Пара+6` - x1.5\n\n' +
          'Используйте `/dice`, чтобы начать играть.\n' +
          'Удачи и больших выигрышей! 🍀',
      )
      .setColor(UI_CONFIG.COLORS.DICE)
      .setTimestamp(),
  },
  blind_tournament: {
    label: 'Турнир «Слепая ставка»',
    emoji: '🃏',
    build: () => new EmbedBuilder()
      .setTitle('🃏 ТУРНИР «СЛЕПАЯ СТАВКА»')
      .setDescription(
        '**Блеф решает всё!**\n\n' +
          'Каждому - одна скрытая карта. Ставки, блеф, вскрытие.\n' +
          'У кого карта старше - забирает банк.\n\n' +
          'Соберите компанию и запускайте `/blind`.\n' +
          'Кто станет королём блефа? 👑',
      )
      .setColor(UI_CONFIG.COLORS.BLIND)
      .setTimestamp(),
  },
  duel_arena: {
    label: 'Арена дуэлей',
    emoji: '⚔️',
    build: () => new EmbedBuilder()
      .setTitle('⚔️ АРЕНА ДУЭЛЕЙ ОТКРЫТА')
      .setDescription(
        '**Вызови соперника и докажи, что ты сильнее!**\n\n' +
          'Колода из 10 карт, 3 раунда, чистая стратегия.\n' +
          'Проигравший платит ставку.\n\n' +
          'Используйте `/duel @противник`, чтобы бросить вызов.\n' +
          'Кто окажется на вершине? ⚔️',
      )
      .setColor(UI_CONFIG.COLORS.DUEL)
      .setTimestamp(),
  },
  tug_challenge: {
    label: 'Вызов «Перетягивание каната»',
    emoji: '🪢',
    build: () => new EmbedBuilder()
      .setTitle('🪢 ПЕРЕТЯГИВАНИЕ КАНАТА - ВЫЗОВ')
      .setDescription(
        '**Бот бросает тебе вызов!**\n\n' +
          'У бота 100 HP. Бросай 2d6, наноси урон.\n' +
          'Дубль - крит x2! Убьёшь бота - получишь x3 ставки.\n\n' +
          'Но будь осторожен: остановись слишком рано - потеряешь всё.\n\n' +
          'Начни с `/tug`! 💪',
      )
      .setColor(UI_CONFIG.COLORS.TUG)
      .setTimestamp(),
  },
  intervention_marathon: {
    label: 'Марафон «Интервенция 21.5»',
    emoji: '🃏',
    build: () => new EmbedBuilder()
      .setTitle('🃏 МАРАФОН «ИНТЕРВЕНЦИЯ 21.5»')
      .setDescription(
        '**Набери ровно 21.5 и получи x5 ставки!**\n\n' +
          'J, Q, K = +0.5 | Туз = 1 или 11 (на выбор)\n' +
          'Меньше 17 - проигрыш. Больше 21.5 - перебор.\n\n' +
          'Рискни с `/intervention`!\n' +
          'Сможешь попасть в яблочко? 🎯',
      )
      .setColor(UI_CONFIG.COLORS.INTERVENTION)
      .setTimestamp(),
  },
  fight_announcement: {
    label: 'Анонс боя',
    emoji: '🥊',
    build: () => new EmbedBuilder()
      .setTitle('🥊 БОЛЬШОЙ БОЙ ПРИБЛИЖАЕТСЯ')
      .setDescription(
        '**Готовьтесь к эпичному поединку!**\n\n' +
          'Скоро состоится главное событие сервера.\n' +
          'Сделайте ставки, выберите сторону и наблюдайте!\n\n' +
          'Подробности и время - в следующем анонсе.\n' +
          'Не пропустите! 🔔',
      )
      .setColor(UI_CONFIG.COLORS.EVENT_FIGHT)
      .setTimestamp(),
  },
  weekend_games: {
    label: 'Выходные игры',
    emoji: '🎉',
    build: () => new EmbedBuilder()
      .setTitle('🎉 ИГРОВЫЕ ВЫХОДНЫЕ')
      .setDescription(
        '**Этот уик-энд - особенный!**\n\n' +
          '🎲 Кости | 🃏 Слепая ставка | ⚔️ Дуэли\n' +
          '🪢 Перетягивание | 🃏 Интервенция\n\n' +
          'Все игры активны, множители увеличены!\n' +
          'Заходите, играйте и выигрывайте! 💰',
      )
      .setColor(UI_CONFIG.COLORS.EVENT_SPECIAL)
      .setTimestamp(),
  },
};

// ─── CRUD для событий ───

export async function createEvent(data: {
  serverId: string;
  createdBy: string;
  title: string;
  description: string;
  eventType: string;
  scheduledAt: Date;
  channelId?: string;
  prize?: string;
  maxPlayers?: number;
}) {
  return prisma.event.create({ data });
}

export async function getUpcomingEvents(serverId: string) {
  return prisma.event.findMany({
    where: {
      serverId,
      status: { in: ['scheduled', 'active'] },
      scheduledAt: { gte: new Date() },
    },
    orderBy: { scheduledAt: 'asc' },
    take: 15,
  });
}

export async function getEventById(id: number) {
  return prisma.event.findUnique({ where: { id } });
}

export async function cancelEvent(id: number) {
  return prisma.event.update({
    where: { id },
    data: { status: 'cancelled' },
  });
}

export async function completeEvent(id: number) {
  return prisma.event.update({
    where: { id },
    data: { status: 'completed' },
  });
}

// ─── Отправка embed в канал ───

async function sendToChannel(client: Client, channelId: string, embed: EmbedBuilder): Promise<string | null> {
  try {
    const channel = await client.channels.fetch(channelId) as TextChannel | null;
    if (channel?.isTextBased()) {
      const msg = await channel.send({ embeds: [embed] });
      return msg.id;
    }
  } catch (err) {
    console.error(`[Events] Failed to send to channel ${channelId}:`, err);
  }
  return null;
}

async function getAnnounceChannel(serverId: string, eventChannelId?: string | null): Promise<string | null> {
  if (eventChannelId) return eventChannelId;
  const config = await getServerConfig(serverId);
  return config?.announceChannelId ?? null;
}

// ─── Планировщик (запускается каждую минуту) ───

let schedulerInterval: ReturnType<typeof setInterval> | null = null;

export function startEventScheduler(client: Client) {
  if (schedulerInterval) return;

  // Первый запуск через 10 секунд после старта
  setTimeout(() => tick(client), 10_000);

  // Затем каждые 60 секунд
  schedulerInterval = setInterval(() => tick(client), 60_000);

  console.log('[Events] Scheduler started (interval: 60s)');
}

export function stopEventScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
    console.log('[Events] Scheduler stopped');
  }
}

async function tick(client: Client) {
  try {
    const now = new Date();

    // Все запланированные события, которые ещё не завершены / не отменены
    const events = await prisma.event.findMany({
      where: {
        status: { in: ['scheduled', 'active'] },
      },
    });

    for (const event of events) {
      const msUntil = event.scheduledAt.getTime() - now.getTime();
      const minutesUntil = msUntil / 60_000;

      const channelId = await getAnnounceChannel(event.serverId, event.channelId);
      if (!channelId) continue;

      // Первый анонс (сразу после создания или за 24+ часа)
      if (!event.announced) {
        const embed = buildEventAnnouncementEmbed(event);
        const msgId = await sendToChannel(client, channelId, embed);
        await prisma.event.update({
          where: { id: event.id },
          data: { announced: true, messageId: msgId },
        });
      }

      // Напоминание за 1 час
      if (!event.reminder1h && minutesUntil <= 60 && minutesUntil > 15) {
        const embed = buildReminderEmbed(event, 'через ~1 час');
        await sendToChannel(client, channelId, embed);
        await prisma.event.update({
          where: { id: event.id },
          data: { reminder1h: true },
        });
      }

      // Напоминание за 15 минут
      if (!event.reminder15m && minutesUntil <= 15 && minutesUntil > 0) {
        const embed = buildReminderEmbed(event, 'через ~15 минут');
        await sendToChannel(client, channelId, embed);
        await prisma.event.update({
          where: { id: event.id },
          data: { reminder15m: true },
        });
      }

      // Старт события
      if (minutesUntil <= 0 && event.status === 'scheduled') {
        const embed = buildEventStartEmbed(event);
        await sendToChannel(client, channelId, embed);
        await prisma.event.update({
          where: { id: event.id },
          data: { status: 'active' },
        });
      }

      // Авто-завершение через 4 часа после старта
      if (event.status === 'active' && minutesUntil <= -240) {
        await prisma.event.update({
          where: { id: event.id },
          data: { status: 'completed' },
        });
      }
    }
  } catch (err) {
    console.error('[Events] Scheduler tick error:', err);
  }
}

// ─── Ручная рассылка шаблона ───

export async function broadcastTemplate(
  client: Client,
  serverId: string,
  templateKey: string,
  channelId?: string,
): Promise<boolean> {
  const template = BROADCAST_TEMPLATES[templateKey];
  if (!template) return false;

  const targetChannelId = channelId ?? (await getAnnounceChannel(serverId, null));
  if (!targetChannelId) return false;

  const embed = template.build();
  await sendToChannel(client, targetChannelId, embed);
  return true;
}

// ─── Ручной анонс конкретного события ───

export async function forceAnnounceEvent(
  client: Client,
  eventId: number,
): Promise<boolean> {
  const event = await getEventById(eventId);
  if (!event) return false;

  const channelId = await getAnnounceChannel(event.serverId, event.channelId);
  if (!channelId) return false;

  const embed = buildEventAnnouncementEmbed(event);
  const msgId = await sendToChannel(client, channelId, embed);
  await prisma.event.update({
    where: { id: event.id },
    data: { announced: true, messageId: msgId },
  });
  return true;
}
