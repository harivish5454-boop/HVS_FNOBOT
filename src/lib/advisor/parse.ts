import type { Candle } from "./indicators.ts";
import type { ChainBook, ChainRow } from "./scan.ts";
import { marketClock } from "./contracts.ts";

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function isoExpiry(raw: string): string {
  if (/^\d{8}$/.test(raw)) return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  return raw;
}

function side(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
}

/** MCP gate payloads sometimes arrive as a JSON string or a content array. */
export function unwrapToolPayload(raw: unknown): unknown {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return unwrapToolPayload(JSON.parse(trimmed));
      } catch {
        return raw;
      }
    }
    return raw;
  }
  const body = side(raw);
  if (!body) return raw;
  if (Array.isArray(body.content)) {
    const text = body.content
      .map((part) => (side(part) && typeof side(part)?.text === "string" ? String(side(part)?.text) : ""))
      .join("\n")
      .trim();
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        return unwrapToolPayload(JSON.parse(text));
      } catch {
        return body;
      }
    }
  }
  return body;
}

export function parseIndChain(
  raw: unknown,
  underlying: "NIFTY" | "BANKNIFTY",
  fallbackLot: number,
  now = new Date(),
): ChainBook | null {
  const body = side(unwrapToolPayload(raw));
  if (!body) return null;
  const rowsRaw = Array.isArray(body.option_chain_data) ? body.option_chain_data : [];
  const entity = side(body.entity_details);
  const spot = num(entity?.live_price) ?? 0;
  const expiry = isoExpiry(String(body.selected_expiry ?? ""));
  const retrieved = typeof body.retrieved_at_ist === "string" ? body.retrieved_at_ist : null;
  const rows: ChainRow[] = [];
  let lot = fallbackLot;
  for (const item of rowsRaw) {
    const row = side(item);
    if (!row) continue;
    const strike = num(row.strike_price);
    if (strike == null) continue;
    const call = side(row.call_data);
    const put = side(row.put_data);
    const callLot = num(call?.lot_size);
    if (callLot && callLot > 0) lot = callLot;
    rows.push({
      strike,
      callBid: num(call?.buy_price) ?? num(call?.bp),
      callAsk: num(call?.sell_price) ?? num(call?.sp),
      putBid: num(put?.buy_price) ?? num(put?.bp),
      putAsk: num(put?.sell_price) ?? num(put?.sp),
      callOi: num(call?.oi),
      putOi: num(put?.oi),
      callIv: positive(call?.iv),
      putIv: positive(put?.iv),
      callDelta: num(call?.delta),
      putDelta: num(put?.delta),
      callGamma: num(call?.gamma),
      putGamma: num(put?.gamma),
      callTheta: num(call?.theta),
      putTheta: num(put?.theta),
      callVega: num(call?.vega),
      putVega: num(put?.vega),
      lotSize: callLot,
    });
  }
  if (!expiry || spot <= 0 || rows.length === 0) return null;
  const age = ageMinutes(retrieved, now);
  const clock = marketClock(now);
  return {
    underlying,
    expiry,
    spot,
    spotAt: typeof entity?.price_updated_at_ist === "string" ? entity.price_updated_at_ist : null,
    retrievedAt: retrieved,
    source: "indmoney-readonly",
    pcr: num(entity?.overall_pcr_string),
    rows: rows.sort((a, b) => a.strike - b.strike),
    stale: clock.phase !== "open" || age == null || age > 12,
    lotSize: lot,
  };
}

function positive(value: unknown): number | null {
  const parsed = num(value);
  return parsed != null && parsed > 0 ? parsed : null;
}

function ageMinutes(stamp: string | null, now: Date): number | null {
  if (!stamp) return null;
  const normalised = stamp.includes("T") ? stamp : stamp.replace(" ", "T") + "+05:30";
  const ms = new Date(normalised).getTime();
  if (!Number.isFinite(ms)) return null;
  return (now.getTime() - ms) / 60000;
}

export function parseIndCandles(raw: unknown): Candle[] {
  const body = side(unwrapToolPayload(raw));
  const list = Array.isArray(body?.candles) ? body.candles : [];
  const candles: Candle[] = [];
  for (const item of list) {
    const row = side(item);
    if (!row) continue;
    const close = num(row.close);
    const open = num(row.open);
    const high = num(row.high);
    const low = num(row.low);
    if (close == null || open == null || high == null || low == null) continue;
    const stamp = typeof row.datetime_ist === "string" ? row.datetime_ist.replace(" ", "T") + "+05:30" : "";
    const t = new Date(stamp).getTime();
    if (!Number.isFinite(t)) continue;
    candles.push({
      t,
      open,
      high,
      low,
      close,
      volume: num(row.volume) ?? 0,
    });
  }
  return candles;
}

export type BrokerRow = {
  id: string;
  instrument: string;
  book: "equity" | "derivative";
  quantity: number | null;
  average: number | null;
  value: number | null;
  pnl: number | null;
};

export function parseIndBook(raw: unknown): {
  rows: BrokerRow[];
  openOrderCount: number | null;
  equityValue: number | null;
} {
  const body = side(unwrapToolPayload(raw));
  if (!body) return { rows: [], openOrderCount: null, equityValue: null };
  const equity = Array.isArray(body.holdings) ? body.holdings : [];
  const derivatives = Array.isArray(body.derivative_positions) ? body.derivative_positions : [];
  const orders = Array.isArray(body.open_derivative_orders) ? body.open_derivative_orders : null;
  const rows: BrokerRow[] = [];
  for (const item of equity) {
    const row = side(item);
    if (!row) continue;
    const quantity = num(row.total_units);
    const invested = num(row.invested_amount);
    const value = num(row.market_value);
    if ((quantity ?? 0) === 0 && (value ?? 0) === 0) continue;
    rows.push({
      id: String(row.investment_code ?? row.investment ?? rows.length),
      instrument: String(row.investment ?? row.investment_code ?? "Equity"),
      book: "equity",
      quantity,
      average: quantity && invested != null && quantity !== 0 ? invested / quantity : num(row.unit_price),
      value,
      pnl: num(row.total_pnl),
    });
  }
  for (const item of derivatives) {
    const row = side(item);
    if (!row) continue;
    const quantity = num(row.quantity);
    if (quantity === 0) continue;
    const kind = String(row.instrument_type ?? "Derivative");
    const key = String(row.ind_stock_id ?? row.position_id ?? rows.length);
    rows.push({
      id: String(row.position_id ?? key),
      instrument: `${kind} ${key}`.trim(),
      book: "derivative",
      quantity,
      average: num(row.avg_price),
      value: null,
      pnl: num(row.realised_gains),
    });
  }
  const summary = side(body.asset_summary);
  return {
    rows: rows.slice(0, 40),
    openOrderCount: orders ? orders.length : null,
    equityValue: num(summary?.total_value),
  };
}

export type PublicQuote = {
  symbol: string;
  price: number | null;
  previous: number | null;
  time: number | null;
  candles: Candle[];
  error: string | null;
};

export function parseYahoo(symbol: string, raw: unknown): PublicQuote {
  const chart = side(side(raw)?.chart);
  const result = Array.isArray(chart?.result) ? side(chart.result[0]) : null;
  if (!result) {
    return { symbol, price: null, previous: null, time: null, candles: [], error: "No chart in the public feed." };
  }
  const meta = side(result.meta);
  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const indicators = side(result.indicators);
  const quoteList = indicators?.quote;
  const quote = Array.isArray(quoteList) ? side(quoteList[0]) : side(quoteList);
  const opens = Array.isArray(quote?.open) ? quote.open : [];
  const highs = Array.isArray(quote?.high) ? quote.high : [];
  const lows = Array.isArray(quote?.low) ? quote.low : [];
  const closes = Array.isArray(quote?.close) ? quote.close : [];
  const volumes = Array.isArray(quote?.volume) ? quote.volume : [];
  const candles: Candle[] = [];
  timestamps.forEach((stamp, index) => {
    const close = num(closes[index]);
    const open = num(opens[index]);
    const high = num(highs[index]);
    const low = num(lows[index]);
    const t = num(stamp);
    if (close == null || open == null || high == null || low == null || t == null) return;
    candles.push({ t: t * 1000, open, high, low, close, volume: num(volumes[index]) ?? 0 });
  });
  return {
    symbol,
    price: num(meta?.regularMarketPrice),
    previous: num(meta?.chartPreviousClose) ?? num(meta?.previousClose),
    time: num(meta?.regularMarketTime),
    candles,
    error: null,
  };
}

export function parseManualCsv(text: string): ChainRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const rows: ChainRow[] = [];
  for (const line of lines) {
    if (line.toLowerCase().startsWith("strike")) continue;
    const [strike, callBid, callAsk, putBid, putAsk, callOi, putOi] = line.split(",").map((part) => part.trim());
    const k = num(strike);
    if (k == null) continue;
    rows.push({
      strike: k,
      callBid: num(callBid),
      callAsk: num(callAsk),
      putBid: num(putBid),
      putAsk: num(putAsk),
      callOi: num(callOi),
      putOi: num(putOi),
      callIv: null,
      putIv: null,
      callDelta: null,
      putDelta: null,
      callGamma: null,
      putGamma: null,
      callTheta: null,
      putTheta: null,
      callVega: null,
      putVega: null,
      lotSize: null,
    });
  }
  return rows;
}

export function parseHistoryCsv(text: string): import("./backtest.ts").HistBar[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const bars: import("./backtest.ts").HistBar[] = [];
  for (const line of lines) {
    if (line.toLowerCase().startsWith("date")) continue;
    const [date, underlyingClose, expiry, strike, right, bid, ask, lotSize] = line.split(",").map((part) => part.trim());
    const close = num(underlyingClose);
    const k = num(strike);
    const b = num(bid);
    const a = num(ask);
    const lot = num(lotSize);
    if (!date || close == null || !expiry || k == null || (right !== "call" && right !== "put") || b == null || a == null || lot == null) {
      continue;
    }
    bars.push({ date, underlyingClose: close, expiry, strike: k, right, bid: b, ask: a, lotSize: lot });
  }
  return bars;
}
