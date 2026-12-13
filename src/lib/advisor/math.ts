/** Deterministic pricing, payoff, and charge math. Never delegated to a model. */

export type ChargeSchedule = {
  id: string;
  note: string;
  brokeragePerOrder: number;
  sttOptionsSell: number;
  sttFuturesSell: number;
  exchangeOptions: number;
  exchangeFutures: number;
  sebi: number;
  stampOptionsBuy: number;
  stampFuturesBuy: number;
  gst: number;
};

/** Published retail schedule used as an estimate. Confirm on the contract note. */
export const NSE_CHARGE_ESTIMATE: ChargeSchedule = {
  id: "nse-fno-retail-estimate-2024-10",
  note: "Estimate from the October 2024 STT change and NSE transaction-charge revision. IPF and state differences are not itemised. Not tax advice.",
  brokeragePerOrder: 20,
  sttOptionsSell: 0.001,
  sttFuturesSell: 0.0002,
  exchangeOptions: 0.0003503,
  exchangeFutures: 0.0000173,
  sebi: 0.000001,
  stampOptionsBuy: 0.00003,
  stampFuturesBuy: 0.00002,
  gst: 0.18,
};

export const ZERO_CHARGES: ChargeSchedule = {
  id: "zero",
  note: "Zero schedule for tests.",
  brokeragePerOrder: 0,
  sttOptionsSell: 0,
  sttFuturesSell: 0,
  exchangeOptions: 0,
  exchangeFutures: 0,
  sebi: 0,
  stampOptionsBuy: 0,
  stampFuturesBuy: 0,
  gst: 0,
};

export function normCdf(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  const abs = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + p * abs);
  const y =
    1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-abs * abs);
  return 0.5 * (1 + sign * y);
}

export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

export type Right = "call" | "put";

export type BsInputs = {
  spot: number;
  strike: number;
  rate: number;
  dividend: number;
  vol: number;
  years: number;
  right: Right;
};

export type BsResult = {
  price: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
};

/** European Black–Scholes. Theta is premium points per calendar day. Vega is per 1 vol point (0.01). */
export function blackScholes(input: BsInputs): BsResult | null {
  const { spot, strike, rate, dividend, vol, years, right } = input;
  if (spot <= 0 || strike <= 0 || vol <= 0 || years <= 0) return null;
  const sqrtT = Math.sqrt(years);
  const d1 =
    (Math.log(spot / strike) + (rate - dividend + 0.5 * vol * vol) * years) /
    (vol * sqrtT);
  const d2 = d1 - vol * sqrtT;
  const disc = Math.exp(-rate * years);
  const divDisc = Math.exp(-dividend * years);
  const nd1 = normCdf(d1);
  const nd2 = normCdf(d2);
  const pdf = normPdf(d1);
  const call = spot * divDisc * nd1 - strike * disc * nd2;
  const put = strike * disc * normCdf(-d2) - spot * divDisc * normCdf(-d1);
  const price = right === "call" ? call : put;
  const delta =
    right === "call" ? divDisc * nd1 : divDisc * (nd1 - 1);
  const gamma = (divDisc * pdf) / (spot * vol * sqrtT);
  const thetaAnnual =
    (-(spot * divDisc * pdf * vol) / (2 * sqrtT) -
      (right === "call"
        ? -dividend * spot * divDisc * nd1 + rate * strike * disc * nd2
        : dividend * spot * divDisc * normCdf(-d1) - rate * strike * disc * normCdf(-d2)));
  const vega = (spot * divDisc * pdf * sqrtT) / 100;
  return { price, delta, gamma, theta: thetaAnnual / 365, vega };
}

/** Solve European implied vol from a quoted premium. Returns null if the quote is below intrinsic. */
export function impliedVol(input: Omit<BsInputs, "vol"> & { price: number }): number | null {
  const { price, spot, strike, rate, dividend, years, right } = input;
  if (!(price > 0) || spot <= 0 || strike <= 0 || years <= 0) return null;
  const intrinsic =
    right === "call"
      ? Math.max(0, spot * Math.exp(-dividend * years) - strike * Math.exp(-rate * years))
      : Math.max(0, strike * Math.exp(-rate * years) - spot * Math.exp(-dividend * years));
  if (price < intrinsic - 0.05) return null;
  let lo = 0.01;
  let hi = 3;
  const rich = blackScholes({ ...input, vol: hi });
  if (!rich || rich.price < price) return null;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const model = blackScholes({ ...input, vol: mid });
    if (!model) return null;
    if (model.price > price) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export type Side = "long" | "short";

export type Leg = {
  right: Right;
  side: Side;
  strike: number;
  lots: number;
  premium: number;
  bid: number | null;
  ask: number | null;
  iv: number | null;
  delta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
  greekSource: "chain" | "model" | "none";
  premiumSource: "chain" | "manual" | "model";
};

export function intrinsic(right: Right, spot: number, strike: number): number {
  return right === "call" ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
}

/** Signed cash at entry. Negative means premium paid. Hypothetical until the user trades. */
export function entryCashflow(legs: Leg[], lotSize: number): number {
  let cash = 0;
  for (const leg of legs) {
    const points = leg.premium * lotSize * leg.lots;
    cash += leg.side === "long" ? -points : points;
  }
  return cash;
}

export function liquidationValue(legs: Leg[], lotSize: number, marks: number[]): number {
  let cash = 0;
  legs.forEach((leg, i) => {
    const points = (marks[i] ?? 0) * lotSize * leg.lots;
    cash += leg.side === "long" ? points : -points;
  });
  return cash;
}

export type Payoff = {
  defined: boolean;
  uncovered: string[];
  maxLoss: number;
  maxProfit: number | null;
  breakevens: number[];
  worstSpot: number;
  bestSpot: number;
  curve: { spot: number; pnl: number }[];
};

function slopeAtInfinity(legs: Leg[], right: Right): number {
  return legs
    .filter((leg) => leg.right === right)
    .reduce((sum, leg) => sum + (leg.side === "long" ? leg.lots : -leg.lots), 0);
}

/** Expiry intrinsic payoff. Exact at strikes for vanilla European structures. */
export function expiryPayoff(legs: Leg[], lotSize: number, charges = 0): Payoff {
  const uncovered: string[] = [];
  if (slopeAtInfinity(legs, "call") < -1e-9) {
    uncovered.push("Uncovered short calls remain as the underlying rises.");
  }
  if (slopeAtInfinity(legs, "put") < -1e-9) {
    uncovered.push("Uncovered short puts remain as the underlying falls.");
  }
  const strikes = legs.map((leg) => leg.strike);
  const hi = Math.max(...strikes, 1);
  const anchors = [0, ...strikes, hi * 3];
  const unique = [...new Set(anchors.map((n) => Math.round(n * 100) / 100))].sort(
    (a, b) => a - b,
  );
  const cash = entryCashflow(legs, lotSize);
  const pnlAt = (spot: number) => {
    let value = cash;
    for (const leg of legs) {
      const points = intrinsic(leg.right, spot, leg.strike) * lotSize * leg.lots;
      value += leg.side === "long" ? points : -points;
    }
    return value - charges;
  };
  let maxLoss = Number.POSITIVE_INFINITY;
  let maxProfit = Number.NEGATIVE_INFINITY;
  let worstSpot = unique[0] ?? 0;
  let bestSpot = unique[0] ?? 0;
  const evaluated = unique.map((spot) => {
    const pnl = pnlAt(spot);
    if (pnl < maxLoss) {
      maxLoss = pnl;
      worstSpot = spot;
    }
    if (pnl > maxProfit) {
      maxProfit = pnl;
      bestSpot = spot;
    }
    return { spot, pnl };
  });
  const defined = uncovered.length === 0 && Number.isFinite(maxLoss);
  const breakevens: number[] = [];
  for (let i = 1; i < evaluated.length; i++) {
    const a = evaluated[i - 1];
    const b = evaluated[i];
    if (!a || !b) continue;
    if (a.pnl === 0) breakevens.push(a.spot);
    if ((a.pnl < 0 && b.pnl > 0) || (a.pnl > 0 && b.pnl < 0)) {
      const t = a.pnl / (a.pnl - b.pnl);
      breakevens.push(a.spot + t * (b.spot - a.spot));
    }
  }
  const curve: { spot: number; pnl: number }[] = [];
  const start = Math.max(0, Math.min(...strikes) * 0.85);
  const end = Math.max(...strikes) * 1.15;
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const spot = start + ((end - start) * i) / steps;
    curve.push({ spot, pnl: pnlAt(spot) });
  }
  return {
    defined,
    uncovered,
    maxLoss: defined ? Math.max(0, -maxLoss) : Number.POSITIVE_INFINITY,
    maxProfit: defined ? Math.max(0, maxProfit) : null,
    breakevens,
    worstSpot,
    bestSpot,
    curve,
  };
}

export type OrderCharge = {
  label: string;
  brokerage: number;
  stt: number;
  exchange: number;
  sebi: number;
  stamp: number;
  gst: number;
  total: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function chargeForFill(input: {
  schedule: ChargeSchedule;
  premium: number;
  lotSize: number;
  lots: number;
  side: Side;
  kind: "option" | "future";
}): OrderCharge {
  const turnover = Math.abs(input.premium) * input.lotSize * input.lots;
  const brokerage = input.schedule.brokeragePerOrder;
  const sttRate =
    input.side === "short"
      ? input.kind === "option"
        ? input.schedule.sttOptionsSell
        : input.schedule.sttFuturesSell
      : 0;
  const stt = turnover * sttRate;
  const exchange =
    turnover *
    (input.kind === "option"
      ? input.schedule.exchangeOptions
      : input.schedule.exchangeFutures);
  const sebi = turnover * input.schedule.sebi;
  const stamp =
    input.side === "long"
      ? turnover *
        (input.kind === "option"
          ? input.schedule.stampOptionsBuy
          : input.schedule.stampFuturesBuy)
      : 0;
  const gst = (brokerage + exchange + sebi) * input.schedule.gst;
  const total = brokerage + stt + exchange + sebi + stamp + gst;
  return {
    label: `${input.side} ${input.kind}`,
    brokerage: round2(brokerage),
    stt: round2(stt),
    exchange: round2(exchange),
    sebi: round2(sebi),
    stamp: round2(stamp),
    gst: round2(gst),
    total: round2(total),
  };
}

/** Entry plus a hypothetical exit at the same premium. Exit is not an order. */
export function roundTripCharges(
  legs: Leg[],
  lotSize: number,
  schedule: ChargeSchedule,
): { total: number; lines: OrderCharge[] } {
  const lines: OrderCharge[] = [];
  for (const leg of legs) {
    lines.push(
      chargeForFill({
        schedule,
        premium: leg.premium,
        lotSize,
        lots: leg.lots,
        side: leg.side,
        kind: "option",
      }),
    );
    lines.push(
      chargeForFill({
        schedule,
        premium: leg.premium,
        lotSize,
        lots: leg.lots,
        side: leg.side === "long" ? "short" : "long",
        kind: "option",
      }),
    );
  }
  const total = round2(lines.reduce((sum, line) => sum + line.total, 0));
  return { total, lines };
}
