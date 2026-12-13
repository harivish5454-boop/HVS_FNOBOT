/**
 * Lot sizes checked against secondary copies of the NSE contract list on
 * 11 Dec 2026 (NIFTY 65 also seen on the live NIFTY chain that day).
 * They are a starting point, not a hardcoded exchange feed. A loaded chain
 * lot size replaces them. Confirm on NSE before any real order.
 */
export type ContractSpec = {
  symbol: "NIFTY" | "BANKNIFTY" | "FINNIFTY" | "MIDCPNIFTY";
  name: string;
  lotSize: number;
  strikeStep: number;
  expiryStyle: string;
  indKey: string;
  yahoo: string;
};

export const CONTRACTS: ContractSpec[] = [
  {
    symbol: "NIFTY",
    name: "Nifty 50",
    lotSize: 65,
    strikeStep: 50,
    expiryStyle: "Weekly Tuesday, plus month-end. Holidays move the date.",
    indKey: "INDI00012",
    yahoo: "^NSEI",
  },
  {
    symbol: "BANKNIFTY",
    name: "Nifty Bank",
    lotSize: 30,
    strikeStep: 100,
    expiryStyle: "Monthly, last Tuesday. No weekly series in the Dec 2026 list.",
    indKey: "INDI00024",
    yahoo: "^NSEBANK",
  },
  {
    symbol: "FINNIFTY",
    name: "Nifty Financial Services",
    lotSize: 60,
    strikeStep: 50,
    expiryStyle: "Monthly, last Tuesday.",
    indKey: "",
    yahoo: "",
  },
  {
    symbol: "MIDCPNIFTY",
    name: "Nifty Midcap Select",
    lotSize: 120,
    strikeStep: 25,
    expiryStyle: "Monthly.",
    indKey: "",
    yahoo: "",
  },
];

export const SPEC_AS_OF = "2026-12-11";
export const VIX_IND_KEY = "INDI00318";

export function contractBySymbol(symbol: string): ContractSpec | undefined {
  return CONTRACTS.find((item) => item.symbol === symbol);
}

export function istDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function istClock(date = new Date()): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    day: "2-digit",
    month: "short",
  }).format(date);
}

export function istWeekKey(date = new Date()): string {
  const key = istDateKey(date);
  const utc = new Date(`${key}T00:00:00Z`);
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export type MarketClock = {
  phase: "weekend" | "before-open" | "open" | "after-close";
  label: string;
  holidayNote: string;
};

const HOLIDAY_NOTE =
  "A weekday clock is not an exchange calendar. Holidays are not fully encoded.";

export function marketClock(date = new Date()): MarketClock {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "";
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  const mins = hour * 60 + minute;
  if (weekday === "Sat" || weekday === "Sun") {
    return { phase: "weekend", label: "Weekend — NSE cash session closed", holidayNote: HOLIDAY_NOTE };
  }
  if (mins < 9 * 60 + 15) {
    return { phase: "before-open", label: "Before the 9:15 IST open", holidayNote: HOLIDAY_NOTE };
  }
  if (mins < 15 * 60 + 30) {
    return { phase: "open", label: "Inside the 9:15–15:30 IST window", holidayNote: HOLIDAY_NOTE };
  }
  return { phase: "after-close", label: "After the 15:30 IST close", holidayNote: HOLIDAY_NOTE };
}

export function yearsToExpiry(expiry: string, now = new Date()): number {
  const exp = new Date(`${expiry}T15:30:00+05:30`);
  const ms = exp.getTime() - now.getTime();
  if (!Number.isFinite(ms)) return 0;
  return ms / (365.25 * 24 * 60 * 60 * 1000);
}

export function inr(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export function compact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}
