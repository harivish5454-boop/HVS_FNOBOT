import type { Candle } from "./indicators.ts";

export type Rhyme = {
  date: string;
  priorReturn: number;
  nextReturn: number;
};

export type RhymeBook = {
  weekday: string;
  sessionDate: string | null;
  priorReturn: number | null;
  matches: Rhyme[];
  medianNext: number | null;
  upShare: number | null;
  note: string;
};

function istParts(t: number): { date: string; weekday: string } {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(t));
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "long" }).format(new Date(t));
  return { date, weekday };
}

/** Same weekday and a similar prior-day move. The next close is history, not a forecast. */
export function dayRhymes(candles: Candle[]): RhymeBook {
  const days = candles.filter((candle) => candle.close > 0 && candle.t > 0).slice().sort((a, b) => a.t - b.t);
  const empty = "Not enough daily history to rhyme a session. No path was invented.";
  if (days.length < 40) {
    return { weekday: "—", sessionDate: null, priorReturn: null, matches: [], medianNext: null, upShare: null, note: empty };
  }
  const last = days[days.length - 1];
  const prev = days[days.length - 2];
  if (!last || !prev || prev.close <= 0) {
    return { weekday: "—", sessionDate: null, priorReturn: null, matches: [], medianNext: null, upShare: null, note: empty };
  }
  const lastParts = istParts(last.t);
  const lastRet = (last.close - prev.close) / prev.close;
  const matches: Rhyme[] = [];
  for (let i = 1; i < days.length - 2; i++) {
    const day = days[i];
    const before = days[i - 1];
    const after = days[i + 1];
    if (!day || !before || !after || before.close <= 0 || day.close <= 0) continue;
    if (istParts(day.t).weekday !== lastParts.weekday) continue;
    const ret = (day.close - before.close) / before.close;
    if (Math.abs(ret - lastRet) > 0.004) continue;
    matches.push({
      date: istParts(day.t).date,
      priorReturn: ret,
      nextReturn: (after.close - day.close) / day.close,
    });
  }
  const nexts = matches.map((item) => item.nextReturn).sort((a, b) => a - b);
  const medianNext = nexts.length > 0 ? (nexts[Math.floor(nexts.length / 2)] ?? null) : null;
  const upShare = nexts.length > 0 ? nexts.filter((value) => value > 0).length / nexts.length : null;
  return {
    weekday: lastParts.weekday,
    sessionDate: lastParts.date,
    priorReturn: lastRet,
    matches: matches.slice(-12),
    medianNext,
    upShare,
    note:
      matches.length === 0
        ? "No prior session matched this weekday and this size of move within 0.4 percentage points. Nothing was filled in."
        : "Same weekday and a prior-day move within 0.4 percentage points. The bar is the next session's close, not a prediction.",
  };
}
