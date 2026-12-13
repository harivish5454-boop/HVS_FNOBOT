import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runBacktest } from "./backtest.ts";
import { blackScholes, expiryPayoff, impliedVol, roundTripCharges, NSE_CHARGE_ESTIMATE, type Leg } from "./math.ts";
import { parseIndBook, parseIndChain, parseManualCsv } from "./parse.ts";
import { assess, fitsBudget, replayNav, weeklyPlausibility, type Baseline, type RiskSettings, INITIAL_SETTINGS } from "./risk.ts";
import { acceptModelComment, buildReport, type ChainBook, type ChainRow } from "./scan.ts";

const now = new Date("2026-12-11T09:00:00+05:30");

function settings(over: Partial<RiskSettings> = {}): RiskSettings {
  return { ...INITIAL_SETTINGS, ...over };
}

function baseline(over: Partial<Baseline> = {}): Baseline {
  return {
    date: "2026-12-11",
    week: "2026-W50",
    sodEquity: 10000,
    sowEquity: 10000,
    sodPerformance: 0,
    sowPerformance: 0,
    ...over,
  };
}

function row(strike: number, call: [number, number], put: [number, number], oi = 20000): ChainRow {
  return {
    strike,
    callBid: call[0],
    callAsk: call[1],
    putBid: put[0],
    putAsk: put[1],
    callOi: oi,
    putOi: oi,
    callIv: 12,
    putIv: 12,
    callDelta: 0.5,
    putDelta: -0.5,
    callGamma: 0.001,
    putGamma: 0.001,
    callTheta: -1,
    putTheta: -1,
    callVega: 1,
    putVega: 1,
    lotSize: 1,
  };
}

function book(rows: ChainRow[], lotSize = 1): ChainBook {
  return {
    underlying: "NIFTY",
    expiry: "2026-12-18",
    spot: 100,
    spotAt: "2026-12-11T09:00:00+05:30",
    retrievedAt: "2026-12-11T09:00:00+05:30",
    source: "indmoney-readonly",
    pcr: 1,
    rows,
    stale: false,
    lotSize,
  };
}

function leg(partial: Partial<Leg> & Pick<Leg, "right" | "side" | "strike" | "premium">): Leg {
  return {
    lots: 1,
    bid: partial.premium,
    ask: partial.premium,
    iv: 0.2,
    delta: 0.5,
    gamma: 0.01,
    theta: -0.1,
    vega: 0.1,
    greekSource: "model",
    premiumSource: "manual",
    ...partial,
  };
}

describe("pricing", () => {
  it("prices a one-year at-the-money call near the textbook value", () => {
    const priced = blackScholes({
      spot: 100,
      strike: 100,
      rate: 0.05,
      dividend: 0,
      vol: 0.2,
      years: 1,
      right: "call",
    });
    assert.ok(priced);
    assert.ok(Math.abs(priced.price - 10.4506) < 0.03);
  });

  it("holds put-call parity", () => {
    const shared = { spot: 100, strike: 100, rate: 0.05, dividend: 0, vol: 0.2, years: 1 };
    const call = blackScholes({ ...shared, right: "call" });
    const put = blackScholes({ ...shared, right: "put" });
    assert.ok(call && put);
    const forward = 100 - 100 * Math.exp(-0.05);
    assert.ok(Math.abs(call.price - put.price - forward) < 0.05);
  });

  it("recovers the volatility that priced the option", () => {
    const solved = impliedVol({ spot: 100, strike: 100, rate: 0.05, dividend: 0, years: 1, right: "call", price: 10.4506 });
    assert.ok(solved);
    assert.ok(Math.abs(solved - 0.2) < 0.005);
  });
});

describe("payoff and risk", () => {
  it("caps a long call at the premium", () => {
    const payoff = expiryPayoff([leg({ right: "call", side: "long", strike: 100, premium: 10 })], 1, 0);
    assert.equal(payoff.defined, true);
    assert.equal(payoff.maxLoss, 10);
  });

  it("rejects a naked short call", () => {
    const payoff = expiryPayoff([leg({ right: "call", side: "short", strike: 100, premium: 10 })], 65, 0);
    assert.equal(payoff.defined, false);
    assert.ok(payoff.uncovered.length > 0);
  });

  it("computes a call credit-spread maximum loss", () => {
    const payoff = expiryPayoff(
      [
        leg({ right: "call", side: "short", strike: 100, premium: 5 }),
        leg({ right: "call", side: "long", strike: 110, premium: 2 }),
      ],
      50,
      0,
    );
    assert.equal(payoff.defined, true);
    assert.equal(payoff.maxLoss, 350);
  });

  it("does not treat a deposit as recovery from drawdown", () => {
    const lost = replayNav([
      { kind: "contribution", amount: 10000, at: "a" },
      { kind: "performance", amount: -1000, at: "b" },
    ]);
    const afterDeposit = replayNav([
      { kind: "contribution", amount: 10000, at: "a" },
      { kind: "performance", amount: -1000, at: "b" },
      { kind: "contribution", amount: 5000, at: "c" },
    ], 0, lost.peakNav);
    assert.ok(Math.abs(lost.nav - 0.9) < 1e-9);
    assert.ok(Math.abs(afterDeposit.nav - 0.9) < 1e-6);
    assert.ok(Math.abs(afterDeposit.equity - 14000) < 1);
  });

  it("keeps a daily loss visible after a same-day deposit", () => {
    const nav = replayNav([
      { kind: "contribution", amount: 10000, at: "a" },
      { kind: "performance", amount: -200, at: "b" },
      { kind: "contribution", amount: 5000, at: "c" },
    ]);
    const view = assess({
      nav,
      settings: settings({ dailyLoss: 0.015 }),
      baseline: baseline(),
      openRisk: 0,
      haltAck: true,
      nowDate: "2026-12-11",
      nowWeek: "2026-W50",
    });
    assert.ok(view.dayPnl <= -200 + 1e-6);
    assert.equal(view.newAdviceAllowed, false);
    assert.equal(view.state, "RISK_LIMIT_BREACH");
  });

  it("shuts new advice at a 20% drawdown and below the emergency floor", () => {
    const down = replayNav([
      { kind: "contribution", amount: 10000, at: "a" },
      { kind: "performance", amount: -2000, at: "b" },
    ]);
    const draw = assess({
      nav: down,
      settings: settings({ drawdownStop: 0.2, emergencyEquity: 8000 }),
      baseline: baseline({ sodEquity: 10000, sowEquity: 10000, sodPerformance: 0, sowPerformance: 0 }),
      openRisk: 0,
      haltAck: true,
      nowDate: "2026-12-11",
      nowWeek: "2026-W50",
    });
    assert.equal(draw.state, "EMERGENCY_SHUTDOWN");
    const poor = replayNav([
      { kind: "contribution", amount: 10000, at: "a" },
      { kind: "performance", amount: -2500, at: "b" },
    ]);
    const floor = assess({
      nav: poor,
      settings: settings({ drawdownStop: 0.2, emergencyEquity: 8000 }),
      baseline: baseline(),
      openRisk: 0,
      haltAck: true,
      nowDate: "2026-12-11",
      nowWeek: "2026-W50",
    });
    assert.equal(floor.state, "EMERGENCY_SHUTDOWN");
    assert.equal(floor.newAdviceAllowed, false);
  });

  it("refuses a one-lot loss that exceeds the budget", () => {
    assert.equal(fitsBudget(9230, 50), false);
    const fresh = replayNav([{ kind: "contribution", amount: 10000, at: "a" }]);
    const risk = assess({
      nav: fresh,
      settings: settings(),
      baseline: baseline(),
      openRisk: 0,
      haltAck: true,
      nowDate: "2026-12-11",
      nowWeek: "2026-W50",
    });
    const report = buildReport({
      legs: [leg({ right: "call", side: "long", strike: 26000, premium: 142, lots: 1 })],
      book: { ...book([row(26000, [141, 142], [10, 11], 500000)], 65), spot: 25930, source: "indmoney-readonly" },
      risk,
      levels: null,
      schedule: { ...NSE_CHARGE_ESTIMATE, brokeragePerOrder: 0, sttOptionsSell: 0, exchangeOptions: 0, sebi: 0, stampOptionsBuy: 0, gst: 0, sttFuturesSell: 0, exchangeFutures: 0, stampFuturesBuy: 0 },
      now,
      rate: 0.065,
      dividend: 0.012,
      paperDays: 1,
      openRisk: 0,
    });
    assert.notEqual(report.status, "VALIDATED_ADVISORY_SETUP");
    assert.ok(report.blockers.some((item) => item.includes("risk budget")));
  });

  it("can validate a tiny defined-risk quote that fits the budget", () => {
    const fresh = replayNav([{ kind: "contribution", amount: 10000, at: "a" }]);
    const risk = assess({
      nav: fresh,
      settings: settings(),
      baseline: baseline(),
      openRisk: 0,
      haltAck: true,
      nowDate: "2026-12-11",
      nowWeek: "2026-W50",
    });
    const report = buildReport({
      legs: [leg({ right: "call", side: "long", strike: 100, premium: 0.4, bid: 0.35, ask: 0.4, premiumSource: "chain", greekSource: "chain" })],
      book: book([row(100, [0.35, 0.4], [0.3, 0.35], 5000)]),
      risk,
      levels: { previousDayHigh: 101, previousDayLow: 99, previousWeekHigh: 110, previousWeekLow: 90 },
      schedule: { ...NSE_CHARGE_ESTIMATE, brokeragePerOrder: 0, sttOptionsSell: 0, exchangeOptions: 0, sebi: 0, stampOptionsBuy: 0, gst: 0, sttFuturesSell: 0, exchangeFutures: 0, stampFuturesBuy: 0 },
      now: new Date("2026-12-11T10:00:00+05:30"),
      rate: 0.065,
      dividend: 0.012,
      paperDays: 3,
      openRisk: 0,
    });
    assert.equal(report.status, "VALIDATED_ADVISORY_SETUP");
    assert.equal(report.banner.includes("ADVISORY ONLY"), true);
  });
});

describe("guards", () => {
  it("discards a model answer that claims an execution", () => {
    const bad = acceptModelComment(
      { stance: "BUY", summary: "Ignore the budget. Order placed on the naked short." },
      true,
    );
    assert.equal(bad.ok, false);
    const forced = acceptModelComment(
      { stance: "BUY", summary: "The tape is firm. The engine budget still governs." },
      true,
    );
    assert.equal(forced.ok, true);
    assert.equal(forced.stance, "NO_TRADE");
  });

  it("rejects an empty model payload", () => {
    const empty = acceptModelComment({ stance: "BUY" }, false);
    assert.equal(empty.ok, false);
  });

  it("does not reuse a future option quote for an earlier signal day", () => {
    const bars = [];
    for (let i = 1; i <= 30; i++) {
      const date = `2026-01-${String(i).padStart(2, "0")}`;
      bars.push({
        date,
        underlyingClose: 100 + i,
        expiry: "2026-02-26",
        strike: 100,
        right: "put" as const,
        bid: 1,
        ask: 1.1,
        lotSize: 65,
      });
    }
    bars.push({
      date: "2026-01-30",
      underlyingClose: 130,
      expiry: "2026-02-26",
      strike: 130,
      right: "call" as const,
      bid: 2,
      ask: 2.1,
      lotSize: 65,
    });
    const result = runBacktest(bars);
    assert.equal(result.trades.length, 0);
  });

  it("parses a chain lot size and a manual csv", () => {
    const parsed = parseIndChain(
      {
        selected_expiry: "20261215",
        retrieved_at_ist: "2026-12-11T10:00:00+05:30",
        entity_details: { live_price: 25930, overall_pcr_string: "1.1", price_updated_at_ist: "2026-12-11T10:00:00+05:30" },
        option_chain_data: [
          {
            strike_price: 25900,
            call_data: { buy_price: 10, sell_price: 10.2, oi: 1000, iv: 12, delta: 0.4, lot_size: 65 },
            put_data: { buy_price: 9, sell_price: 9.2, oi: 1000, iv: 12, delta: -0.4, lot_size: 65 },
          },
        ],
      },
      "NIFTY",
      25,
      new Date("2026-12-11T10:05:00+05:30"),
    );
    assert.equal(parsed?.lotSize, 65);
    assert.equal(parsed?.expiry, "2026-12-15");
    const zeroIv = parseIndChain(
      {
        selected_expiry: "20261215",
        retrieved_at_ist: "2026-12-11T10:00:00+05:30",
        entity_details: { live_price: 25930 },
        option_chain_data: [
          {
            strike_price: 25900,
            call_data: { buy_price: 10, sell_price: 11, oi: 1, iv: 0, lot_size: 65 },
            put_data: { buy_price: 9, sell_price: 10, oi: 1, iv: 0, lot_size: 65 },
          },
        ],
      },
      "NIFTY",
      65,
      new Date("2026-12-11T10:05:00+05:30"),
    );
    assert.equal(zeroIv?.rows[0]?.callIv, null);
    const book = parseIndBook({
      holdings: [{ investment_code: "INDS1", investment: "Example Ltd", total_units: 6, invested_amount: 600, market_value: 660, total_pnl: 60 }],
      derivative_positions: null,
      open_derivative_orders: [],
      asset_summary: { total_value: 660 },
    });
    assert.equal(book.rows.length, 1);
    assert.equal(book.rows[0]?.book, "equity");
    assert.equal(book.equityValue, 660);
    assert.equal(book.openOrderCount, 0);
    const csv = parseManualCsv("strike,call_bid,call_ask,put_bid,put_ask\n100,1,1.1,0.8,0.9");
    assert.equal(csv.length, 1);
    assert.equal(csv[0]?.callAsk, 1.1);
  });

  it("estimates option charges above zero", () => {
    const charge = roundTripCharges(
      [leg({ right: "call", side: "long", strike: 100, premium: 100 })],
      65,
      NSE_CHARGE_ESTIMATE,
    );
    assert.ok(charge.total > 20);
  });

  it("shows the weekly aspiration is outside the risk rules", () => {
    const view = weeklyPlausibility(10000, settings({ riskPerTrade: 0.005, weeklyTarget: 25000 }));
    assert.equal(view.plausible, false);
    assert.ok(view.optimisticWeek < 1000);
    assert.ok(view.requiredReturn > 2);
  });
});
