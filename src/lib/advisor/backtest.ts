import { roundTripCharges, ZERO_CHARGES, type ChargeSchedule, type Leg } from "./math.ts";
import { sma } from "./indicators.ts";

export type HistBar = {
  date: string;
  underlyingClose: number;
  expiry: string;
  strike: number;
  right: "call" | "put";
  bid: number;
  ask: number;
  lotSize: number;
};

export type BacktestTrade = {
  entryDate: string;
  exitDate: string;
  strike: number;
  right: "call" | "put";
  entry: number;
  exit: number;
  pnl: number;
  sample: "in-sample" | "out-of-sample";
};

export type BacktestResult = {
  status: "BLOCKED" | "RAN";
  reason: string;
  assumptions: string[];
  inSample: { trades: number; pnl: number };
  outOfSample: { trades: number; pnl: number };
  trades: BacktestTrade[];
};

/**
 * Long-call rule using only same-day option quotes and prior underlying closes.
 * If that day's option row is missing, the day is skipped. A later chain is never reused.
 */
export function runBacktest(bars: HistBar[], schedule: ChargeSchedule = ZERO_CHARGES): BacktestResult {
  const assumptions = [
    "This is not a live track record.",
    "Missing historical option quotes are skipped. Today's chain is never used as a substitute.",
    "The rule is a fixed long-call illustration for the engine, not an optimised strategy.",
    "Fills use the ask to enter and the bid to exit. That is still an assumption, not a tape.",
  ];
  if (bars.length === 0) {
    return {
      status: "BLOCKED",
      reason: "No historical option file is loaded. No performance number is shown.",
      assumptions,
      inSample: { trades: 0, pnl: 0 },
      outOfSample: { trades: 0, pnl: 0 },
      trades: [],
    };
  }
  const dates = [...new Set(bars.map((bar) => bar.date))].sort();
  const closeByDate = new Map<string, number>();
  for (const bar of bars) closeByDate.set(bar.date, bar.underlyingClose);
  const closes = dates.map((date) => closeByDate.get(date) ?? 0);
  const split = Math.floor(dates.length * 0.7);
  const trades: BacktestTrade[] = [];
  for (let i = 0; i < dates.length - 1; i++) {
    const date = dates[i];
    if (!date) continue;
    const history = closes.slice(0, i + 1);
    const average = sma(history, 20);
    const spot = history[history.length - 1] ?? 0;
    if (average == null || spot <= average) continue;
    const dayBars = bars.filter((bar) => bar.date === date && bar.right === "call");
    if (dayBars.length === 0) continue;
    const chosen = [...dayBars].sort(
      (a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot),
    )[0];
    if (!chosen || chosen.ask <= 0) continue;
    const later = dates.slice(i + 1);
    let exitBar: HistBar | null = null;
    let exitDate = "";
    for (const next of later) {
      const match = bars.find(
        (bar) =>
          bar.date === next &&
          bar.right === chosen.right &&
          bar.strike === chosen.strike &&
          bar.expiry === chosen.expiry &&
          bar.bid > 0,
      );
      if (match) {
        exitBar = match;
        exitDate = next;
        break;
      }
    }
    if (!exitBar) continue;
    const leg: Leg = {
      right: "call",
      side: "long",
      strike: chosen.strike,
      lots: 1,
      premium: chosen.ask,
      bid: chosen.bid,
      ask: chosen.ask,
      iv: null,
      delta: null,
      gamma: null,
      theta: null,
      vega: null,
      greekSource: "none",
      premiumSource: "chain",
    };
    const costs = roundTripCharges([leg], chosen.lotSize, schedule).total;
    const pnl = (exitBar.bid - chosen.ask) * chosen.lotSize - costs;
    trades.push({
      entryDate: date,
      exitDate,
      strike: chosen.strike,
      right: "call",
      entry: chosen.ask,
      exit: exitBar.bid,
      pnl,
      sample: i < split ? "in-sample" : "out-of-sample",
    });
  }
  const sum = (sample: BacktestTrade["sample"]) =>
    trades.filter((trade) => trade.sample === sample).reduce((total, trade) => total + trade.pnl, 0);
  return {
    status: "RAN",
    reason: "Ran only on the rows you supplied. This is not NSE history unless you imported it.",
    assumptions,
    inSample: { trades: trades.filter((trade) => trade.sample === "in-sample").length, pnl: sum("in-sample") },
    outOfSample: {
      trades: trades.filter((trade) => trade.sample === "out-of-sample").length,
      pnl: sum("out-of-sample"),
    },
    trades,
  };
}
