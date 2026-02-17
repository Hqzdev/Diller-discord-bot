import { ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import { UI_CONFIG } from '../config/ui';
import { getOrCreateProfile } from '../services/economy';

export async function handleProfile(interaction: ChatInputCommandInteraction) {
  const serverId = interaction.guild!.id;
  const userId = interaction.user.id;

  const profile = await getOrCreateProfile(serverId, userId);

  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.INFO} Профиль игрока`)
    .setDescription(
      [
        `Игрок: <@${userId}>`,
        `Баланс: **${profile.balance}**`,
        `Всего выиграно: **${profile.totalWon}**`,
        `Всего проиграно: **${profile.totalLost}**`,
      ].join('\n'),
    )
    .setColor(UI_CONFIG.COLORS.PRIMARY);

  return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
