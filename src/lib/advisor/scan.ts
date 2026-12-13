import { contractBySymbol, yearsToExpiry } from "./contracts.ts";
import type { Candle, Levels } from "./indicators.ts";
import {
  blackScholes,
  entryCashflow,
  expiryPayoff,
  impliedVol,
  normCdf,
  NSE_CHARGE_ESTIMATE,
  roundTripCharges,
  type ChargeSchedule,
  type Leg,
  type Right,
  type Side,
} from "./math.ts";
import { fitsBudget, type RiskAssessment } from "./risk.ts";

export type ChainRow = {
  strike: number;
  callBid: number | null;
  callAsk: number | null;
  putBid: number | null;
  putAsk: number | null;
  callOi: number | null;
  putOi: number | null;
  callIv: number | null;
  putIv: number | null;
  callDelta: number | null;
  putDelta: number | null;
  callGamma: number | null;
  putGamma: number | null;
  callTheta: number | null;
  putTheta: number | null;
  callVega: number | null;
  putVega: number | null;
  lotSize: number | null;
};

export type ChainBook = {
  underlying: "NIFTY" | "BANKNIFTY";
  expiry: string;
  spot: number;
  spotAt: string | null;
  retrievedAt: string | null;
  source: "indmoney-readonly" | "manual" | "model";
  pcr: number | null;
  rows: ChainRow[];
  stale: boolean;
  lotSize: number;
};

export type Scenario = {
  label: string;
  underlying: number;
  package: number | null;
  pnl: number | null;
  note: string;
};

export type AdviceStatus =
  | "RESEARCH_CANDIDATE"
  | "VALIDATED_ADVISORY_SETUP"
  | "WATCHLIST"
  | "INVALIDATED"
  | "NO_TRADE";

export type AdviceGrade = "A" | "B" | "C" | "D" | null;

export type AdviceReport = {
  id: string;
  status: AdviceStatus;
  generatedAt: string;
  marketDataAt: string | null;
  underlying: string;
  instrument: string;
  expiry: string;
  strategy: string;
  direction: string;
  legs: Leg[];
  lotSize: number;
  lots: number;
  entryText: string;
  stopPlan: string;
  targets: string[];
  capitalRequired: number;
  maxLoss: number;
  maxProfit: number | null;
  breakevens: number[];
  rewardRisk: number | null;
  pop: number | null;
  edge: number | null;
  rupeeDelta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
  greekSource: string;
  ivText: string;
  liquidity: string;
  spreadText: string;
  charges: number;
  support: string;
  resistance: string;
  rationale: string;
  probabilityNote: string;
  confidence: "low" | "insufficient";
  grade: AdviceGrade;
  assumptions: string[];
  invalidation: string[];
  sources: string[];
  blockers: string[];
  scenarios: Scenario[];
  curve: { spot: number; pnl: number }[];
  banner: "ADVISORY ONLY — USER MUST VERIFY AND EXECUTE MANUALLY";
};

const BANNER = "ADVISORY ONLY — USER MUST VERIFY AND EXECUTE MANUALLY" as const;

export type ScanInput = {
  book: ChainBook | null;
  risk: RiskAssessment;
  levels: Levels | null;
  now?: Date;
  schedule?: ChargeSchedule;
  rate?: number;
  dividend?: number;
  paperDays: number;
};

function finite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function quote(bid: number | null, ask: number | null): { bid: number; ask: number } | null {
  if (!finite(bid) || !finite(ask) || ask <= 0 || bid < 0 || ask < bid) return null;
  return { bid, ask };
}

function tight(bid: number, ask: number): boolean {
  const mid = (bid + ask) / 2;
  if (mid <= 0) return false;
  return (ask - bid) / mid <= 0.03 || ask - bid <= 0.5;
}

function legFrom(
  row: ChainRow,
  right: Right,
  side: Side,
  lots: number,
  source: Leg["premiumSource"],
): Leg | null {
  const bid = right === "call" ? row.callBid : row.putBid;
  const ask = right === "call" ? row.callAsk : row.putAsk;
  const q = quote(bid, ask);
  if (!q) return null;
  const premium = side === "long" ? q.ask : q.bid;
  const ivRaw = right === "call" ? row.callIv : row.putIv;
  return {
    right,
    side,
    strike: row.strike,
    lots,
    premium,
    bid: q.bid,
    ask: q.ask,
    iv: finite(ivRaw) ? ivRaw / (ivRaw > 3 ? 100 : 1) : null,
    delta: right === "call" ? row.callDelta : row.putDelta,
    gamma: right === "call" ? row.callGamma : row.putGamma,
    theta: right === "call" ? row.callTheta : row.putTheta,
    vega: right === "call" ? row.callVega : row.putVega,
    greekSource: finite(right === "call" ? row.callDelta : row.putDelta) ? "chain" : "none",
    premiumSource: source,
  };
}

function withSolvedIv(leg: Leg, spot: number, expiry: string, rate: number, dividend: number, now: Date): Leg {
  if (leg.iv != null && leg.iv > 0) return leg;
  const years = yearsToExpiry(expiry, now);
  const solved = impliedVol({
    spot,
    strike: leg.strike,
    rate,
    dividend,
    years,
    right: leg.right,
    price: leg.premium,
  });
  return solved ? { ...leg, iv: solved } : leg;
}

function binarySketch(
  spot: number,
  expiry: string,
  now: Date,
  rate: number,
  dividend: number,
  vol: number,
  breakevens: number[],
  maxProfit: number,
  maxLoss: number,
  bullish: boolean,
): { pop: number | null; edge: number | null } {
  const years = yearsToExpiry(expiry, now);
  if (!(vol > 0) || years <= 0 || !(maxLoss > 0)) return { pop: null, edge: null };
  const above = (strike: number) => {
    const d2 = (Math.log(spot / strike) + (rate - dividend - 0.5 * vol * vol) * years) / (vol * Math.sqrt(years));
    return normCdf(d2);
  };
  let pop: number;
  if (breakevens.length >= 2) {
    const low = Math.min(...breakevens);
    const high = Math.max(...breakevens);
    pop = Math.min(1, Math.max(0, above(low) - above(high)));
  } else if (breakevens.length === 1 && breakevens[0] != null) {
    const chanceAbove = above(breakevens[0]);
    pop = bullish ? chanceAbove : 1 - chanceAbove;
  } else {
    return { pop: null, edge: null };
  }
  return { pop, edge: pop * maxProfit - (1 - pop) * maxLoss };
}

function fillModelGreeks(leg: Leg, spot: number, expiry: string, rate: number, dividend: number, now: Date): Leg {
  if (leg.greekSource === "chain" && finite(leg.delta)) return leg;
  const years = yearsToExpiry(expiry, now);
  const vol = leg.iv && leg.iv > 0 ? leg.iv : 0.16;
  const model = blackScholes({
    spot,
    strike: leg.strike,
    rate,
    dividend,
    vol,
    years,
    right: leg.right,
  });
  if (!model) return leg;
  return {
    ...leg,
    delta: model.delta,
    gamma: model.gamma,
    theta: model.theta,
    vega: model.vega,
    greekSource: "model",
    iv: leg.iv ?? vol,
  };
}

function describe(legs: Leg[]): { strategy: string; direction: string } {
  if (legs.length === 1) {
    const leg = legs[0];
    if (!leg) return { strategy: "Unknown", direction: "None" };
    if (leg.side === "long" && leg.right === "call") return { strategy: "Long call", direction: "Bullish" };
    if (leg.side === "long" && leg.right === "put") return { strategy: "Long put", direction: "Bearish" };
    return { strategy: "Single leg", direction: "Undefined" };
  }
  if (legs.length === 2 && legs.every((leg) => leg.right === "call")) {
    const long = legs.find((leg) => leg.side === "long");
    const short = legs.find((leg) => leg.side === "short");
    if (long && short && long.strike < short.strike) return { strategy: "Bull call debit spread", direction: "Bullish, defined risk" };
    if (long && short && long.strike > short.strike) return { strategy: "Bear call credit spread", direction: "Bearish or neutral, defined risk" };
  }
  if (legs.length === 2 && legs.every((leg) => leg.right === "put")) {
    const long = legs.find((leg) => leg.side === "long");
    const short = legs.find((leg) => leg.side === "short");
    if (long && short && long.strike > short.strike) return { strategy: "Bear put debit spread", direction: "Bearish, defined risk" };
    if (long && short && long.strike < short.strike) return { strategy: "Bull put credit spread", direction: "Bullish or neutral, defined risk" };
  }
  if (legs.length === 4) return { strategy: "Iron condor", direction: "Range, defined risk" };
  return { strategy: "Defined-risk combination", direction: "See legs" };
}

function packageAt(
  legs: Leg[],
  spot: number,
  expiry: string,
  rate: number,
  dividend: number,
  now: Date,
  lotSize: number,
): number | null {
  let value = 0;
  for (const leg of legs) {
    const years = yearsToExpiry(expiry, now);
    const vol = leg.iv && leg.iv > 0 ? leg.iv : null;
    if (!vol) return null;
    const model = blackScholes({ spot, strike: leg.strike, rate, dividend, vol, years, right: leg.right });
    if (!model) return null;
    const points = model.price * lotSize * leg.lots;
    value += leg.side === "long" ? points : -points;
  }
  return value;
}

export function buildReport(input: {
  legs: Leg[];
  book: ChainBook;
  risk: RiskAssessment;
  levels: Levels | null;
  schedule: ChargeSchedule;
  now: Date;
  rate: number;
  dividend: number;
  paperDays: number;
  openRisk: number;
}): AdviceReport {
  const { book, risk, schedule, now } = input;
  const spec = contractBySymbol(book.underlying);
  const lotSize = book.lotSize || spec?.lotSize || 0;
  const legs = input.legs.map((leg) =>
    withSolvedIv(
      fillModelGreeks(leg, book.spot, book.expiry, input.rate, input.dividend, now),
      book.spot,
      book.expiry,
      input.rate,
      input.dividend,
      now,
    ),
  );
  const charges = roundTripCharges(legs, lotSize, schedule);
  const payoff = expiryPayoff(legs, lotSize, charges.total);
  const named = describe(legs);
  const debit = Math.max(0, -entryCashflow(legs, lotSize));
  const blockers: string[] = [];
  if (!payoff.defined) blockers.push(...payoff.uncovered, "Maximum loss is not defined. Naked short options are not eligible.");
  if (!Number.isFinite(payoff.maxLoss)) blockers.push("Maximum loss could not be calculated.");
  if (lotSize <= 0) blockers.push("Lot size is missing.");
  if (book.stale) blockers.push("Market data is stale. No actionable setup is issued from it.");
  if (book.source === "model") blockers.push("Premiums are model estimates, not a live chain.");
  if (!risk.newAdviceAllowed) blockers.push("Risk controls are not allowing new actionable setups.");
  const loss = payoff.defined ? payoff.maxLoss : Number.POSITIVE_INFINITY;
  if (!fitsBudget(loss, risk.riskBudget)) {
    blockers.push(
      `Maximum loss ${loss.toFixed(0)} is above the risk budget ${risk.riskBudget.toFixed(0)}. The lot is not resized to force a fit.`,
    );
  }
  if (debit > risk.availableCapital + 1e-6) {
    blockers.push("Premium required is above capital left after the reserve and open risk.");
  }
  if (input.openRisk + (Number.isFinite(loss) ? loss : 0) > risk.openRiskCap + 1e-6) {
    blockers.push("Open planned risk would exceed the aggregate open-risk cap.");
  }
  const spreads = legs.map((leg) =>
    leg.bid != null && leg.ask != null ? { bid: leg.bid, ask: leg.ask, oiOk: true } : null,
  );
  const wide = legs.some((leg) => leg.bid == null || leg.ask == null || !tight(leg.bid, leg.ask));
  if (wide) blockers.push("Bid/ask is missing or wider than the liquidity rule.");
  const thinOi = book.rows.some((row) => {
    const used = legs.some((leg) => leg.strike === row.strike);
    if (!used) return false;
    return legs.some((leg) => {
      const oi = leg.right === "call" ? row.callOi : row.putOi;
      return !finite(oi) || oi < lotSize * 100;
    });
  });
  if (thinOi) blockers.push("Open interest is below 100 lots or was not supplied.");
  if (yearsToExpiry(book.expiry, now) <= 0) blockers.push("Expiry is not in the future.");
  const unsafe =
    !payoff.defined ||
    blockers.some(
      (item) =>
        item.includes("not defined") ||
        item.includes("Naked") ||
        item.includes("Lot size") ||
        item.includes("could not") ||
        item.includes("Expiry"),
    );
  const heldBack = blockers.some(
    (item) =>
      item.includes("risk budget") ||
      item.includes("reserve") ||
      item.includes("aggregate") ||
      item.includes("stale") ||
      item.includes("Risk controls") ||
      item.includes("model estimates") ||
      item.includes("Bid/ask") ||
      item.includes("Open interest"),
  );
  let status: AdviceStatus = "VALIDATED_ADVISORY_SETUP";
  if (unsafe) status = "INVALIDATED";
  else if (book.source === "model" || book.source === "manual" || heldBack || !risk.newAdviceAllowed) status = "RESEARCH_CANDIDATE";
  else if (blockers.length > 0) status = "WATCHLIST";
  const profit = payoff.defined && payoff.maxProfit != null ? payoff.maxProfit : null;
  const sketchVol =
    legs.map((leg) => leg.iv).filter((value): value is number => value != null && value > 0).reduce((sum, value, _, all) => sum + value / all.length, 0) || 0;
  const sketch =
    profit != null && Number.isFinite(loss)
      ? binarySketch(
          book.spot,
          book.expiry,
          now,
          input.rate,
          input.dividend,
          sketchVol,
          payoff.breakevens,
          profit,
          loss,
          named.direction.startsWith("Bullish"),
        )
      : { pop: null, edge: null };
  const longDistance = Math.min(
    ...legs.filter((leg) => leg.side === "long").map((leg) => Math.abs(leg.strike - book.spot)),
    Number.POSITIVE_INFINITY,
  );
  const liquid = !wide && !thinOi;
  let grade: AdviceGrade = null;
  if (status !== "INVALIDATED" && profit != null && profit > 0) {
    if (status === "VALIDATED_ADVISORY_SETUP" && sketch.edge != null && sketch.edge > 0) grade = "A";
    else if (status === "VALIDATED_ADVISORY_SETUP") grade = "B";
    else if (sketch.edge != null && sketch.edge > 0 && liquid && longDistance <= 400) grade = "B";
    else if (sketch.edge != null && sketch.edge > 0) grade = "C";
    else grade = "D";
  }
  const rupeeDelta = legs.reduce((sum, leg) => {
    if (!finite(leg.delta)) return sum;
    const sign = leg.side === "long" ? 1 : -1;
    return sum + leg.delta * sign * lotSize * leg.lots;
  }, 0);
  const theta = legs.every((leg) => finite(leg.theta))
    ? legs.reduce((sum, leg) => sum + (leg.theta ?? 0) * (leg.side === "long" ? 1 : -1) * lotSize * leg.lots, 0)
    : null;
  const vega = legs.every((leg) => finite(leg.vega))
    ? legs.reduce((sum, leg) => sum + (leg.vega ?? 0) * (leg.side === "long" ? 1 : -1) * lotSize * leg.lots, 0)
    : null;
  const gamma = legs.every((leg) => finite(leg.gamma))
    ? legs.reduce((sum, leg) => sum + (leg.gamma ?? 0) * (leg.side === "long" ? 1 : -1) * lotSize * leg.lots, 0)
    : null;
  const support = input.levels?.previousDayLow != null ? `Previous day low ${input.levels.previousDayLow.toFixed(2)}` : "Previous day low is not in the loaded candles.";
  const resistance = input.levels?.previousDayHigh != null ? `Previous day high ${input.levels.previousDayHigh.toFixed(2)}` : "Previous day high is not in the loaded candles.";
  const spots = [
    input.levels?.previousDayLow,
    book.spot,
    input.levels?.previousDayHigh,
  ].filter((value): value is number => finite(value));
  const scenarios: Scenario[] = spots.map((underlying) => {
    const packageValue = packageAt(legs, underlying, book.expiry, input.rate, input.dividend, now, lotSize);
    const pnl = packageValue == null ? null : packageValue + entryCashflow(legs, lotSize) - charges.total;
    return {
      label: underlying === book.spot ? "Spot unchanged, model" : "Level, model",
      underlying,
      package: packageValue,
      pnl,
      note: "Black–Scholes estimate with the leg IV held constant. Not a traded price and not a guaranteed outcome.",
    };
  });
  const rewardRisk =
    payoff.maxProfit != null && loss > 0 && Number.isFinite(loss) ? payoff.maxProfit / loss : null;
  const id = `${book.underlying}-${book.expiry}-${legs
    .map((leg) => `${leg.side[0]}${leg.right[0]}${leg.strike}x${leg.lots}`)
    .join("/")}`;
  return {
    id,
    status,
    generatedAt: now.toISOString(),
    marketDataAt: book.retrievedAt,
    underlying: book.underlying,
    instrument: `${book.underlying} ${book.expiry}`,
    expiry: book.expiry,
    strategy: named.strategy,
    direction: named.direction,
    legs,
    lotSize,
    lots: legs[0]?.lots ?? 1,
    entryText: legs
      .map((leg) => `${leg.side} ${leg.right} ${leg.strike} at ${leg.premium.toFixed(2)} (bid ${leg.bid ?? "—"} / ask ${leg.ask ?? "—"})`)
      .join("; "),
    stopPlan:
      "Premium plan: reconsider if the long premium is about half the entry, or if the underlying breaks the cited level. This is not an order. The risk budget uses the full contractual maximum loss, because a stop can be skipped.",
    targets: [
      resistance,
      support,
      "A third target is not invented when the structure does not justify one.",
    ],
    capitalRequired: debit,
    maxLoss: Number.isFinite(loss) ? loss : Number.POSITIVE_INFINITY,
    maxProfit: payoff.maxProfit,
    breakevens: payoff.breakevens,
    rewardRisk,
    pop: sketch.pop,
    edge: sketch.edge,
    rupeeDelta: legs.every((leg) => finite(leg.delta)) ? rupeeDelta : null,
    gamma,
    theta,
    vega,
    greekSource: legs.some((leg) => leg.greekSource === "model")
      ? "Model where the chain greek was missing. Chain greeks kept where present."
      : "Chain greeks where the feed supplied them.",
    ivText: legs.map((leg) => `${leg.right} ${leg.strike}: ${leg.iv != null ? `${(leg.iv * 100).toFixed(1)}%` : "not supplied"}`).join("; "),
    liquidity: thinOi || wide ? "Fails the desk liquidity rule." : "Spread and open interest passed the desk rule.",
    spreadText: spreads
      .map((item, index) => {
        const leg = legs[index];
        if (!item || !leg) return "spread unknown";
        return `${leg.right} ${leg.strike}: ${(item.ask - item.bid).toFixed(2)}`;
      })
      .join("; "),
    charges: charges.total,
    support,
    resistance,
    rationale:
      status === "RESEARCH_CANDIDATE" && profit != null
        ? `${named.strategy}. Grade ${grade ?? "—"}. Expiry maximum profit after charges is about ₹${Math.round(profit)}. The binary expiry sketch ${sketch.edge == null ? "could not be priced" : `is about ₹${Math.round(sketch.edge)}`}, which is not a forecast. Listed because a defined-risk idea is shown on every refresh. A blocker means this is research, not an order.`
        : `${named.strategy}. Expiry payoff is contractual only if the structure is held to expiry and the fills match these quotes. The binary sketch is not a promise. Nothing here has been sent to a broker.`,
    probabilityNote:
      "Chain or model delta is a rough chance of expiring in the money for a single option, not a probability of making money after costs. The edge figure assumes the trade ends at either maximum profit or maximum loss. That is a ranking sketch, not an expected profit.",
    confidence: input.paperDays >= 60 ? "low" : "insufficient",
    grade,
    assumptions: [
      "European expiry payoff. Indian index and stock options are treated as European.",
      `Interest rate ${(input.rate * 100).toFixed(1)}% and dividend yield ${(input.dividend * 100).toFixed(1)}% are assumptions, not forecasts.`,
      "Charges use the estimate schedule plus the brokerage setting. Confirm them on a contract note.",
      "A credit is hypothetical until you sell the spread yourself. It is not cash the desk has received.",
      "Five-minute polling is not real-time protection.",
    ],
    invalidation: [
      "Quote moves outside the shown bid/ask before you act.",
      "Chain timestamp goes stale.",
      "Underlying breaks the cited day level against the idea.",
      "Risk limits flip the desk into a halt.",
    ],
    sources: [
      book.source === "indmoney-readonly" ? "INDmoney read-only chain" : book.source === "manual" ? "Manual quotes you typed" : "Black–Scholes illustration, not a market",
      `Lot size ${lotSize}. Catalogue note ${spec?.expiryStyle ?? "confirm the contract"}`,
    ],
    blockers,
    scenarios,
    curve: payoff.curve,
    banner: BANNER,
  };
}

function combos(rows: ChainRow[]): Leg[][] {
  const out: Leg[][] = [];
  for (const row of rows) {
    for (const right of ["call", "put"] as const) {
      const leg = legFrom(row, right, "long", 1, "chain");
      if (leg) out.push([leg]);
    }
  }
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const low = rows[i];
      const high = rows[j];
      if (!low || !high) continue;
      const callLong = legFrom(low, "call", "long", 1, "chain");
      const callShort = legFrom(high, "call", "short", 1, "chain");
      if (callLong && callShort) out.push([callLong, callShort]);
      const callShortLow = legFrom(low, "call", "short", 1, "chain");
      const callLongHigh = legFrom(high, "call", "long", 1, "chain");
      if (callShortLow && callLongHigh) out.push([callShortLow, callLongHigh]);
      const putLongHigh = legFrom(high, "put", "long", 1, "chain");
      const putShortLow = legFrom(low, "put", "short", 1, "chain");
      if (putLongHigh && putShortLow) out.push([putLongHigh, putShortLow]);
      const putShortHigh = legFrom(high, "put", "short", 1, "chain");
      const putLongLow = legFrom(low, "put", "long", 1, "chain");
      if (putShortHigh && putLongLow) out.push([putShortHigh, putLongLow]);
    }
  }
  return out;
}

export function scanBook(input: ScanInput): AdviceReport[] {
  const now = input.now ?? new Date();
  const schedule = input.schedule ?? {
    ...NSE_CHARGE_ESTIMATE,
    brokeragePerOrder: NSE_CHARGE_ESTIMATE.brokeragePerOrder,
  };
  if (!input.book || input.book.rows.length === 0) {
    return [
      noTrade(now, input.book, "No option chain is loaded. The desk will not invent strikes or premiums.", null),
    ];
  }
  const reports = combos(input.book.rows).map((legs) =>
    buildReport({
      legs,
      book: input.book as ChainBook,
      risk: input.risk,
      levels: input.levels,
      schedule,
      now,
      rate: input.rate ?? 0.065,
      dividend: input.dividend ?? 0.012,
      paperDays: input.paperDays,
      openRisk: input.risk.openRisk,
    }),
  );
  const suggestions = reports
    .filter((item) => item.grade != null && item.legs.length >= 2)
    .sort(
      (a, b) =>
        (b.edge ?? -1e15) - (a.edge ?? -1e15) ||
        gradeRank(a.grade) - gradeRank(b.grade) ||
        a.maxLoss - b.maxLoss,
    );
  const small = suggestions
    .filter((item) => item.maxProfit != null && item.maxProfit > 0)
    .sort((a, b) => (a.maxProfit ?? 0) - (b.maxProfit ?? 0))[0];
  const fitting = suggestions.filter((item) => item.maxLoss <= input.risk.riskBudget + 1e-6);
  const rest = suggestions.filter((item) => item.maxLoss > input.risk.riskBudget + 1e-6);
  const top = [...fitting.slice(0, 4), ...rest.slice(0, 4)];
  if (small && !top.some((item) => item.id === small.id)) top.push(small);
  if (top.length === 0) {
    return [
      noTrade(now, input.book, "No defined-risk spread on this chain has a positive expiry profit after the charge estimate.", null),
    ];
  }
  return top;
}

function gradeRank(grade: AdviceGrade): number {
  if (grade === "A") return 0;
  if (grade === "B") return 1;
  if (grade === "C") return 2;
  if (grade === "D") return 3;
  return 9;
}

export function noTrade(
  now: Date,
  book: ChainBook | null,
  reason: string,
  nearest: AdviceReport | null,
): AdviceReport {
  return {
    id: `no-trade-${book?.underlying ?? "none"}-${book?.expiry ?? "none"}`,
    status: "NO_TRADE",
    generatedAt: now.toISOString(),
    marketDataAt: book?.retrievedAt ?? null,
    underlying: book?.underlying ?? "—",
    instrument: "None",
    expiry: book?.expiry ?? "—",
    strategy: "No trade",
    direction: "Stand aside",
    legs: [],
    lotSize: book?.lotSize ?? 0,
    lots: 0,
    entryText: "No entry.",
    stopPlan: "No position, so no stop.",
    targets: [],
    capitalRequired: 0,
    maxLoss: 0,
    maxProfit: 0,
    breakevens: [],
    rewardRisk: null,
    pop: null,
    edge: null,
    rupeeDelta: null,
    gamma: null,
    theta: null,
    vega: null,
    greekSource: "Not applicable.",
    ivText: "Not applicable.",
    liquidity: "Not applicable.",
    spreadText: "Not applicable.",
    charges: 0,
    support: "Not used.",
    resistance: "Not used.",
    rationale: reason,
    probabilityNote: "No probability is assigned to doing nothing.",
    confidence: "insufficient",
    grade: null,
    assumptions: ["Capital preservation outranks the weekly aspiration."],
    invalidation: ["A later chain can be checked again. This note expires when the data changes."],
    sources: ["Desk risk engine", nearest ? `Nearest rejected idea: ${nearest.strategy}` : "No priced structure"],
    blockers: [reason],
    scenarios: [],
    curve: [],
    banner: BANNER,
  };
}

/** Rejects a model that tries to smuggle an order or a naked short past the engine. */
export function acceptModelComment(raw: unknown, engineBlocked: boolean): { ok: boolean; text: string; stance: "NO_TRADE" | "COMMENT" } {
  if (!raw || typeof raw !== "object") return { ok: false, text: "Grok returned an unreadable answer. No analysis was invented.", stance: "NO_TRADE" };
  const body = raw as { stance?: unknown; summary?: unknown };
  const summary = typeof body.summary === "string" ? body.summary.slice(0, 1800) : "";
  if (!summary) return { ok: false, text: "Grok returned an empty answer. No analysis was invented.", stance: "NO_TRADE" };
  const lowered = summary.toLowerCase();
  if (lowered.includes("order placed") || lowered.includes("i bought") || lowered.includes("i sold") || lowered.includes("execute the order")) {
    return { ok: false, text: "The model answer implied an execution. It was discarded.", stance: "NO_TRADE" };
  }
  if (engineBlocked) return { ok: true, text: summary, stance: "NO_TRADE" };
  return { ok: true, text: summary, stance: body.stance === "NO_TRADE" ? "NO_TRADE" : "COMMENT" };
}
