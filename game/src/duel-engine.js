// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A duel is 30 orders played twice with the seats swapped. Same seed + same
// two bots always produce exactly the same duel log (and the same log hash).

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// mulberry32: tiny seeded PRNG, identical in every browser.
export function seededRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 delivery orders of a seed: size 1-5 capacity units, ceiling 8-28.
export function ordersForSeed(seed) {
  const rnd = seededRandom(seed * 2654435761);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rnd() * 5);
    let ceiling = 8 + Math.floor(rnd() * 21); // 8..28
    const cost = size * COST_PER_UNIT;
    if (ceiling <= cost) ceiling = Math.min(28, cost + 1 + Math.floor(rnd() * 4));
    orders.push({ index: i, size, ceiling, cost });
  }
  return orders;
}

// Why a bid cannot win, or null when it is valid.
export function bidProblem(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return 'passed';
  if (!Number.isInteger(bid)) return 'not an integer bid';
  if (capacityLeft < order.size) return 'not enough capacity left';
  if (bid <= order.cost) return 'bid not above cost ' + order.cost;
  if (bid > order.ceiling) return 'bid above ceiling ' + order.ceiling;
  return null;
}

// One leg: seat0Bot bids from seat 0 (wins ties), seat1Bot from seat 1.
// A bot is { id, name, bidForOrder(visibleState) -> integer bid | null }.
export function playLeg(seed, leg, seat0Bot, seat1Bot) {
  const orders = ordersForSeed(seed);
  const bots = [seat0Bot, seat1Bot];
  const capacity = [START_CAPACITY, START_CAPACITY];
  const score = [0, 0];
  const rows = [];
  for (const order of orders) {
    const bids = bots.map((bot, seat) => bot.bidForOrder({
      seed, leg, seat,
      order: { index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost },
      capacityLeft: capacity[seat],
      ordersLeft: ORDERS_PER_LEG - order.index,
      score: score[seat],
      opponentScore: score[1 - seat],
    }));
    const problems = bids.map((bid, seat) => bidProblem(bid, order, capacity[seat]));
    let winner = -1;
    let reason;
    const valid = [0, 1].filter((seat) => problems[seat] === null);
    if (valid.length === 0) {
      reason = 'no valid bid (' + bots[0].name + ' ' + problems[0] + ', ' + bots[1].name + ' ' + problems[1] + ')';
    } else if (valid.length === 1) {
      winner = valid[0];
      reason = bots[winner].name + ' wins: only valid bid (' + bots[1 - winner].name + ' ' + problems[1 - winner] + ')';
    } else if (bids[0] === bids[1]) {
      winner = 0;
      reason = 'equal bids ' + bids[0] + ': seat priority gives it to ' + bots[0].name;
    } else {
      winner = bids[0] < bids[1] ? 0 : 1;
      reason = bots[winner].name + ' wins: lower bid ' + bids[winner] + ' vs ' + bids[1 - winner];
    }
    let profit = 0;
    if (winner >= 0) {
      profit = bids[winner] - order.cost;
      capacity[winner] -= order.size;
      score[winner] += profit;
    }
    rows.push({
      leg, index: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
      bids: [bids[0] ?? null, bids[1] ?? null], problems, winner, profit, reason,
      capacityAfter: [capacity[0], capacity[1]], scoreAfter: [score[0], score[1]],
    });
  }
  return { leg, seatBots: [seat0Bot.id, seat1Bot.id], rows, score: [score[0], score[1]] };
}

// A full duel: the same order sequence twice, seats swapped. Higher total wins.
export function playDuel(seed, botA, botB) {
  const leg1 = playLeg(seed, 1, botA, botB);
  const leg2 = playLeg(seed, 2, botB, botA);
  const totalA = leg1.score[0] + leg2.score[1];
  const totalB = leg1.score[1] + leg2.score[0];
  const log = {
    game: 'botarena', version: 1, seed,
    botA: botA.id, botB: botB.id,
    legs: [leg1, leg2],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? null : (totalA > totalB ? botA.id : botB.id),
  };
  log.hash = duelLogHash(log);
  return log;
}

// Short stable hash of a duel log (FNV-1a over its canonical JSON).
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// JSON export / import of a full duel log (developer page).
export function exportDuelLogJSON(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJSON(text) {
  const log = JSON.parse(text);
  if (!log || log.game !== 'botarena' || !Array.isArray(log.legs) || log.legs.length !== 2) {
    throw new Error('not a BotArena duel log');
  }
  const recomputed = duelLogHash(log);
  if (log.hash && log.hash !== recomputed) {
    throw new Error('log hash mismatch: file says ' + log.hash + ', content hashes to ' + recomputed);
  }
  log.hash = recomputed;
  return log;
}
