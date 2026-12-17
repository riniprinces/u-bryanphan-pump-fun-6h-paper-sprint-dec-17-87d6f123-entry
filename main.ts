// Early-curve lottery bot for the pump.fun 6-hour paper sprint.
//
// What the dev window teaches: chasing confirmed momentum buys the top (the
// house momentum pilot loses almost everything), while coins bought very
// early, very cheap, and held patiently carry the tail that pays for the
// losers -- a curve that graduates is worth roughly fifteen times its opening
// price. So this bot buys young curves in three tiers and otherwise sits out:
//
//   A. Fair-launch conviction: the creator bought a little but did not snipe
//      (0.01..0.45 SOL), the curve already holds >= 3 SOL of real reserves
//      within ~100 slots of creation, and nobody has sold yet. In the dev
//      window this cohort graduated far more often than average.
//   B. Rocket: >= 20 SOL of real reserves within ~80 slots, a whale buy of
//      >= 8 SOL, still zero sells. Half of these graduated in dev; the rest
//      are cut by the stop. Sized larger because the reserve cap allows it.
//   C. Pacing filler: small early entries taken only while distinct-mint
//      progress lags the clock, so the 20-mint round-trip guardrail is met
//      with margin even in a quiet final window, without bleeding fees on
//      dozens of extra trades once the bar is safe.
//
// Exits are patient: a wide stop, a trailing give-back that only arms after
// the position has doubled, a stagnation cut after ~15 minutes without
// progress, and a faster clock for filler. Five small positions cap drawdown
// far below the 50% guardrail. Deterministic: no clock reads of its own (the
// stream's timestamps pace the filler), no randomness, no network.

import { runBot, type OrderInput } from './vendor/makefun-bot.ts';

// ---- tier A: fair-launch conviction ----
const A_CREATOR_MIN_SOL = 0.01;
const A_CREATOR_MAX_SOL = 0.45;
const A_REAL_MIN_SOL = 3;
const A_AGE_MAX_SLOTS = 100;
const A_SIZE_SOL = 0.3; // still bounded by the 1%-of-reserve order cap
const A_SLIPPAGE_BPS = 3000;

// ---- tier B: whale rocket ----
const B_REAL_MIN_SOL = 20;
const B_AGE_MAX_SLOTS = 80;
const B_MAXBUY_MIN_SOL = 8;
const B_SIZE_SOL = 0.15;
const B_SLIPPAGE_BPS = 5000;

// ---- tier C: guardrail pacing filler ----
const C_REAL_MIN_SOL = 1.5;
const C_AGE_MAX_SLOTS = 250;
const C_SIZE_SOL = 0.05;
const C_SLIPPAGE_BPS = 2000;
const C_MAX_CONCURRENT = 3;
const C_RESERVE_SLOTS = 2; // keep room for A/B unless pacing is desperate
const PACE_BASE = 4; // distinct mints wanted immediately
const PACE_PER_HOUR = 4.2; // ... then this many more per elapsed hour
const PACE_TARGET_MAX = 28;

// ---- exits ----
const STOP_RATIO = 0.72; // A/B: sell when proceeds/cost falls to this
const FILLER_STOP_RATIO = 0.85; // C exits sooner: it is there for the count
const FILLER_HOLD_SLOTS = 1800;
const TRAIL_ARM_RATIO = 2.0; // trailing exit arms after a double
const TRAIL_GIVEBACK = 0.7; // ... and fires at this fraction of peak ratio
const STAG_SLOTS = 4000; // ~15 minutes with no progress: free the slot
const STAG_RATIO = 1.05;
const MAX_HOLD_SLOTS = 60000;
const SELL_SLIPPAGE_BPS = 6000; // exits must fill
const MIN_BUY_SOL = 0.011; // guardrail round trips need >= 0.01 SOL buys

const LAMPORTS = 1_000_000_000;

type Tier = 'A' | 'B' | 'C';

interface CurveWatch {
  firstSlot: number;
  creator: string | null;
  creatorBuySol: number;
  maxBuySol: number;
  sells: number;
  entered: boolean;
  complete: boolean;
}

interface PositionWatch {
  tier: Tier;
  entrySlot: number;
  peakRatio: number;
  sellSent: boolean;
}

const watch = new Map<string, CurveWatch>();
const positions = new Map<string, PositionWatch>();
const pendingTier = new Map<string, Tier>();
const boughtMints = new Set<string>();
let firstTimestamp = -1;
let latestTimestamp = -1;

function watchFor(mint: string, slot: number): CurveWatch {
  let w = watch.get(mint);
  if (w === undefined) {
    w = {
      firstSlot: slot,
      creator: null,
      creatorBuySol: 0,
      maxBuySol: 0,
      sells: 0,
      entered: false,
      complete: false,
    };
    watch.set(mint, w);
  }
  return w;
}

function elapsedHours(): number {
  if (firstTimestamp < 0 || latestTimestamp < 0) return 0;
  return Math.max(0, (latestTimestamp - firstTimestamp) / 3600);
}

/** Distinct mints the pacing filler should have banked by now. */
function paceTarget(): number {
  return Math.min(PACE_TARGET_MAX, PACE_BASE + PACE_PER_HOUR * elapsedHours());
}

await runBot({
  onBatch(state, batch) {
    const orders: OrderInput[] = [];
    const slot = batch.slot;
    const touched = new Set<string>();

    // Fills open and close our position records; buys bank distinct mints.
    for (const fill of batch.fills) {
      if (fill.status !== 'filled') {
        pendingTier.delete(fill.client_id);
        continue;
      }
      if (fill.side === 'buy') {
        if (Number(fill.quote_lamports) >= 0.01 * LAMPORTS) boughtMints.add(fill.mint);
        if (!positions.has(fill.mint)) {
          positions.set(fill.mint, {
            tier: pendingTier.get(fill.client_id) ?? 'C',
            entrySlot: fill.slot,
            peakRatio: 0,
            sellSent: false,
          });
        }
        pendingTier.delete(fill.client_id);
      } else {
        positions.delete(fill.mint);
      }
    }

    // Events maintain the per-curve facts the tiers judge on.
    for (const e of batch.events) {
      const ts = Number(e.timestamp);
      if (Number.isFinite(ts) && ts > 0) {
        if (firstTimestamp < 0) firstTimestamp = ts;
        if (ts > latestTimestamp) latestTimestamp = ts;
      }
      const w = watchFor(e.mint, e.slot);
      if (e.event === 'CreateEvent') {
        w.creator = e.creator;
        w.firstSlot = e.slot;
      } else if (e.event === 'CompleteEvent') {
        w.complete = true;
      } else {
        const sol = Number(e.quote_amount) / LAMPORTS;
        if (e.is_buy) {
          if (sol > w.maxBuySol) w.maxBuySol = sol;
          if (w.creator !== null && e.user === w.creator) w.creatorBuySol += sol;
        } else {
          w.sells += 1;
        }
        touched.add(e.mint);
      }
    }

    const txFeeSol = Number(state.txFeeLamports()) / LAMPORTS;
    const orderCap = state.hello.caps.max_orders_per_batch;

    // ---- exits: judge every held position on its latest reserves ----
    for (const [mint, holding] of state.positions) {
      const curve = state.curves.get(mint);
      let meta = positions.get(mint);
      if (meta === undefined) {
        meta = { tier: 'C', entrySlot: slot, peakRatio: 0, sellSent: false };
        positions.set(mint, meta);
      }
      if (meta.sellSent || curve === undefined || curve.complete) continue;
      const tokens = Number(holding.token_amount);
      const costSol = Number(holding.cost_lamports) / LAMPORTS;
      const vqSol = Number(curve.virtual_quote_reserves) / LAMPORTS;
      const vt = Number(curve.virtual_token_reserves);
      if (tokens <= 0 || costSol <= 0 || vt <= 0) continue;
      // Constant-product proceeds estimate, net of the ~1.25% curve fees.
      const proceedsSol = ((vqSol * tokens) / (vt + tokens)) * 0.9875 - txFeeSol;
      const ratio = proceedsSol / costSol;
      if (ratio > meta.peakRatio) meta.peakRatio = ratio;
      const heldSlots = slot - meta.entrySlot;
      const stop = meta.tier === 'C' ? FILLER_STOP_RATIO : STOP_RATIO;
      const shouldSell =
        ratio <= stop ||
        (meta.peakRatio >= TRAIL_ARM_RATIO && ratio <= meta.peakRatio * TRAIL_GIVEBACK) ||
        (meta.tier === 'C' && heldSlots >= FILLER_HOLD_SLOTS) ||
        (meta.tier !== 'C' && heldSlots >= STAG_SLOTS && ratio < STAG_RATIO) ||
        heldSlots >= MAX_HOLD_SLOTS;
      if (shouldSell && orders.length < orderCap) {
        orders.push({
          side: 'sell',
          mint,
          token_amount: holding.token_amount,
          max_slippage_bps: SELL_SLIPPAGE_BPS,
        });
        meta.sellSent = true;
      }
    }

    // ---- entries: tiers A and B whenever they appear, C only on pace ----
    let freeSlots = state.hello.caps.max_open_positions - state.committedPositionCount();
    let freeCashSol = Number(state.freeCashLamports()) / LAMPORTS;
    let pendingBuys = 0;
    const pendingBuyMints = new Set<string>();
    for (const p of state.pending.values()) {
      if (p.order.side === 'buy') {
        pendingBuys += 1;
        pendingBuyMints.add(p.order.mint);
      }
    }
    let fillerOpen = 0;
    for (const meta of positions.values()) if (meta.tier === 'C') fillerOpen += 1;
    const hours = elapsedHours();
    const desperate = hours > 4.5 && boughtMints.size < 24;

    interface Entry {
      mint: string;
      tier: Tier;
      sizeSol: number;
      slippageBps: number;
      rank: number;
    }
    const entries: Entry[] = [];
    for (const mint of touched) {
      if (state.positions.has(mint) || pendingBuyMints.has(mint)) continue;
      const w = watch.get(mint);
      const curve = state.curves.get(mint);
      if (w === undefined || curve === undefined || curve.complete || w.complete) continue;
      if (w.entered) continue;
      const age = slot - w.firstSlot;
      const realSol = Number(curve.real_quote_reserves) / LAMPORTS;
      const capSol = Number(state.maxBuyLamports(mint)) / LAMPORTS;
      let tier: Tier | null = null;
      let sizeSol = 0;
      let slippageBps = 0;
      let rank = 0;
      if (
        w.creatorBuySol >= A_CREATOR_MIN_SOL &&
        w.creatorBuySol <= A_CREATOR_MAX_SOL &&
        realSol >= A_REAL_MIN_SOL &&
        age <= A_AGE_MAX_SLOTS &&
        w.sells === 0
      ) {
        tier = 'A';
        sizeSol = Math.min(A_SIZE_SOL, capSol * 0.98);
        slippageBps = A_SLIPPAGE_BPS;
        rank = 2;
      } else if (
        realSol >= B_REAL_MIN_SOL &&
        age <= B_AGE_MAX_SLOTS &&
        w.sells === 0 &&
        w.maxBuySol >= B_MAXBUY_MIN_SOL
      ) {
        tier = 'B';
        sizeSol = Math.min(B_SIZE_SOL, capSol * 0.98);
        slippageBps = B_SLIPPAGE_BPS;
        rank = 3;
      } else if (
        boughtMints.size + pendingBuys < paceTarget() &&
        fillerOpen < C_MAX_CONCURRENT &&
        realSol >= (desperate ? 1 : C_REAL_MIN_SOL) &&
        age <= (desperate ? 2000 : C_AGE_MAX_SLOTS) &&
        w.sells <= (desperate ? 3 : 0)
      ) {
        tier = 'C';
        sizeSol = Math.min(C_SIZE_SOL, capSol * 0.98);
        slippageBps = C_SLIPPAGE_BPS;
        rank = 1;
      }
      if (tier === null || sizeSol < MIN_BUY_SOL) continue;
      if (tier === 'C' && !desperate && freeSlots < C_RESERVE_SLOTS) continue;
      entries.push({ mint, tier, sizeSol, slippageBps, rank });
    }
    // Conviction first when slots are scarce; filler never starves A/B.
    entries.sort((a, b) => b.rank - a.rank);
    for (const entry of entries) {
      if (freeSlots <= 0 || orders.length >= orderCap) break;
      if (entry.tier === 'C' && fillerOpen >= C_MAX_CONCURRENT) continue;
      if (freeCashSol < entry.sizeSol + txFeeSol) continue;
      const clientId = state.clientId();
      orders.push({
        side: 'buy',
        client_id: clientId,
        mint: entry.mint,
        quote_lamports: BigInt(Math.floor(entry.sizeSol * LAMPORTS)),
        max_slippage_bps: entry.slippageBps,
      });
      pendingTier.set(clientId, entry.tier);
      const w = watch.get(entry.mint);
      if (w !== undefined) w.entered = true;
      if (entry.tier === 'C') fillerOpen += 1;
      freeCashSol -= entry.sizeSol + txFeeSol;
      freeSlots -= 1;
    }
    return orders;
  },
});
