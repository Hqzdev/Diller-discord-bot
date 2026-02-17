import { SlashCommandBuilder } from 'discord.js';

export const commands = {
  settings: new SlashCommandBuilder()
    .setName('settings')
    .setDescription('Настройки игрового бота (только админы)'),
  help: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Справка по игровому боту'),
  balance: new SlashCommandBuilder()
    .setName('balance')
    .setDescription('Показать ваш баланс'),
  profile: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Профиль игрока'),
  top: new SlashCommandBuilder()
    .setName('top')
    .setDescription('Топ игроков'),
  rating: new SlashCommandBuilder()
    .setName('rating')
    .setDescription('Рейтинг'),
  daily: new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Ежедневный бонус'),
  shop: new SlashCommandBuilder()
    .setName('shop')
    .setDescription('Магазин'),
  dice: new SlashCommandBuilder()
    .setName('dice')
    .setDescription('Игра в кости'),
  blind: new SlashCommandBuilder()
    .setName('blind')
    .setDescription('Слепая ставка'),
  duel: new SlashCommandBuilder()
    .setName('duel')
    .setDescription('Дуэль 1 на 1')
    .addUserOption((opt) =>
      opt.setName('opponent').setDescription('Противник').setRequired(true),
    ),
  tug: new SlashCommandBuilder()
    .setName('tug')
    .setDescription('Перетягивание каната'),
  intervention: new SlashCommandBuilder()
    .setName('intervention')
    .setDescription('Интервенция 21.5'),
  table: new SlashCommandBuilder()
    .setName('table')
    .setDescription('Управление игровыми столами')
    .addSubcommand((sub) =>
      sub.setName('create').setDescription('Создать приватный стол'),
    )
    .addSubcommand((sub) =>
      sub.setName('join').setDescription('Войти в стол по ID'),
    )
    .addSubcommand((sub) =>
      sub.setName('leave').setDescription('Покинуть стол'),
    )
    .addSubcommand((sub) =>
      sub.setName('list').setDescription('Список столов'),
    ),
  stats: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Правила и статистика выигрышей по каждой игре'),
  event: new SlashCommandBuilder()
    .setName('event')
    .setDescription('Мероприятия и рассылки')
    .addSubcommand((sub) =>
      sub.setName('create').setDescription('Создать мероприятие (модераторы)'),
    )
    .addSubcommand((sub) =>
      sub.setName('list').setDescription('Список предстоящих мероприятий'),
    )
    .addSubcommand((sub) =>
      sub
        .setName('cancel')
        .setDescription('Отменить мероприятие (модераторы)')
        .addIntegerOption((opt) =>
          opt.setName('id').setDescription('ID мероприятия').setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('announce')
        .setDescription('Отправить анонс мероприятия вручную (модераторы)')
        .addIntegerOption((opt) =>
          opt.setName('id').setDescription('ID мероприятия').setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName('broadcast').setDescription('Рассылка шаблона в канал объявлений (модераторы)'),
    ),
};

export type CommandName = keyof typeof commands;

export function getSlashCommandData() {
  return Object.values(commands).map((c) => c.toJSON());
}
