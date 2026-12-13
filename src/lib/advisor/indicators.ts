export type Candle = {
  t: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export function sma(values: number[], length: number): number | null {
  if (values.length < length || length <= 0) return null;
  const slice = values.slice(-length);
  return slice.reduce((sum, value) => sum + value, 0) / length;
}

export function ema(values: number[], length: number): number | null {
  if (values.length < length || length <= 0) return null;
  const k = 2 / (length + 1);
  let prev = sma(values.slice(0, length), length);
  if (prev == null) return null;
  for (let i = length; i < values.length; i++) {
    prev = (values[i] ?? prev) * k + prev * (1 - k);
  }
  return prev;
}

export function rsi(values: number[], length = 14): number | null {
  if (values.length <= length) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= length; i++) {
    const diff = (values[i] ?? 0) - (values[i - 1] ?? 0);
    if (diff >= 0) gain += diff;
    else loss -= diff;
  }
  gain /= length;
  loss /= length;
  for (let i = length + 1; i < values.length; i++) {
    const diff = (values[i] ?? 0) - (values[i - 1] ?? 0);
    gain = (gain * (length - 1) + Math.max(diff, 0)) / length;
    loss = (loss * (length - 1) + Math.max(-diff, 0)) / length;
  }
  if (loss === 0) return 100;
  const rs = gain / loss;
  return 100 - 100 / (1 + rs);
}

export function macd(values: number[]): { macd: number; signal: number; hist: number } | null {
  if (values.length < 35) return null;
  const line: number[] = [];
  for (let i = 26; i <= values.length; i++) {
    const fast = ema(values.slice(0, i), 12);
    const slow = ema(values.slice(0, i), 26);
    if (fast == null || slow == null) continue;
    line.push(fast - slow);
  }
  const signal = ema(line, 9);
  const last = line[line.length - 1];
  if (signal == null || last == null) return null;
  return { macd: last, signal, hist: last - signal };
}

export function atr(candles: Candle[], length = 14): number | null {
  if (candles.length <= length) return null;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    if (!cur || !prev) continue;
    trs.push(
      Math.max(
        cur.high - cur.low,
        Math.abs(cur.high - prev.close),
        Math.abs(cur.low - prev.close),
      ),
    );
  }
  return sma(trs, length);
}

export function bollinger(
  values: number[],
  length = 20,
  width = 2,
): { mid: number; upper: number; lower: number } | null {
  const mid = sma(values, length);
  if (mid == null) return null;
  const slice = values.slice(-length);
  const variance = slice.reduce((sum, value) => sum + (value - mid) ** 2, 0) / length;
  const sd = Math.sqrt(variance);
  return { mid, upper: mid + width * sd, lower: mid - width * sd };
}

export function vwap(candles: Candle[]): number | null {
  let pv = 0;
  let volume = 0;
  for (const candle of candles) {
    if (candle.volume <= 0) continue;
    const typical = (candle.high + candle.low + candle.close) / 3;
    pv += typical * candle.volume;
    volume += candle.volume;
  }
  if (volume <= 0) return null;
  return pv / volume;
}

export type Levels = {
  previousDayHigh: number | null;
  previousDayLow: number | null;
  previousWeekHigh: number | null;
  previousWeekLow: number | null;
};

export function sessionLevels(daily: Candle[], weekly: Candle[]): Levels {
  const prevDay = daily.length >= 2 ? daily[daily.length - 2] : null;
  const prevWeek = weekly.length >= 2 ? weekly[weekly.length - 2] : null;
  return {
    previousDayHigh: prevDay?.high ?? null,
    previousDayLow: prevDay?.low ?? null,
    previousWeekHigh: prevWeek?.high ?? null,
    previousWeekLow: prevWeek?.low ?? null,
  };
}

export type IndicatorPack = {
  last: number | null;
  sma20: number | null;
  ema20: number | null;
  rsi14: number | null;
  macd: { macd: number; signal: number; hist: number } | null;
  atr14: number | null;
  bollinger: { mid: number; upper: number; lower: number } | null;
  vwap: number | null;
};

export function packIndicators(candles: Candle[], withVwap = false): IndicatorPack {
  const closes = candles.map((candle) => candle.close);
  return {
    last: closes[closes.length - 1] ?? null,
    sma20: sma(closes, 20),
    ema20: ema(closes, 20),
    rsi14: rsi(closes, 14),
    macd: macd(closes),
    atr14: atr(candles, 14),
    bollinger: bollinger(closes, 20, 2),
    vwap: withVwap ? vwap(candles) : null,
  };
}
