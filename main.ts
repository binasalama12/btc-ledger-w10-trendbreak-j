// TrendBreak-J — a confirmed-breakout follower for the BTC Ledger game.
//
// Idea in plain language:
//   A breakout on its own is cheap talk: in flat, sideways tape most
//   "new highs" are head fakes that fade within a candle or two. So this
//   bot asks for two extra pieces of evidence before it spends anything.
//
//   1. Regime: the asset must already be in an established uptrend,
//      measured as a trailing 96-step return above +3%. Breakouts that
//      happen inside an uptrend are the ones that tend to follow through;
//      breakouts in a sideways market are ignored entirely.
//   2. Confirmation: the bot never buys the breakout candle itself.
//      It remembers that candle's close and only buys on the NEXT candle
//      of the same asset, and only if that candle also closes higher.
//      If the next candle cannot close above the breakout close, the
//      setup is forgotten — no chasing, no second chances for it.
//
//   Once in, the position is left alone unless it proves the trade wrong
//   or simply takes too long: a trailing stop 2% below the best close
//   seen since entry, or a hard time stop after 64 steps held.
//
//   On top of that sits a blunt account-level guard: if mirrored equity
//   falls more than 2.6% below its peak, everything is sold and the bot
//   never trades again. One bad regime should not be allowed to compound.
//
// Sizing is a single fixed entry of 35% of total equity per confirmed
// setup, one position per asset at a time, no pyramiding.

import { createInterface } from "node:readline";

// ---- Strategy parameters (the whole design, in one place) ----
const LOOKBACK = 96; // candles used for the high, and for the trend return
const BREAKOUT_MARGIN = 0.002; // close must clear the old high by 0.2%
const TREND_MIN_RETURN = 0.03; // trailing 96-step return must exceed +3%
const ENTRY_PCT = 35; // percent of total equity spent on a confirmed entry
const TRAILING_STOP = 0.02; // sell if close falls 2% under the best close
const MAX_HOLD_STEPS = 64; // sell everything after this many steps held
const GUARD_DRAWDOWN = 0.026; // equity 2.6% under its peak -> sell all, stop

// ---- Ledger constants (mirrored exactly from the game rules) ----
const ONE = 1_000_000_000_000n; // starting BTC balance, in pBTC
const UNIT = 1_000_000_000_000n; // quantities are counted in 10^-12 units
const FEE_NUM = 9970n; // 0.3% fee: keep 9970 / 10000 of every fill
const FEE_DEN = 10000n;

// Marked value of a quantity at a price, floored the way the ledger does it.
function valueOf(qty: bigint, price: bigint): bigint {
  return (qty * price) / UNIT;
}

interface PendingBuy {
  kind: "buy";
  spend: bigint;
  step: number;
}

interface PendingSell {
  kind: "sell";
  qty: bigint;
  step: number;
}

type Pending = PendingBuy | PendingSell;

interface AssetState {
  closes: number[]; // every close seen, as a plain number, for the strategy
  mark: bigint; // latest close, for valuing the position
  qty: bigint; // quantity currently held
  pending: Pending | null; // at most one open order per asset
  breakoutClose: number | null; // close of an unconfirmed breakout candle
  entryStep: number; // step at which the current position filled (-1: none)
  bestClose: number; // highest close since entry, for the trailing stop
}

function newAsset(): AssetState {
  return {
    closes: [],
    mark: 0n,
    qty: 0n,
    pending: null,
    breakoutClose: null,
    entryStep: -1,
    bestClose: 0,
  };
}

// ---- Mirrored account ----
let balance: bigint = ONE;
const assets = new Map<string, AssetState>();

// Step counting: distinct timestamps in arrival order, first one is step 0.
let currentT: number | null = null;
let currentStep = -1;

// Account guard state.
let peakEquity: bigint = ONE;
let stopped = false; // true once the guard has fired: sell all, never buy again

function assetFor(name: string): AssetState {
  let a = assets.get(name);
  if (!a) {
    a = newAsset();
    assets.set(name, a);
  }
  return a;
}

// Total equity: cash plus every position marked at its latest close.
function equity(): bigint {
  let total = balance;
  for (const a of assets.values()) {
    if (a.qty > 0n && a.mark > 0n) total += valueOf(a.qty, a.mark);
  }
  return total;
}

// BTC already committed to buy orders that have not filled yet.
function reservedSpends(except?: AssetState): bigint {
  let total = 0n;
  for (const a of assets.values()) {
    if (a !== except && a.pending && a.pending.kind === "buy") {
      total += a.pending.spend;
    }
  }
  return total;
}

// Settle this asset's pending order against the candle that just arrived.
// Fills happen at this candle's open, and only if this is exactly the step
// after the order was placed; a bigger gap means the order lapsed.
function settle(a: AssetState, open: bigint, closeNow: number): void {
  const p = a.pending;
  if (!p) return;
  a.pending = null;
  if (currentStep !== p.step + 1) return; // lapsed, nothing happens

  if (p.kind === "buy") {
    const afterFee = (p.spend * FEE_NUM) / FEE_DEN;
    const bought = (afterFee * UNIT) / open;
    balance -= p.spend;
    a.qty += bought;
    if (bought > 0n) {
      a.entryStep = currentStep;
      a.bestClose = closeNow;
    }
  } else {
    const sold = p.qty < a.qty ? p.qty : a.qty;
    if (sold > 0n) {
      const gross = valueOf(sold, open);
      balance += (gross * FEE_NUM) / FEE_DEN;
      a.qty -= sold;
    }
    if (a.qty === 0n) {
      a.entryStep = -1;
      a.bestClose = 0;
    }
  }
}

// Place a buy for pct% of current equity. Returns false if the ledger
// would reject it (spend beyond the unreserved cash balance).
function placeBuy(a: AssetState, pct: number): boolean {
  const total = equity();
  const spend = (total * BigInt(pct)) / 100n;
  if (spend <= 0n) return false;
  if (spend > balance - reservedSpends(a)) return false;
  a.pending = { kind: "buy", spend, step: currentStep };
  return true;
}

// Place a sell for pct% of current equity, valued at the latest close.
// Asking for at least the whole position sells the whole position.
function placeSell(a: AssetState, pct: number): boolean {
  if (a.qty <= 0n || a.mark <= 0n) return false;
  const total = equity();
  const amount = (((total * BigInt(pct)) / 100n) * UNIT) / a.mark;
  if (amount <= 0n) return false;
  const qty = amount >= a.qty ? a.qty : amount;
  a.pending = { kind: "sell", qty, step: currentStep };
  return true;
}

type Decision = { action: "hold" } | { action: "buy" | "sell"; pct: number };

const HOLD: Decision = { action: "hold" };

function decide(assetName: string, t: number, open: bigint, close: bigint): Decision {
  // Advance the step counter when a new timestamp shows up.
  if (currentT === null || t !== currentT) {
    currentT = t;
    currentStep += 1;
  }

  const a = assetFor(assetName);
  const closeNum = Number(close);

  // Money first: settle any order placed on the previous step, then mark
  // this asset at the close that just printed.
  settle(a, open, closeNum);
  a.mark = close;

  // Keep the trailing stop's reference honest while we hold.
  if (a.qty > 0n && closeNum > a.bestClose) a.bestClose = closeNum;

  // Account guard, checked on the freshly marked equity. Once it fires it
  // never un-fires: the rest of the run is just getting flat.
  const eq = equity();
  if (eq > peakEquity) peakEquity = eq;
  if (!stopped && peakEquity > 0n) {
    const drop = Number(peakEquity - eq) / Number(peakEquity);
    if (drop > GUARD_DRAWDOWN) stopped = true;
  }

  // The candle is now part of history, whatever we decide below. The
  // breakout test itself works on the closes BEFORE this one, so keep a
  // handle on how many there were when this line arrived.
  const historyLength = a.closes.length;
  a.closes.push(closeNum);

  // While an order is waiting to fill, this asset gets no new decisions.
  if (a.pending) return HOLD;

  // Guard mode (and its aftermath): sell any position, never open one.
  if (stopped) {
    a.breakoutClose = null;
    if (a.qty > 0n && placeSell(a, 100)) return { action: "sell", pct: 100 };
    return HOLD;
  }

  // ---- Exits for an open position ----
  if (a.qty > 0n) {
    const trailedDown =
      a.bestClose > 0 && closeNum <= a.bestClose * (1 - TRAILING_STOP);
    const heldTooLong =
      a.entryStep >= 0 && currentStep - a.entryStep >= MAX_HOLD_STEPS;
    if (trailedDown || heldTooLong) {
      if (placeSell(a, 100)) return { action: "sell", pct: 100 };
    }
    return HOLD; // one position per asset: no adding, no second entry
  }

  // ---- Confirmation of a previous breakout ----
  // This check must run before looking for a fresh breakout: the pending
  // setup belongs to the previous candle, and this candle either confirms
  // it (close above the breakout close) or kills it.
  if (a.breakoutClose !== null) {
    const breakoutClose = a.breakoutClose;
    a.breakoutClose = null; // consumed either way — no second chances
    if (closeNum > breakoutClose) {
      if (placeBuy(a, ENTRY_PCT)) return { action: "buy", pct: ENTRY_PCT };
      return HOLD;
    }
    // Not confirmed: fall through, this candle may itself be a breakout.
  }

  // ---- Breakout detection on the previous LOOKBACK closes ----
  if (historyLength >= LOOKBACK) {
    const window = a.closes.slice(historyLength - LOOKBACK, historyLength);

    let highest = 0;
    for (const c of window) if (c > highest) highest = c;

    // Trailing return over the same span: where the asset stood LOOKBACK
    // steps ago (the first close of the window) versus this close.
    const ref = window[0];
    const trailingReturn = ref > 0 ? closeNum / ref - 1 : 0;

    const clearsHigh = closeNum > highest * (1 + BREAKOUT_MARGIN);
    if (clearsHigh && trailingReturn > TREND_MIN_RETURN) {
      // Do NOT buy here. Just remember the close; the next candle of this
      // asset has to close above it before any money moves.
      a.breakoutClose = closeNum;
    }
  }

  return HOLD;
}

// ---- Line protocol: one JSON candle in, one JSON decision out ----
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", (line) => {
  const text = line.trim();
  if (text.length === 0) return;
  let msg: {
    asset: string;
    t: number;
    open: string;
    close: string;
  };
  try {
    msg = JSON.parse(text);
  } catch {
    process.stdout.write(JSON.stringify(HOLD) + "\n");
    return;
  }
  const decision = decide(
    msg.asset,
    msg.t,
    BigInt(msg.open),
    BigInt(msg.close),
  );
  process.stdout.write(JSON.stringify(decision) + "\n");
});
