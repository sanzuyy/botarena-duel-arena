// Built-in BotArena bots. The bot interface:
//   createBot({ id, name, blurb, bidForOrder })
//   bidForOrder(visibleState) -> integer bid, or null to pass.
// visibleState = { seed, leg, seat, order: {index, size, ceiling, cost},
//                  capacityLeft, ordersLeft, score, opponentScore }
// A bid is valid only above cost (3 per unit), at or below the ceiling,
// and while the bot still has enough capacity. Every bot here is
// deterministic: same visible state, same bid, every time.

import { seededRandom } from './duel-engine.js';

export function createBot({ id, name, blurb, bidForOrder }) {
  return { id, name, blurb, bidForOrder };
}

const clampBid = (bid, order) => Math.max(order.cost + 1, Math.min(order.ceiling, Math.round(bid)));
const canAfford = (state) => state.capacityLeft >= state.order.size && state.order.ceiling > state.order.cost;

// Sprint: bids the minimum to win volume; saves its last capacity for small orders.
const sprint = createBot({
  id: 'sprint', name: 'Sprint',
  blurb: 'Bids cost+1 to win volume; skips big orders when capacity runs low.',
  bidForOrder(state) {
    if (!canAfford(state)) return null;
    if (state.capacityLeft <= 6 && state.order.size >= 4 && state.ordersLeft > 4) return null;
    return state.order.cost + 1;
  },
});

// Marge: bids for margin, about 85% of the ceiling, only on profitable orders.
const marge = createBot({
  id: 'marge', name: 'Marge',
  blurb: 'Bids near 85% of the ceiling and passes when the margin is thin.',
  bidForOrder(state) {
    if (!canAfford(state)) return null;
    const bid = clampBid(state.order.ceiling * 0.85, state.order);
    if (bid - state.order.cost < 4 && state.ordersLeft > 5) return null;
    return bid;
  },
});

// Taktik: adapts its margin to remaining capacity versus orders left.
function taktikBid(state, aggression) {
  if (!canAfford(state)) return null;
  const pressure = state.capacityLeft / Math.max(1, state.ordersLeft); // units per order left
  const behind = state.score < state.opponentScore;
  let frac = 0.92 - pressure * 0.35 * aggression; // lots of capacity -> bid lower
  if (behind) frac -= 0.08;
  if (state.ordersLeft <= 3 && state.capacityLeft >= state.order.size) frac = 0.4; // spend it or lose it
  const bid = clampBid(state.order.ceiling * frac, state.order);
  if (pressure < 0.35 && state.order.size >= 4 && state.ordersLeft > 6) return null; // hoard for small orders
  return bid;
}

const taktik = createBot({
  id: 'taktik', name: 'Taktik',
  blurb: 'Adapts its margin to remaining capacity and orders left.',
  bidForOrder: (state) => taktikBid(state, 1),
});

// Taktik v2: same idea, retuned after arena testing — v1 bid too low and
// left profit on the table, so v2 discounts less for spare capacity and
// keeps more margin per win. The version-comparison demo pair.
const taktikV2 = createBot({
  id: 'taktik-v2', name: 'Taktik v2',
  blurb: 'Taktik retuned: keeps more margin instead of chasing every order.',
  bidForOrder: (state) => taktikBid(state, 0.45),
});

// Zufall-fix: seeded pseudo-random bids, reproducible from the visible state.
const zufall = createBot({
  id: 'zufall-fix', name: 'Zufall-fix',
  blurb: 'Seeded pseudo-random bid between cost+1 and the ceiling.',
  bidForOrder(state) {
    if (!canAfford(state)) return null;
    const rnd = seededRandom(state.seed * 100000 + state.leg * 1000 + state.order.index * 10 + state.seat);
    if (rnd() < 0.15) return null;
    const span = state.order.ceiling - state.order.cost;
    return state.order.cost + 1 + Math.floor(rnd() * span);
  },
});

// Kapitän: patient value hunter; only bids when profit per unit is high.
const kapitan = createBot({
  id: 'kapitan', name: 'Kapitän',
  blurb: 'Patient: bids mid-ceiling only when profit per capacity unit is high.',
  bidForOrder(state) {
    if (!canAfford(state)) return null;
    const bid = clampBid(state.order.ceiling * 0.62, state.order);
    const perUnit = (bid - state.order.cost) / state.order.size;
    if (perUnit < 1.6 && state.ordersLeft > 4) return null;
    return bid;
  },
});

export const BOTS = [sprint, marge, taktik, taktikV2, zufall, kapitan];
export const botById = (id) => BOTS.find((bot) => bot.id === id) || BOTS[0];
