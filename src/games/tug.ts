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
import { checkBetPerMinuteLimit } from '../services/limits';
import { setSession, getSession, deleteSession } from '../services/sessions';

interface TugSession {
  betAmount: number;
  seed: string;
  botHp: number;
  botMaxHp: number;
  totalDamage: number;
  rolls: string[];
  memberRoleIds: string[];
}

function tugKey(serverId: string, userId: string) {
  return `tug:${serverId}:${userId}`;
}

export function buildTugStartEmbed() {
  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.TUG} Перетягивание каната`)
    .setDescription(
      'Бот имеет **100 HP**. Вы бросаете 2d6 и наносите урон.\n\n' +
        '**Множители урона:**\n' +
        '`7` - урон x1\n' +
        '`2–6` - урон x0.5\n' +
        '`8–12` - урон x1.5\n' +
        '`Дубль` - крит x2\n\n' +
        'После каждого броска можно **кинуть ещё** или **остановиться** и забрать выигрыш.\n' +
        'Но если HP бота дойдёт до 0 - вы получаете x3 ставки!\n\n' +
        'Нажмите кнопку, чтобы сделать ставку.',
    )
    .setColor(UI_CONFIG.COLORS.TUG);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('tug:bet').setLabel('Сделать ставку').setStyle(ButtonStyle.Success),
  );

  return { embeds: [embed], components: [row] };
}

export function showTugBetModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('tug:betModal')
    .setTitle('Перетягивание каната - ставка');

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

export async function handleTugBetModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Только на сервере.`, flags: MessageFlags.Ephemeral });
  }

  const serverId = interaction.guild.id;
  const userId = interaction.user.id;
  const betRaw = interaction.fields.getTextInputValue('bet_amount');
  const betAmount = Number.parseInt(betRaw, 10);

  if (Number.isNaN(betAmount) || betAmount <= 0) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Некорректная сумма.`, flags: MessageFlags.Ephemeral });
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

  await adjustBalance({ serverId, userId, delta: -betAmount, reason: 'tug_bet' });

  const member = interaction.member as any;
  const memberRoleIds: string[] = member?.roles?.cache?.map((r: any) => r.id) ?? [];
  const key = tugKey(serverId, userId);
  await setSession<TugSession>(key, {
    betAmount,
    seed: crypto.randomUUID(),
    botHp: 100,
    botMaxHp: 100,
    totalDamage: 0,
    rolls: [],
    memberRoleIds,
  });

  return doTugRoll(interaction, serverId, userId, false);
}

async function doTugRoll(
  interaction: any,
  serverId: string,
  userId: string,
  isUpdate: boolean,
) {
  const key = tugKey(serverId, userId);
  const session = await getSession<TugSession>(key);
  if (!session) {
    const msg = `${UI_CONFIG.EMOJI.ERROR} Сессия истекла.`;
    return isUpdate
      ? interaction.update({ content: msg, embeds: [], components: [] })
      : interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
  }

  const d1 = crypto.randomInt(1, 7);
  const d2 = crypto.randomInt(1, 7);
  const sum = d1 + d2;
  const isDouble = d1 === d2;

  let multiplier: number;
  let multiplierLabel: string;

  if (isDouble) {
    multiplier = 2;
    multiplierLabel = 'Дубль! x2';
  } else if (sum === 7) {
    multiplier = 1;
    multiplierLabel = 'x1';
  } else if (sum >= 2 && sum <= 6) {
    multiplier = 0.5;
    multiplierLabel = 'x0.5';
  } else {
    multiplier = 1.5;
    multiplierLabel = 'x1.5';
  }

  const baseDamage = sum;
  const damage = Math.floor(baseDamage * multiplier);
  session.botHp = Math.max(0, session.botHp - damage);
  session.totalDamage += damage;
  session.rolls.push(`${d1}+${d2}=${sum} (${multiplierLabel}) → ${damage} урона`);

  await setSession(key, session);

  if (session.botHp <= 0) {
    // Бот убит - большой выигрыш x3
    return finishTug(interaction, serverId, userId, session, 'kill', isUpdate);
  }

  const hpBar = renderHpBar(session.botHp, session.botMaxHp);

  const lines: string[] = [];
  lines.push(`Бросок: **${d1}** + **${d2}** = **${sum}** (${multiplierLabel})`);
  lines.push(`Урон: **${damage}**`);
  lines.push(`\nHP бота: ${hpBar} **${session.botHp}/${session.botMaxHp}**`);
  lines.push(`Суммарный урон: **${session.totalDamage}**`);
  lines.push(`Ставка: **${session.betAmount}**`);

  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.TUG} Перетягивание каната`)
    .setDescription(lines.join('\n'))
    .setColor(UI_CONFIG.COLORS.TUG);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('tug:roll').setLabel('Кинуть ещё').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('tug:stop').setLabel('Стоп (забрать)').setStyle(ButtonStyle.Success),
  );

  const data = { embeds: [embed], components: [row] };
  return isUpdate ? interaction.update(data) : interaction.reply({ ...data, flags: MessageFlags.Ephemeral });
}

function renderHpBar(hp: number, maxHp: number): string {
  const total = 10;
  const filled = Math.round((hp / maxHp) * total);
  return '█'.repeat(filled) + '░'.repeat(total - filled);
}

export async function handleTugButton(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const serverId = interaction.guild.id;
  const userId = interaction.user.id;
  const { customId } = interaction;

  if (customId === 'tug:bet') {
    return showTugBetModal(interaction);
  }

  if (customId === 'tug:roll') {
    return doTugRoll(interaction, serverId, userId, true);
  }

  if (customId === 'tug:stop') {
    const key = tugKey(serverId, userId);
    const session = await getSession<TugSession>(key);
    if (!session) {
      return interaction.update({ content: `${UI_CONFIG.EMOJI.ERROR} Сессия истекла.`, embeds: [], components: [] });
    }
    return finishTug(interaction, serverId, userId, session, 'stop', true);
  }
}

async function finishTug(
  interaction: any,
  serverId: string,
  userId: string,
  session: TugSession,
  reason: 'kill' | 'stop',
  isUpdate: boolean,
) {
  const key = tugKey(serverId, userId);
  await deleteSession(key);

  const lines: string[] = [];
  lines.push('**История бросков:**');
  for (const r of session.rolls) {
    lines.push(`  ${r}`);
  }
  lines.push(`\nСуммарный урон: **${session.totalDamage}**`);
  lines.push(`HP бота: **${session.botHp}/${session.botMaxHp}**`);

  let payout = 0;
  const vipMul = await getVipMultiplier(serverId, session.memberRoleIds);

  if (reason === 'kill') {
    payout = calculatePayout(session.betAmount * 3, vipMul);
    lines.push(`\n${UI_CONFIG.EMOJI.WIN} Бот повержен! Выигрыш x3 = **${payout}**!`);
  } else {
    const damageRatio = session.totalDamage / session.botMaxHp;
    if (damageRatio >= 0.5) {
      payout = calculatePayout(Math.floor(session.betAmount * (1 + damageRatio)), vipMul);
      lines.push(`\n${UI_CONFIG.EMOJI.WIN} Вы остановились. Выигрыш = **${payout}**.`);
    } else {
      lines.push(`\n${UI_CONFIG.EMOJI.LOSS} Вы остановились слишком рано. Ставка проиграна.`);
    }
  }

  if (payout > 0) {
    await adjustBalance({ serverId, userId, delta: payout, reason: 'tug_payout' });
  }

  await logBet({
    serverId, userId, gameType: 'tug',
    betAmount: session.betAmount, payoutAmount: payout,
    outcome: payout > 0 ? 'win' : 'lose', seed: session.seed,
  });

  const profile = await getOrCreateProfile(serverId, userId);
  lines.push(`\nБаланс: **${profile.balance}**`);

  const embed = new EmbedBuilder()
    .setTitle(`${UI_CONFIG.EMOJI.TUG} Перетягивание каната - Результат`)
    .setDescription(lines.join('\n'))
    .setColor(UI_CONFIG.COLORS.TUG);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('tug:bet').setLabel('Играть снова').setStyle(ButtonStyle.Success),
  );

  const data = { embeds: [embed], components: [row] };
  return isUpdate ? interaction.update(data) : interaction.reply({ ...data, flags: MessageFlags.Ephemeral });
}
