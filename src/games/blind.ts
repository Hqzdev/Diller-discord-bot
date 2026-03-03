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
import { ensureServerConfig, getServerConfig } from '../config/serverConfigService';
import { getOrCreateProfile, adjustBalance, calculatePayout, getVipMultiplier } from '../services/economy';
import { logBet } from '../services/logs';
import { setSession, getSession, deleteSession } from '../services/sessions';

// Номинал: 2..14 (J=11, Q=12, K=13, A=14)
const CARD_NAMES: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

// Масти: черви, буби, пики, крести (Unicode: hearts, diamonds, spades, clubs)
const SUIT_BASES: Record<number, number> = {
  0: 0x1f0b0, // черви
  1: 0x1f0c0, // буби
  2: 0x1f0a0, // пики
  3: 0x1f0d0, // крести
};

function cardToSymbol(suit: number, rank: number): string {
  if (rank < 2 || rank > 14) return '🂠';
  const base = SUIT_BASES[suit] ?? 0x1f0a0;
  const index = rank === 14 ? 1 : rank;
  return String.fromCodePoint(base + index);
}

function rankToName(rank: number): string {
  return CARD_NAMES[rank] ?? String(rank);
}

// Символы мастей: черви ♥, буби ♦, пики ♠, крести ♣
const SUIT_SYMBOLS = ['♥', '♦', '♠', '♣'];

/** Карта в виде `[A]♦` — номинал в скобках и масть */
function cardToShort(suit: number, rank: number): string {
  const r = rankToName(rank);
  const s = SUIT_SYMBOLS[suit] ?? '?';
  return `\`[${r}]\`${s}`;
}

/** Колода 52 карты, тасованная (без повторений) */
function createShuffledDeck(): Array<{ suit: number; rank: number }> {
  const deck: Array<{ suit: number; rank: number }> = [];
  for (let suit = 0; suit < 4; suit++) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ suit, rank });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Сравнение карт: сначала номинал, при равенстве — масть (черви > буби > пики > крести) */
function cardGreater(a: { suit: number; rank: number }, b: { suit: number; rank: number }): boolean {
  if (a.rank !== b.rank) return a.rank > b.rank;
  return a.suit < b.suit; // 0 (черви) старше 1,2,3
}

/** Нормализация карты из сессии (поддержка старого формата: card = число) */
function normalizeCard(c: unknown): { suit: number; rank: number } | null {
  if (c && typeof c === 'object' && 'suit' in c && 'rank' in c) {
    return { suit: (c as { suit: number }).suit, rank: (c as { rank: number }).rank };
  }
  if (typeof c === 'number' && c >= 2 && c <= 14) return { suit: 0, rank: c };
  return null;
}

interface BlindPlayer {
  id: string;
  card: { suit: number; rank: number };
  bet: number;
  folded: boolean;
}

interface BlindSession {
  hostId: string;
  players: BlindPlayer[];
  pot: number;
  seed: string;
  phase: 'lobby' | 'betting' | 'reveal';
  currentTurnIndex: number;
  currentBet: number;
  minBet: number;
  respondersNeeded: number;
}

function sessionKey(serverId: string, channelId: string, hostId: string) {
  return `blind:${serverId}:${channelId}:${hostId}`;
}

function getNextActivePlayerIndex(session: BlindSession, fromIndex: number): number {
  const len = session.players.length;
  let i = (fromIndex + 1) % len;
  let checked = 0;
  while (checked < len) {
    if (!session.players[i].folded) return i;
    i = (i + 1) % len;
    checked++;
  }
  return -1;
}

function countActivePlayers(session: BlindSession): number {
  return session.players.filter(p => !p.folded).length;
}

export function buildBlindStartEmbed() {
  const embed = new EmbedBuilder()
    .setTitle('🃏 Слепая ставка')
    .setDescription(
      '*Игра на блефе. Упрощённый покер без обмена — в Норе карты не показывают до вскрытия.*\n\n' +
        '**Как играть:**\n' +
        'Бот раздаёт каждому по 1 карте из колоды 52 (черви ♥, буби ♦, пики ♠, крести ♣). Карты не повторяются.\n' +
        'Игроки по очереди: **Проверить** / **Уравнять** / **Поставить ставку** / **Сбросить**.\n' +
        'Кто повышает — остальные уравнивают, повышают или сбрасывают карту.\n' +
        'После круга ставок — вскрытие. У кого номинал выше — забирает банк септимов.\n\n' +
        '**Войти** в стол, затем организатор жмёт **Старт**.',
    )
    .setColor(UI_CONFIG.COLORS.BLIND);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('blind:join').setLabel('Войти в лобби').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('blind:start').setLabel('Старт (раздача)').setStyle(ButtonStyle.Primary),
  );

  return { embeds: [embed], components: [row] };
}

export async function handleBlindButton(interaction: ButtonInteraction) {
  if (!interaction.guild) return;

  const serverId = interaction.guild.id;
  const channelId = interaction.channelId;
  const userId = interaction.user.id;
  const { customId } = interaction;

  if (customId === 'blind:join') {
    return handleBlindJoin(interaction, serverId, channelId, userId);
  }
  if (customId === 'blind:start') {
    return handleBlindStartGame(interaction, serverId, channelId, userId);
  }
  if (customId === 'blind:check') {
    return handleBlindAction(interaction, serverId, channelId, userId, 'check');
  }
  if (customId === 'blind:call') {
    return handleBlindAction(interaction, serverId, channelId, userId, 'call');
  }
  if (customId === 'blind:raise') {
    return handleBlindRaiseModal(interaction);
  }
  if (customId === 'blind:fold') {
    return handleBlindAction(interaction, serverId, channelId, userId, 'fold');
  }
}

async function findOrCreateSession(serverId: string, channelId: string, hostId: string): Promise<BlindSession> {
  const key = sessionKey(serverId, channelId, hostId);
  const existing = await getSession<BlindSession>(key);
  if (existing) return existing;

  const config = await ensureServerConfig(serverId);
  const session: BlindSession = {
    hostId,
    players: [],
    pot: 0,
    seed: crypto.randomUUID(),
    phase: 'lobby',
    currentTurnIndex: 0,
    currentBet: config.minBet,
    minBet: config.minBet,
    respondersNeeded: 0,
  };
  await setSession(key, session);
  return session;
}

// Для поиска сессии в канале по любому hostId
async function findSessionInChannel(serverId: string, channelId: string): Promise<{ session: BlindSession; key: string } | null> {
  const { redis } = await import('../db/redis');
  const pattern = `session:blind:${serverId}:${channelId}:*`;
  let cursor = '0';
  do {
    const [nextCursor, keys] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
    cursor = nextCursor;
    for (const fullKey of keys) {
      const raw = await redis.get(fullKey);
      if (raw) {
        const session = JSON.parse(raw) as BlindSession;
        const key = fullKey.replace('session:', '');
        return { session, key };
      }
    }
  } while (cursor !== '0');
  return null;
}

async function handleBlindJoin(
  interaction: ButtonInteraction, serverId: string, channelId: string, userId: string,
) {
  let found = await findSessionInChannel(serverId, channelId);
  if (!found) {
    const session = await findOrCreateSession(serverId, channelId, userId);
    found = { session, key: sessionKey(serverId, channelId, userId) };
  }

  const { session, key } = found;

  if (session.phase !== 'lobby') {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Игра уже идёт, дождитесь следующего раунда.`, flags: MessageFlags.Ephemeral });
  }

  if (session.players.some(p => p.id === userId)) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.INFO} Вы уже в лобби.`, flags: MessageFlags.Ephemeral });
  }

  session.players.push({ id: userId, card: { suit: 0, rank: 0 }, bet: 0, folded: false });
  await setSession(key, session);

  const names = session.players.map(p => `<@${p.id}>`).join(', ');

  const embed = new EmbedBuilder()
    .setTitle('🃏 Слепая ставка — Лобби')
    .setDescription(
      `Игроки (${session.players.length}): ${names}\n` +
        `Организатор: <@${session.hostId}>\n\n` +
        'Ждём за столом. Организатор жмёт **Старт** — раздаём карты.',
    )
    .setColor(UI_CONFIG.COLORS.BLIND);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('blind:join').setLabel('Войти в лобби').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('blind:start').setLabel('Старт (раздача)').setStyle(ButtonStyle.Primary),
  );

  return interaction.update({ embeds: [embed], components: [row] });
}

async function handleBlindStartGame(
  interaction: ButtonInteraction, serverId: string, channelId: string, userId: string,
) {
  const found = await findSessionInChannel(serverId, channelId);
  if (!found) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Нет активного лобби.`, flags: MessageFlags.Ephemeral });
  }

  const { session, key } = found;

  if (session.hostId !== userId) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Только организатор (<@${session.hostId}>) может запустить игру.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (session.phase !== 'lobby') {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Игра уже идёт.`, flags: MessageFlags.Ephemeral });
  }

  if (session.players.length < 2) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Нужно минимум 2 игрока.`, flags: MessageFlags.Ephemeral });
  }

  // Колода 52 карты (уникальные), тасуем и раздаём по одной каждому
  const deck = createShuffledDeck();
  for (let i = 0; i < session.players.length; i++) {
    const player = session.players[i];
    player.card = deck[i];
    player.bet = session.minBet;
    player.folded = false;

    const profile = await getOrCreateProfile(serverId, player.id);
    if (profile.balance < session.minBet) {
      player.folded = true;
      player.bet = 0;
    } else {
      await adjustBalance({ serverId, userId: player.id, delta: -session.minBet, reason: 'blind_ante' });
      session.pot += session.minBet;
    }
  }

  session.phase = 'betting';
  session.currentBet = session.minBet;

  // Найти первого активного игрока
  let startIdx = 0;
  while (startIdx < session.players.length && session.players[startIdx].folded) {
    startIdx++;
  }
  session.currentTurnIndex = startIdx;
  session.respondersNeeded = countActivePlayers(session);

  await setSession(key, session);

  return renderBettingPhase(interaction, session);
}

function renderBettingPhase(interaction: any, session: BlindSession) {
  const active = countActivePlayers(session);
  if (active <= 1 || session.respondersNeeded <= 0) {
    return revealCards(interaction, session);
  }

  const currentPlayer = session.players[session.currentTurnIndex];
  const needsCall = currentPlayer.bet < session.currentBet;
  const callAmount = session.currentBet - currentPlayer.bet;

  const names = session.players.map(p => {
    const status = p.folded ? '(пас)' : `(ставка: ${p.bet})`;
    return `<@${p.id}> ${status}`;
  }).join('\n');

  const embed = new EmbedBuilder()
    .setTitle('🃏 Слепая ставка — Торги')
    .setDescription(
      `${names}\n\n` +
        `Банк: **${session.pot}**\n` +
        `Текущая ставка: **${session.currentBet}**\n\n` +
        `Ход: <@${currentPlayer.id}>` +
        (needsCall ? ` (доплата **${callAmount}** для колла)` : ''),
    )
    .setColor(UI_CONFIG.COLORS.BLIND);

  const buttons: ButtonBuilder[] = [];

  if (needsCall) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId('blind:call')
        .setLabel(`Уравнять (+${callAmount})`)
        .setStyle(ButtonStyle.Primary),
    );
  } else {
    buttons.push(
      new ButtonBuilder()
        .setCustomId('blind:check')
        .setLabel('Проверить')
        .setStyle(ButtonStyle.Primary),
    );
  }

  buttons.push(
    new ButtonBuilder().setCustomId('blind:raise').setLabel('Поставить ставку').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('blind:fold').setLabel('Сбросить').setStyle(ButtonStyle.Danger),
  );

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);

  return interaction.update({ embeds: [embed], components: [row] });
}

async function advanceTurn(interaction: any, session: BlindSession, key: string) {
  const active = countActivePlayers(session);
  if (active <= 1 || session.respondersNeeded <= 0) {
    await setSession(key, session);
    return revealCards(interaction, session);
  }

  session.currentTurnIndex = getNextActivePlayerIndex(session, session.currentTurnIndex);
  await setSession(key, session);
  return renderBettingPhase(interaction, session);
}

async function handleBlindAction(
  interaction: ButtonInteraction,
  serverId: string,
  channelId: string,
  userId: string,
  action: 'check' | 'call' | 'fold',
) {
  const found = await findSessionInChannel(serverId, channelId);
  if (!found) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Нет активной игры.`, flags: MessageFlags.Ephemeral });
  }

  const { session, key } = found;

  if (session.phase !== 'betting') {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Сейчас не фаза ставок.`, flags: MessageFlags.Ephemeral });
  }

  const currentPlayer = session.players[session.currentTurnIndex];
  if (currentPlayer.id !== userId) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Сейчас не ваш ход.`, flags: MessageFlags.Ephemeral });
  }

  if (action === 'check') {
    if (currentPlayer.bet < session.currentBet) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Нельзя проверить — ваша ставка ниже текущей (${currentPlayer.bet} < ${session.currentBet}). Используйте Уравнять.`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  if (action === 'call') {
    const diff = session.currentBet - currentPlayer.bet;
    if (diff <= 0) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Ваша ставка уже соответствует. Используйте Проверить.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    const profile = await getOrCreateProfile(serverId, userId);
    if (profile.balance < diff) {
      return interaction.reply({
        content: `${UI_CONFIG.EMOJI.ERROR} Недостаточно средств для колла (нужно ${diff}, баланс: ${profile.balance}).`,
        flags: MessageFlags.Ephemeral,
      });
    }
    await adjustBalance({ serverId, userId, delta: -diff, reason: 'blind_call' });
    currentPlayer.bet = session.currentBet;
    session.pot += diff;
  }

  if (action === 'fold') {
    currentPlayer.folded = true;
  }

  session.respondersNeeded--;

  return advanceTurn(interaction, session, key);
}

function handleBlindRaiseModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder()
    .setCustomId('blind:raiseModal')
    .setTitle('Поставить ставку — сумма');

  const input = new TextInputBuilder()
    .setCustomId('raise_amount')
    .setLabel('На сколько повысить ставку?')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(input),
  );

  return interaction.showModal(modal);
}

export async function handleBlindRaiseSubmit(interaction: ModalSubmitInteraction) {
  if (!interaction.guild || !interaction.channelId) return;

  const serverId = interaction.guild.id;
  const channelId = interaction.channelId;
  const userId = interaction.user.id;

  const found = await findSessionInChannel(serverId, channelId);
  if (!found) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Нет активной игры.`, flags: MessageFlags.Ephemeral });
  }

  const { session, key } = found;
  const currentPlayer = session.players[session.currentTurnIndex];
  if (!currentPlayer || currentPlayer.id !== userId) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Сейчас не ваш ход.`, flags: MessageFlags.Ephemeral });
  }

  const raiseRaw = interaction.fields.getTextInputValue('raise_amount');
  const raiseAmount = Number.parseInt(raiseRaw, 10);

  if (Number.isNaN(raiseAmount) || raiseAmount <= 0) {
    return interaction.reply({ content: `${UI_CONFIG.EMOJI.ERROR} Некорректная сумма.`, flags: MessageFlags.Ephemeral });
  }

  // Рейз = доплата до текущей ставки + повышение
  const diff = session.currentBet - currentPlayer.bet;
  const totalCost = diff + raiseAmount;

  const profile = await getOrCreateProfile(serverId, userId);
  if (profile.balance < totalCost) {
    return interaction.reply({
      content: `${UI_CONFIG.EMOJI.ERROR} Недостаточно средств. Нужно ${totalCost} (колл ${diff} + рейз ${raiseAmount}). Баланс: ${profile.balance}.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  await adjustBalance({ serverId, userId, delta: -totalCost, reason: 'blind_raise' });
  currentPlayer.bet = session.currentBet + raiseAmount;
  session.pot += totalCost;
  session.currentBet = currentPlayer.bet;

  // После рейза все остальные активные игроки должны ответить
  session.respondersNeeded = countActivePlayers(session) - 1;

  return advanceTurn(interaction as any, session, key);
}

async function revealCards(interaction: any, session: BlindSession) {
  const activePlayers = session.players.filter(p => !p.folded);
  const lines: string[] = [];

  lines.push('**Вскрытие карт:**\n');
  for (const p of session.players) {
    const c = normalizeCard(p.card);
    const cardStr = c ? cardToShort(c.suit, c.rank) : '?';
    const status = p.folded ? '(сброс)' : `карта: **${cardStr}**`;
    lines.push(`<@${p.id}> — ${status}`);
  }

  let winnerId: string | null = null;
  let bestCard: { suit: number; rank: number } | null = null;

  for (const p of activePlayers) {
    const c = normalizeCard(p.card);
    if (!c) continue;
    if (!bestCard || cardGreater(c, bestCard)) {
      bestCard = c;
      winnerId = p.id;
    }
  }

  if (winnerId && session.pot > 0) {
    const guild = interaction.guild;
    if (guild) {
      const winnerMember = guild.members.cache.get(winnerId);
      const winnerRoleIds: string[] = winnerMember?.roles.cache.map((r: any) => r.id) ?? [];
      const vipMul = await getVipMultiplier(guild.id, winnerRoleIds);
      const config = await getServerConfig(guild.id);
      const payout = calculatePayout(session.pot, vipMul, config?.casinoCommission);
      const { creditAdminCommissionFromPayout } = await import('../services/economy');
      await creditAdminCommissionFromPayout(guild.id, session.pot, config?.casinoCommission);
      await adjustBalance({ serverId: guild.id, userId: winnerId, delta: payout, reason: 'blind_win' });
      await logBet({
        serverId: guild.id, userId: winnerId, gameType: 'blind',
        betAmount: session.minBet, payoutAmount: payout, outcome: 'win', seed: session.seed,
      });
      lines.push(`\n${UI_CONFIG.EMOJI.WIN} Победитель: <@${winnerId}> забирает банк **${payout}**!`);
    } else {
      lines.push(`\n${UI_CONFIG.EMOJI.WIN} Победитель: <@${winnerId}> забирает банк **${session.pot}**!`);
    }
  } else {
    lines.push(`\nНикто не выиграл.`);
  }

  // Удаляем сессию
  const found = await findSessionInChannel(interaction.guild.id, interaction.channelId);
  if (found) await deleteSession(found.key);

  const embed = new EmbedBuilder()
    .setTitle('🃏 Слепая ставка — Результат')
    .setDescription(lines.join('\n'))
    .setColor(UI_CONFIG.COLORS.BLIND);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('blind:join').setLabel('Ещё разок').setStyle(ButtonStyle.Success),
  );

  return interaction.update({ embeds: [embed], components: [row] });
}
