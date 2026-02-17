import { ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import { UI_CONFIG } from '../config/ui';
import { getTopRich } from '../services/economy';

export async function handleTop(interaction: ChatInputCommandInteraction) {
  const serverId = interaction.guild!.id;
  const users = await getTopRich(serverId, 10);

  if (users.length === 0) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.INFO} На этом сервере ещё нет игроков с балансом.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const lines = users.map((u: any, index: number) => {
    const rank = index + 1;
    const medal =
      rank === 1
        ? '🥇'
        : rank === 2
          ? '🥈'
          : rank === 3
            ? '🥉'
            : `${rank}.`;
    return `${medal} <@${u.userId}> - **${u.balance}**`;
  });

  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.STAR} Топ богачей сервера`)
    .setDescription(lines.join('\n'))
    .setColor(UI_CONFIG.COLORS.PRIMARY);

  return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}

export async function handleRating(interaction: ChatInputCommandInteraction) {
  return handleTop(interaction);
}
