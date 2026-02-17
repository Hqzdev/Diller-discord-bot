import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { buildDiceStartEmbed } from '../games/dice';
import { buildBlindStartEmbed } from '../games/blind';
import { buildDuelChallengeEmbed } from '../games/duel';
import { buildTugStartEmbed } from '../games/tug';
import { showInterventionBetModal } from '../games/intervention';

export async function handleDiceRoot(interaction: ChatInputCommandInteraction) {
  const { embeds, components } = buildDiceStartEmbed();
  return interaction.reply({ embeds, components, flags: MessageFlags.Ephemeral });
}

export async function handleBlindRoot(interaction: ChatInputCommandInteraction) {
  const { embeds, components } = buildBlindStartEmbed();
  return interaction.reply({ embeds, components });
}

export async function handleDuelRoot(interaction: ChatInputCommandInteraction) {
  const opponent = interaction.options.getUser('opponent', true);
  const { embeds, components } = buildDuelChallengeEmbed(interaction.user.id, opponent.id);
  return interaction.reply({ embeds, components });
}

export async function handleTugRoot(interaction: ChatInputCommandInteraction) {
  const { embeds, components } = buildTugStartEmbed();
  return interaction.reply({ embeds, components, flags: MessageFlags.Ephemeral });
}

export async function handleInterventionRoot(interaction: ChatInputCommandInteraction) {
  return showInterventionBetModal(interaction);
}
