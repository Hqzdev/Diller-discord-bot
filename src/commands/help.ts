import { ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import { UI_CONFIG } from '../config/ui';

export async function handleHelp(interaction: ChatInputCommandInteraction) {
  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.HELP} Справка по боту`)
    .setDescription(
      [
        `**${UI_CONFIG.EMOJI.COIN} Основные команды:**`,
        '`/help` - эта справка',
        '`/balance` - показать ваш баланс',
        '`/profile` - ваш профиль игрока',
        '`/daily` - получить ежедневный бонус',
        '`/shop` - магазин (карты, бустеры, VIP-пропуск)',
        '`/top` / `/rating` - топ игроков сервера',
        '`/stats` - правила и статистика по каждой игре',
        '',
        `**${UI_CONFIG.EMOJI.DICE} Игры:**`,
        '`/dice` - Кости (Cee-lo) - бросок 3d6, комбинации',
        '`/blind` - Слепая ставка - покер на блефе',
        '`/duel @user` - Дуэль - карточный поединок 1 на 1',
        '`/tug` - Перетягивание каната - урон боту бросками 2d6',
        '`/intervention` - Интервенция 21.5 - набери ровно 21.5',
        '',
        `**${UI_CONFIG.EMOJI.TABLE} Столы:**`,
        '`/table create` - создать приватный стол',
        '`/table list` / `join` / `leave` - управление столами',
        '',
        `**${UI_CONFIG.EMOJI.EVENT} Мероприятия:**`,
        '`/event list` - список предстоящих мероприятий',
        '`/event create` - создать мероприятие (модераторы)',
        '`/event announce <id>` - отправить анонс вручную',
        '`/event broadcast` - рассылка шаблонов',
        '`/event cancel <id>` - отменить мероприятие',
        '',
        `**${UI_CONFIG.EMOJI.STATS} Статистика:**`,
        '`/stats` - правила каждой игры, шансы и ваша статистика выигрышей',
        '',
        '**⚙️ Настройки (только админы):**',
        '`/settings` - панель настроек (каналы, роли, экономика, игры, лимиты)',
      ].join('\n'),
    )
    .setColor(UI_CONFIG.COLORS.PRIMARY)
    .setFooter({ text: 'Используйте /stats для подробных правил каждой игры' });

  return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
