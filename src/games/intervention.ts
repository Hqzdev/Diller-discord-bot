import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  EmbedBuilder,
  ModalBuilder,
  ModalSubmitInteraction,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} from 'discord.js';
import crypto from 'node:crypto';
import { UI_CONFIG } from '../config/ui';
import { ensureServerConfig } from '../config/serverConfigService';
import { getOrCreateProfile, adjustBalance, calculatePayout, getVipMultiplier } from '../services/economy';
import { logBet } from '../services/logs';
import { checkBetPerMinuteLimit, checkWinPerHourLimit } from '../services/limits';
import { setSession, getSession, deleteSession } from '../services/sessions';

// Колода: 6,7,8,9,J,Q,K,A
const DECK_CARDS = ['6', '7', '8', '9', 'J', 'Q', 'K', 'A'] as const;

function cardValue(card: string): number {
  if (['6', '7', '8', '9'].includes(card)) return Number.parseInt(card, 10);
  if (['J', 'Q', 'K'].includes(card)) return 0.5;
  return 0; // Ace handled separately
}

function isAce(card: string): boolean {
  return card === 'A';
}

interface InterventionSession {
  betAmount: number;
  seed: string;
  cards: string[];
  total: number;
  hasAceChoice: boolean;
  pendingAceCard: boolean;
  memberRoleIds: string[];
}

function drawCard(): string {
  return DECK_CARDS[crypto.randomInt(0, DECK_CARDS.length)];
}

export function showInterventionBetModal(interaction: any) {
  const modal = new ModalBuilder()
    .setCustomId('intervention:betModal')
    .setTitle('Интервенция 21.5 - ставка');

  const input = new TextInputBuilder()
    .setCustomId('bet_amount')
    .setLabel('Сумма ставки')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(input),
  );

  return interaction.showModal(modal);
}

export async function handleInterventionBetModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только на сервере.`, flags: MessageFlags.Ephemeral });
  }

  const serverId = interaction.guild.id;
  const userId = interaction.user.id;
  const betRaw = interaction.fields.getTextInputValue('bet_amount');
  const betAmount = Number.parseInt(betRaw, 10);

  if (Number.isNaN(betAmount) || betAmount <= 0) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Некорректная сумма ставки.`, flags: MessageFlags.Ephemeral });
  }

  const config = await ensureServerConfig(serverId);
  const profile = await getOrCreateProfile(serverId, userId);

  if (betAmount < config.minBet || betAmount > config.maxBet) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Ставка: ${config.minBet}–${config.maxBet}.`, flags: MessageFlags.Ephemeral });
  }
  if (profile.balance < betAmount) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Недостаточно средств. Баланс: ${profile.balance}.`, flags: MessageFlags.Ephemeral });
  }

  const limitCheck = await checkBetPerMinuteLimit(serverId, userId);
  if (!limitCheck.ok) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} ${limitCheck.reason}`, flags: MessageFlags.Ephemeral });
  }

  await adjustBalance({ serverId, userId, delta: -betAmount, reason: 'intervention_bet' });

  const seed = crypto.randomUUID();
  const card = drawCard();
  let total = 0;
  const cards: string[] = [];
  let hasAceChoice = false;
  let pendingAceCard = false;

  if (isAce(card)) {
    hasAceChoice = true;
    pendingAceCard = true;
    cards.push(card);
  } else {
    total = cardValue(card);
    cards.push(card);
  }

  const member = interaction.member as any;
  const memberRoleIds: string[] = member?.roles?.cache?.map((r: any) => r.id) ?? [];
  const sessionKey = `intervention:${serverId}:${userId}`;
  await setSession<InterventionSession>(sessionKey, {
    betAmount, seed, cards, total, hasAceChoice, pendingAceCard, memberRoleIds,
  });

  return renderInterventionState(interaction, serverId, userId, false);
}

async function renderInterventionState(
  interaction: any,
  serverId: string,
  userId: string,
  isUpdate: boolean,
) {
  const sessionKey = `intervention:${serverId}:${userId}`;
  const session = await getSession<InterventionSession>(sessionKey);
  if (!session) {
    return isUpdate
      ? interaction.update({ content: `${UI_CONFIG.EMOJI.ERROR} Сессия истекла.`, embeds: [], components: [] })
      : interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Сессия истекла.`, flags: MessageFlags.Ephemeral });
  }

  const cardsStr = session.cards.map(c => `\`${c}\``).join(' ');
  const lines: string[] = [];
  lines.push(`Карты: ${cardsStr}`);

  if (session.pendingAceCard) {
    lines.push(`\nВы вытянули **Туз**! Выберите значение:`);

    const embed = new EmbedBuilder()
      .setTitle('🃏 Интервенция 21.5')
      .setDescription(lines.join('\n'))
      .setColor(UI_CONFIG.COLORS.INTERVENTION);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId('intervention:ace1').setLabel('Туз = 1').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('intervention:ace11').setLabel('Туз = 11').setStyle(ButtonStyle.Primary),
    );

    const data = { embeds: [embed], components: [row] };
    return isUpdate ? interaction.update(data) : interaction.reply({ ...data, flags: MessageFlags.Ephemeral });
  }

  lines.push(`Сумма: **${session.total}**`);
  lines.push(`Ставка: **${session.betAmount}**`);

  const embed = new EmbedBuilder()
    .setTitle('🃏 Интервенция 21.5')
    .setDescription(lines.join('\n'))
    .setColor(UI_CONFIG.COLORS.INTERVENTION);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('intervention:hit').setLabel('Ещё').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('intervention:stand').setLabel('Хватит').setStyle(ButtonStyle.Danger),
  );

  const data = { embeds: [embed], components: [row] };
  return isUpdate ? interaction.update(data) : interaction.reply({ ...data, flags: MessageFlags.Ephemeral });
}

export async function handleInterventionButton(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const serverId = interaction.guild.id;
  const userId = interaction.user.id;
  const { customId } = interaction;

  if (customId === 'intervention:bet') {
    return showInterventionBetModal(interaction);
  }

  const sessionKey = `intervention:${serverId}:${userId}`;
  const session = await getSession<InterventionSession>(sessionKey);

  if (!session) {
    return interaction.update({
      content: `${UI_CONFIG.EMOJI.ERROR} Сессия завершена.`,
      embeds: [],
      components: [],
    });
  }

  if (customId === 'intervention:ace1' || customId === 'intervention:ace11') {
    const aceVal = customId === 'intervention:ace1' ? 1 : 11;
    session.total += aceVal;
    session.pendingAceCard = false;
    session.hasAceChoice = false;
    await setSession(sessionKey, session);

    if (session.total > 21.5) {
      return finishIntervention(interaction, serverId, userId, session, 'bust');
    }
    return renderInterventionState(interaction, serverId, userId, true);
  }

  if (customId === 'intervention:hit') {
    const card = drawCard();
    session.cards.push(card);

    if (isAce(card)) {
      session.pendingAceCard = true;
      session.hasAceChoice = true;
      await setSession(sessionKey, session);
      return renderInterventionState(interaction, serverId, userId, true);
    }

    session.total += cardValue(card);
    await setSession(sessionKey, session);

    if (session.total > 21.5) {
      return finishIntervention(interaction, serverId, userId, session, 'bust');
    }

    return renderInterventionState(interaction, serverId, userId, true);
  }

  if (customId === 'intervention:stand') {
    if (session.total < 17) {
      return finishIntervention(interaction, serverId, userId, session, 'under');
    }
    return finishIntervention(interaction, serverId, userId, session, 'stand');
  }
}

async function finishIntervention(
  interaction: ButtonInteraction,
  serverId: string,
  userId: string,
  session: InterventionSession,
  reason: 'bust' | 'under' | 'stand',
) {
  const sessionKey = `intervention:${serverId}:${userId}`;
  await deleteSession(sessionKey);

  const cardsStr = session.cards.map(c => `\`${c}\``).join(' ');
  const lines: string[] = [];
  lines.push(`Карты: ${cardsStr}`);
  lines.push(`Сумма: **${session.total}**`);
  lines.push(`Ставка: **${session.betAmount}**`);

  let payout = 0;
  let outcome = 'lose';

  if (reason === 'bust') {
    lines.push(`\n${UI_CONFIG.EMOJI.LOSS} Перебор! Вы проиграли.`);
  } else if (reason === 'under') {
    lines.push(`\n${UI_CONFIG.EMOJI.LOSS} Меньше 17 - проигрыш.`);
  } else {
    // stand - считаем выплату с RTP, комиссией и VIP
    const vipMul = await getVipMultiplier(serverId, session.memberRoleIds);
    if (session.total === 21.5) {
      payout = calculatePayout(session.betAmount * 5, vipMul);
      outcome = 'win';
      lines.push(`\n${UI_CONFIG.EMOJI.WIN} Ровно 21.5! Выигрыш x5 = **${payout}**!`);
    } else if (session.total === 21) {
      payout = calculatePayout(session.betAmount * 2, vipMul);
      outcome = 'win';
      lines.push(`\n${UI_CONFIG.EMOJI.WIN} 21! Выигрыш x2 = **${payout}**!`);
    } else if (session.total >= 17 && session.total < 21) {
      payout = calculatePayout(session.betAmount * 1.5, vipMul);
      outcome = 'win';
      lines.push(`\n${UI_CONFIG.EMOJI.WIN} Выигрыш x1.5 = **${payout}**!`);
    }
  }

  if (payout > 0) {
    const winLimit = await checkWinPerHourLimit(serverId, userId, payout);
    if (!winLimit.ok) payout = 0;
  }

  if (payout > 0) {
    await adjustBalance({ serverId, userId, delta: payout, reason: 'intervention_payout' });
  }

  await logBet({
    serverId, userId, gameType: 'intervention',
    betAmount: session.betAmount, payoutAmount: payout, outcome, seed: session.seed,
  });

  const profile = await getOrCreateProfile(serverId, userId);
  lines.push(`\nБаланс: **${profile.balance}**`);

  const embed = new EmbedBuilder()
    .setTitle('🃏 Интервенция 21.5 - Результат')
    .setDescription(lines.join('\n'))
    .setColor(UI_CONFIG.COLORS.INTERVENTION);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('intervention:bet')
      .setLabel('Играть снова')
      .setStyle(ButtonStyle.Success),
  );

  return interaction.update({ embeds: [embed], components: [row] });
}
