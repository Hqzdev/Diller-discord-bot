import { ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import { UI_CONFIG } from '../config/ui';
import { getBalance } from '../services/economy';

export async function handleBalance(interaction: ChatInputCommandInteraction) {
  const serverId = interaction.guild!.id;
  const userId = interaction.user.id;

  const balance = await getBalance(serverId, userId);

  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.COIN} Ваш баланс`)
    .setDescription(`Текущий баланс: **${balance}**`)
    .setColor(UI_CONFIG.COLORS.PRIMARY);

  return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
