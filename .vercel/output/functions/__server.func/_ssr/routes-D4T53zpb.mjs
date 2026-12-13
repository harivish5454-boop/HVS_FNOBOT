import { i as __toESM } from "../_runtime.mjs";
import { r as CONNECTOR_TOKEN_READY_EVENT } from "./types-D617htJ2.mjs";
import { b as require_jsx_runtime, q as require_react } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as TSS_SERVER_FUNCTION, r as getServerFnById, t as createServerFn } from "./ssr.mjs";
import { E as scanBook, O as weeklyPlausibility, S as parseManualCsv, T as roundTripCharges, a as ZERO_CHARGES, c as blackScholes, d as inr, f as isLooser, g as liquidationValue, h as istWeekKey, k as yearsToExpiry, l as contractBySymbol, m as istDateKey, n as INITIAL_SETTINGS, p as istClock, r as NSE_CHARGE_ESTIMATE, s as assess, u as entryCashflow, v as parseHistoryCsv, w as replayNav } from "./scan-C21mE7Wd.mjs";
import { a as string, i as object, t as boolean } from "../_libs/zod.mjs";
import { n as persist, r as create, t as createJSONStorage } from "../_libs/zustand.mjs";
import { a as ResponsiveContainer, i as Area, n as YAxis, o as Tooltip, r as XAxis, t as AreaChart } from "../_libs/recharts+[...].mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/routes-D4T53zpb.js
var import_react = /* @__PURE__ */ __toESM(require_react());
var import_jsx_runtime = require_jsx_runtime();
function isLoginRequired(result) {
	return result.ok === false && result.loginRequired === true;
}
function isFramed() {
	try {
		return window.self !== window.top;
	} catch {
		return true;
	}
}
function redirectToLoginIfRequired(result) {
	if (!isLoginRequired(result)) return false;
	const url = result.loginUrl;
	if (!url) return false;
	if (typeof window === "undefined") return false;
	if (isFramed()) {
		const opened = window.open(url, "_blank");
		if (opened) {
			opened.opener = null;
			return true;
		}
	}
	window.location.assign(url);
	return true;
}
var createSsrRpc = (functionId) => {
	const url = "/_serverFn/" + functionId;
	const serverFnMeta = { id: functionId };
	const fn = async (...args) => {
		return (await getServerFnById(functionId, { origin: "server" }))(...args);
	};
	return Object.assign(fn, {
		url,
		serverFnMeta,
		[TSS_SERVER_FUNCTION]: true
	});
};
var getConnectorReadiness = createServerFn({ method: "POST" }).handler(createSsrRpc("ac303419f3bd6f94ee837f95e91005a600278deed4876cb96a25aa0d69185951"));
var READINESS_PROBE_DELAYS_MS = [
	1e3,
	2e3,
	3e3,
	5e3
];
var READINESS_PROBE_MAX_TOTAL_MS = 18e4;
function readinessProbeDelayMs(attempt) {
	return READINESS_PROBE_DELAYS_MS[Math.min(Math.max(attempt, 0), READINESS_PROBE_DELAYS_MS.length - 1)];
}
function readinessProbeExhausted(startedAtMs, nowMs) {
	return nowMs - startedAtMs >= READINESS_PROBE_MAX_TOTAL_MS;
}
var READINESS_PROBE_TIMEOUT_MS = 1e4;
function withTimeout(promise, ms) {
	return new Promise((resolve) => {
		const timer = setTimeout(() => resolve(null), ms);
		const settle = (value) => {
			clearTimeout(timer);
			resolve(value);
		};
		promise.then(settle, () => settle(null));
	});
}
async function isConnectorReady() {
	return (await withTimeout(getConnectorReadiness(), READINESS_PROBE_TIMEOUT_MS))?.ready === true;
}
/**
* While `waiting` is true (a connector call returned `pending`), probes the
* server for the connector token and calls `refetch` once it is present. The
* probe is a header check on the app's own server — it never reaches the gate.
* A `connector-token-ready` bridge event from the Grok preview chrome triggers
* `refetch` immediately. A top-level page (download/export, local dev, the
* sandbox's own `npm run preview`) is not framed by any preview, so no token
* can ever arrive: the hook reports `not_embedded` without probing. Any framed
* page probes, even when the parent origin cannot be resolved (empty referrer,
* no `ancestorOrigins`): the token comes through the preview proxy, and the
* bridge event is only the faster signal.
*/
function useRefetchWhenConnectorReady(waiting, refetch) {
	const refetchRef = (0, import_react.useRef)(refetch);
	const [timedOut, setTimedOut] = (0, import_react.useState)(false);
	const [notEmbedded, setNotEmbedded] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		refetchRef.current = refetch;
	}, [refetch]);
	(0, import_react.useEffect)(() => {
		if (!waiting) return;
		if (!isFramed()) {
			setNotEmbedded(true);
			return () => setNotEmbedded(false);
		}
		let cancelled = false;
		let refetching = false;
		let attempt = 0;
		let timer;
		const startedAt = Date.now();
		const runRefetch = async () => {
			if (refetching) return;
			refetching = true;
			try {
				await refetchRef.current();
			} catch {} finally {
				refetching = false;
			}
		};
		const schedule = () => {
			timer = setTimeout(probe, readinessProbeDelayMs(attempt));
			attempt += 1;
		};
		const probe = async () => {
			if (cancelled || readinessProbeExhausted(startedAt, Date.now())) return;
			const ready = await isConnectorReady();
			if (cancelled) return;
			if (ready) await runRefetch();
			if (!cancelled) schedule();
		};
		const onTokenReady = () => {
			runRefetch();
		};
		const deadline = setTimeout(() => {
			if (!cancelled) setTimedOut(true);
		}, READINESS_PROBE_MAX_TOTAL_MS);
		window.addEventListener(CONNECTOR_TOKEN_READY_EVENT, onTokenReady);
		schedule();
		return () => {
			cancelled = true;
			clearTimeout(deadline);
			if (timer !== void 0) clearTimeout(timer);
			window.removeEventListener(CONNECTOR_TOKEN_READY_EVENT, onTokenReady);
			setTimedOut(false);
		};
	}, [waiting]);
	if (!waiting) return "idle";
	if (notEmbedded) return "not_embedded";
	return timedOut ? "timed_out" : "waiting";
}
function sma(values, length) {
	if (values.length < length || length <= 0) return null;
	return values.slice(-length).reduce((sum, value) => sum + value, 0) / length;
}
function ema(values, length) {
	if (values.length < length || length <= 0) return null;
	const k = 2 / (length + 1);
	let prev = sma(values.slice(0, length), length);
	if (prev == null) return null;
	for (let i = length; i < values.length; i++) prev = (values[i] ?? prev) * k + prev * (1 - k);
	return prev;
}
function rsi(values, length = 14) {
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
	return 100 - 100 / (1 + gain / loss);
}
function macd(values) {
	if (values.length < 35) return null;
	const line = [];
	for (let i = 26; i <= values.length; i++) {
		const fast = ema(values.slice(0, i), 12);
		const slow = ema(values.slice(0, i), 26);
		if (fast == null || slow == null) continue;
		line.push(fast - slow);
	}
	const signal = ema(line, 9);
	const last = line[line.length - 1];
	if (signal == null || last == null) return null;
	return {
		macd: last,
		signal,
		hist: last - signal
	};
}
function atr(candles, length = 14) {
	if (candles.length <= length) return null;
	const trs = [];
	for (let i = 1; i < candles.length; i++) {
		const cur = candles[i];
		const prev = candles[i - 1];
		if (!cur || !prev) continue;
		trs.push(Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close)));
	}
	return sma(trs, length);
}
function bollinger(values, length = 20, width = 2) {
	const mid = sma(values, length);
	if (mid == null) return null;
	const variance = values.slice(-length).reduce((sum, value) => sum + (value - mid) ** 2, 0) / length;
	const sd = Math.sqrt(variance);
	return {
		mid,
		upper: mid + width * sd,
		lower: mid - width * sd
	};
}
function vwap(candles) {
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
function sessionLevels(daily, weekly) {
	const prevDay = daily.length >= 2 ? daily[daily.length - 2] : null;
	const prevWeek = weekly.length >= 2 ? weekly[weekly.length - 2] : null;
	return {
		previousDayHigh: prevDay?.high ?? null,
		previousDayLow: prevDay?.low ?? null,
		previousWeekHigh: prevWeek?.high ?? null,
		previousWeekLow: prevWeek?.low ?? null
	};
}
function packIndicators(candles, withVwap = false) {
	const closes = candles.map((candle) => candle.close);
	return {
		last: closes[closes.length - 1] ?? null,
		sma20: sma(closes, 20),
		ema20: ema(closes, 20),
		rsi14: rsi(closes, 14),
		macd: macd(closes),
		atr14: atr(candles, 14),
		bollinger: bollinger(closes, 20, 2),
		vwap: withVwap ? vwap(candles) : null
	};
}
var seed = () => ({
	id: "seed",
	at: "2026-12-11T00:00:00+05:30",
	kind: "seed",
	amount: 1e4,
	note: "Initial simulated capital. Not a trading profit."
});
function empty() {
	return {
		ledger: [seed()],
		settings: INITIAL_SETTINGS,
		baseline: {
			date: "",
			week: "",
			sodEquity: 1e4,
			sowEquity: 1e4,
			sodPerformance: 0,
			sowPerformance: 0
		},
		peakNav: 1,
		papers: [],
		observedDays: [],
		incidents: [],
		audits: [],
		haltAck: true,
		lastSeenAt: null,
		snapshots: []
	};
}
function flowsOf(ledger) {
	return ledger.map((item) => {
		if (item.kind === "withdrawal") return {
			kind: "contribution",
			amount: -Math.abs(item.amount),
			at: item.at
		};
		if (item.kind === "cost") return {
			kind: "performance",
			amount: -Math.abs(item.amount),
			at: item.at
		};
		if (item.kind === "seed" || item.kind === "deposit") return {
			kind: "contribution",
			amount: item.amount,
			at: item.at
		};
		return {
			kind: "performance",
			amount: item.amount,
			at: item.at
		};
	});
}
function unrealisedOf(papers) {
	return papers.filter((paper) => paper.status === "open").reduce((sum, paper) => sum + paper.markCash + paper.entryCash, 0);
}
function pushIncident(list, kind, detail) {
	return [{
		id: crypto.randomUUID(),
		at: (/* @__PURE__ */ new Date()).toISOString(),
		kind,
		detail
	}, ...list].slice(0, 80);
}
var useDesk = create()(persist((set, get) => ({
	...empty(),
	noteSession: () => {
		const state = get();
		const now = /* @__PURE__ */ new Date();
		const date = istDateKey(now);
		const week = istWeekKey(now);
		const unrealised = unrealisedOf(state.papers);
		const nav = replayNav(flowsOf(state.ledger), unrealised, state.peakNav);
		const trading = nav.equity - nav.contributions;
		let baseline = state.baseline;
		let incidents = state.incidents;
		if (baseline.date !== date) baseline = {
			...baseline,
			date,
			sodEquity: nav.equity,
			sodPerformance: trading
		};
		if (baseline.week !== week) baseline = {
			...baseline,
			week,
			sowEquity: nav.equity,
			sowPerformance: trading
		};
		if (state.lastSeenAt) {
			if (now.getTime() - new Date(state.lastSeenAt).getTime() > 3e5) incidents = pushIncident(incidents, "GAP", "The desk was closed or in the background. Nothing was monitored during that gap.");
		}
		const observed = state.observedDays.includes(date) ? state.observedDays : [...state.observedDays, date];
		set({
			baseline,
			incidents,
			observedDays: observed,
			lastSeenAt: now.toISOString(),
			peakNav: Math.max(state.peakNav, nav.peakNav)
		});
	},
	deposit: (amount, note) => {
		if (!Number.isFinite(amount) || amount <= 0) return "Enter a deposit above zero.";
		const item = {
			id: crypto.randomUUID(),
			at: (/* @__PURE__ */ new Date()).toISOString(),
			kind: "deposit",
			amount,
			note: note || "Deposit. Not a trading profit."
		};
		set((state) => ({
			ledger: [...state.ledger, item],
			audits: pushIncident(state.audits, "DEPOSIT", `Deposit ${amount}. High-water mark is not reset.`)
		}));
		return null;
	},
	withdraw: (amount, equity) => {
		if (!Number.isFinite(amount) || amount <= 0) return "Enter a withdrawal above zero.";
		if (amount > equity) return "Withdrawal is above current equity.";
		const item = {
			id: crypto.randomUUID(),
			at: (/* @__PURE__ */ new Date()).toISOString(),
			kind: "withdrawal",
			amount,
			note: "Withdrawal. Not a trading loss."
		};
		set((state) => ({
			ledger: [...state.ledger, item],
			audits: pushIncident(state.audits, "WITHDRAWAL", `Withdrawal ${amount}.`)
		}));
		return null;
	},
	applySettings: (next, phrase) => {
		const current = get().settings;
		if (isLooser(next, current) && phrase.trim().toUpperCase() !== "LOOSEN RISK") return "Type LOOSEN RISK to confirm a looser limit. It will be audited.";
		set((state) => ({
			settings: next,
			audits: pushIncident(state.audits, "SETTINGS", isLooser(next, current) ? "Risk limits were loosened after confirmation." : "Risk limits were updated.")
		}));
		return null;
	},
	acknowledgeHalt: () => {
		set((state) => ({
			haltAck: true,
			audits: pushIncident(state.audits, "REVIEW", "You acknowledged a halt review. This does not close any real broker position.")
		}));
	},
	openPaper: (report, entryCash, markCash, charges) => {
		if (report.status !== "VALIDATED_ADVISORY_SETUP") return "Only a validated advisory setup can be booked, and even then it is simulated.";
		if (!get().haltAck) return "The desk is waiting on a review.";
		const paper = {
			id: crypto.randomUUID(),
			openedAt: (/* @__PURE__ */ new Date()).toISOString(),
			closedAt: null,
			report,
			entryCash,
			markCash,
			status: "open",
			realised: null
		};
		const cost = charges > 0 ? {
			id: crypto.randomUUID(),
			at: (/* @__PURE__ */ new Date()).toISOString(),
			kind: "cost",
			amount: charges,
			note: "Estimated entry charges on a simulated fill. Not a broker debit."
		} : null;
		set((state) => ({
			papers: [paper, ...state.papers],
			ledger: cost ? [...state.ledger, cost] : state.ledger,
			incidents: pushIncident(state.incidents, "PAPER", "Simulated entry recorded. No broker order was sent.")
		}));
		return null;
	},
	markPaper: (id, markCash) => {
		set((state) => ({ papers: state.papers.map((paper) => paper.id === id && paper.status === "open" ? {
			...paper,
			markCash
		} : paper) }));
	},
	closePaper: (id, markCash, exitCharges) => {
		const paper = get().papers.find((item) => item.id === id && item.status === "open");
		if (!paper) return "That simulated position is not open.";
		const realised = markCash + paper.entryCash;
		const stamp = (/* @__PURE__ */ new Date()).toISOString();
		set((state) => ({
			papers: state.papers.map((item) => item.id === id ? {
				...item,
				status: "closed",
				closedAt: stamp,
				markCash,
				realised
			} : item),
			ledger: [
				...state.ledger,
				{
					id: crypto.randomUUID(),
					at: stamp,
					kind: "realised",
					amount: realised,
					note: "Simulated close. Not a broker fill."
				},
				...exitCharges > 0 ? [{
					id: crypto.randomUUID(),
					at: stamp,
					kind: "cost",
					amount: exitCharges,
					note: "Estimated exit charges on a simulated close."
				}] : []
			]
		}));
		return null;
	},
	rememberPeak: (peak, equity, nav) => {
		const state = get();
		const last = state.snapshots[state.snapshots.length - 1];
		const snapshot = !last || Math.abs(last.equity - equity) > .5 ? [...state.snapshots, {
			at: (/* @__PURE__ */ new Date()).toISOString(),
			equity,
			nav
		}].slice(-240) : state.snapshots;
		if (peak > state.peakNav + 1e-9 || snapshot !== state.snapshots) set({
			peakNav: Math.max(state.peakNav, peak),
			snapshots: snapshot
		});
	},
	resetDesk: (phrase) => {
		if (phrase.trim().toUpperCase() !== "RESET PAPER DESK") return "Type RESET PAPER DESK to wipe the local simulation.";
		set({
			...empty(),
			audits: pushIncident(get().audits, "RESET", "Local paper desk reset. Real broker positions were not touched.")
		});
		return null;
	},
	flagHalt: (reason) => {
		if (!get().haltAck) return;
		set((state) => ({
			haltAck: false,
			incidents: pushIncident(state.incidents, "HALT", reason)
		}));
	}
}), {
	name: "prahar-desk-v1",
	storage: createJSONStorage(() => localStorage),
	skipHydration: true,
	partialize: (state) => ({
		ledger: state.ledger,
		settings: state.settings,
		baseline: state.baseline,
		peakNav: state.peakNav,
		papers: state.papers,
		observedDays: state.observedDays,
		incidents: state.incidents,
		audits: state.audits,
		haltAck: state.haltAck,
		lastSeenAt: state.lastSeenAt,
		snapshots: state.snapshots
	})
}));
var loadPublicFeed = createServerFn({ method: "POST" }).handler(createSsrRpc("71e65bfb6f38399f864b016fc7adf06e469a30cfe7fec5d5e804ee7681de9652"));
var loadIndFeed = createServerFn({ method: "POST" }).validator((input) => object({ includePositions: boolean() }).parse(input ?? { includePositions: false })).handler(createSsrRpc("00892f037492a4457c947b82debbe0966bef2e6e260caacb50e9ae5a091634c3"));
var askSchema = object({
	question: string().max(600),
	context: string().max(4e3),
	engineBlocked: boolean()
});
var askDesk = createServerFn({ method: "POST" }).validator((input) => askSchema.parse(input)).handler(createSsrRpc("33fb416a294b12360139b5072a14e6e601d62eba5f86e262a9641ee6b0bd8cda"));
/**
* Long-call rule using only same-day option quotes and prior underlying closes.
* If that day's option row is missing, the day is skipped. A later chain is never reused.
*/
function runBacktest(bars, schedule = ZERO_CHARGES) {
	const assumptions = [
		"This is not a live track record.",
		"Missing historical option quotes are skipped. Today's chain is never used as a substitute.",
		"The rule is a fixed long-call illustration for the engine, not an optimised strategy.",
		"Fills use the ask to enter and the bid to exit. That is still an assumption, not a tape."
	];
	if (bars.length === 0) return {
		status: "BLOCKED",
		reason: "No historical option file is loaded. No performance number is shown.",
		assumptions,
		inSample: {
			trades: 0,
			pnl: 0
		},
		outOfSample: {
			trades: 0,
			pnl: 0
		},
		trades: []
	};
	const dates = [...new Set(bars.map((bar) => bar.date))].sort();
	const closeByDate = /* @__PURE__ */ new Map();
	for (const bar of bars) closeByDate.set(bar.date, bar.underlyingClose);
	const closes = dates.map((date) => closeByDate.get(date) ?? 0);
	const split = Math.floor(dates.length * .7);
	const trades = [];
	for (let i = 0; i < dates.length - 1; i++) {
		const date = dates[i];
		if (!date) continue;
		const history = closes.slice(0, i + 1);
		const average = sma(history, 20);
		const spot = history[history.length - 1] ?? 0;
		if (average == null || spot <= average) continue;
		const dayBars = bars.filter((bar) => bar.date === date && bar.right === "call");
		if (dayBars.length === 0) continue;
		const chosen = [...dayBars].sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))[0];
		if (!chosen || chosen.ask <= 0) continue;
		const later = dates.slice(i + 1);
		let exitBar = null;
		let exitDate = "";
		for (const next of later) {
			const match = bars.find((bar) => bar.date === next && bar.right === chosen.right && bar.strike === chosen.strike && bar.expiry === chosen.expiry && bar.bid > 0);
			if (match) {
				exitBar = match;
				exitDate = next;
				break;
			}
		}
		if (!exitBar) continue;
		const leg = {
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
			premiumSource: "chain"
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
			sample: i < split ? "in-sample" : "out-of-sample"
		});
	}
	const sum = (sample) => trades.filter((trade) => trade.sample === sample).reduce((total, trade) => total + trade.pnl, 0);
	return {
		status: "RAN",
		reason: "Ran only on the rows you supplied. This is not NSE history unless you imported it.",
		assumptions,
		inSample: {
			trades: trades.filter((trade) => trade.sample === "in-sample").length,
			pnl: sum("in-sample")
		},
		outOfSample: {
			trades: trades.filter((trade) => trade.sample === "out-of-sample").length,
			pnl: sum("out-of-sample")
		},
		trades
	};
}
function Button({ tone = "ghost", className = "", ...props }) {
	const tones = {
		brass: "bg-brass text-brass-ink",
		ghost: "bg-surface-2 text-fg border border-line",
		danger: "bg-down text-bg"
	}[tone];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
		className: `min-h-11 rounded-lg px-3 text-sm font-medium disabled:opacity-50 ${tones} ${className}`,
		...props
	});
}
function Panel({ title, children, action }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
		className: "rounded-lg border border-line bg-surface p-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-3 flex items-start justify-between gap-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "font-serif text-xl text-fg",
				children: title
			}), action]
		}), children]
	});
}
function Stat({ label, value, hint }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-lg border border-line bg-surface-2 p-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs uppercase tracking-wide text-muted",
				children: label
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-lg font-medium tabular-nums text-fg",
				children: value
			}),
			hint ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-xs text-muted",
				children: hint
			}) : null
		]
	});
}
var STATUS = {
	NO_TRADE: "No trade",
	VALIDATED_ADVISORY_SETUP: "Validated advisory setup",
	WATCHLIST: "Watchlist",
	RESEARCH_CANDIDATE: "Research candidate",
	INVALIDATED: "Invalidated"
};
function tone(status) {
	if (status === "NO_TRADE") return "text-brass";
	if (status === "VALIDATED_ADVISORY_SETUP") return "text-up";
	if (status === "INVALIDATED") return "text-down";
	return "text-fg";
}
function overlayQuote(quote, price) {
	if (!quote || price == null) return quote;
	return {
		...quote,
		price,
		error: null
	};
}
function QuoteCard({ title, quote, note }) {
	const change = quote?.price != null && quote.previous != null && quote.previous !== 0 ? (quote.price - quote.previous) / quote.previous * 100 : null;
	const digits = quote?.price != null && quote.price < 100 ? 2 : 1;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-lg border border-line bg-surface p-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs uppercase tracking-wide text-muted",
				children: title
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 font-serif text-3xl tabular-nums text-fg",
				children: quote?.price != null ? quote.price.toLocaleString("en-IN", {
					maximumFractionDigits: digits,
					minimumFractionDigits: digits
				}) : "—"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: `mt-1 text-sm tabular-nums ${change != null && change < 0 ? "text-down" : "text-up"}`,
				children: change == null ? "No change computed" : `${change > 0 ? "+" : ""}${change.toFixed(2)}% vs previous close`
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-xs text-muted",
				children: quote?.error ?? note
			})
		]
	});
}
function ReportCard({ report, onPaper }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
		className: "rounded-lg border border-line bg-surface-2 p-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: `text-sm font-medium ${tone(report.status)}`,
				children: STATUS[report.status]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "mt-1 font-serif text-2xl text-fg",
				children: report.strategy
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-sm text-muted",
				children: [
					report.underlying,
					" · ",
					report.expiry,
					" · ",
					report.direction
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-3 text-sm text-fg",
				children: report.rationale
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-3 grid grid-cols-2 gap-2 text-sm",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Max loss ", Number.isFinite(report.maxLoss) ? inr(report.maxLoss) : "Undefined"] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Max profit ", report.maxProfit == null ? "Undefined" : inr(report.maxProfit)] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Capital ", inr(report.capitalRequired)] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Charges est. ", inr(report.charges)] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Rupee delta ", report.rupeeDelta == null ? "—" : inr(report.rupeeDelta, 1)] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Reward/risk ", report.rewardRisk == null ? "—" : report.rewardRisk.toFixed(2)] })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-3 text-sm text-muted",
				children: ["Entry: ", report.entryText]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-sm text-muted",
				children: report.stopPlan
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-sm text-muted",
				children: ["Spread: ", report.spreadText]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-sm text-muted",
				children: ["IV: ", report.ivText]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-sm text-muted",
				children: [
					"Theta ",
					report.theta == null ? "—" : inr(report.theta, 0),
					" /day · Vega ",
					report.vega == null ? "—" : report.vega.toFixed(2),
					" · Gamma",
					" ",
					report.gamma == null ? "—" : report.gamma.toFixed(4)
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 text-xs text-muted",
				children: report.greekSource
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-2 text-sm text-fg",
				children: [
					report.support,
					". ",
					report.resistance,
					"."
				]
			}),
			report.blockers.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
				className: "mt-3 list-disc pl-5 text-sm text-down",
				children: report.blockers.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: item }, item))
			}) : null,
			report.scenarios.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-3 overflow-x-auto",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
					className: "w-full text-left text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
						className: "text-muted",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "py-1 pr-3",
								children: "Underlying"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "py-1 pr-3",
								children: "Model value"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "py-1",
								children: "Model P&L"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: report.scenarios.map((scene) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
						className: "border-t border-line",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "py-1 pr-3 tabular-nums",
								children: scene.underlying.toFixed(1)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "py-1 pr-3 tabular-nums",
								children: scene.package == null ? "—" : inr(scene.package)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "py-1 tabular-nums",
								children: scene.pnl == null ? "—" : inr(scene.pnl)
							})
						]
					}, `${scene.label}-${scene.underlying}`)) })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-1 text-xs text-muted",
					children: report.scenarios[0]?.note
				})]
			}) : null,
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-3 text-xs text-brass",
				children: report.banner
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-xs text-muted",
				children: [
					report.probabilityNote,
					" Confidence: ",
					report.confidence,
					"."
				]
			}),
			onPaper && report.status === "VALIDATED_ADVISORY_SETUP" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
				className: "mt-3",
				tone: "brass",
				onClick: () => onPaper(report),
				children: "Book as paper only"
			}) : null
		]
	});
}
function Screens(props) {
	if (props.view === "market") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Market, { ...props });
	if (props.view === "setups") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Setups, { ...props });
	if (props.view === "lab") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Lab, { ...props });
	if (props.view === "paper") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Paper, { ...props });
	if (props.view === "capital") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Capital, { ...props });
	if (props.view === "safety") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Safety, { ...props });
	if (props.view === "method") return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Method, {});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Overview, { ...props });
}
function Overview(props) {
	const plan = weeklyPlausibility(props.risk.equity, props.settings);
	const lead = props.reports[0];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Simulated equity",
						value: inr(props.risk.equity),
						hint: "Deposits are not profit"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Risk budget",
						value: inr(props.risk.riskBudget),
						hint: "0.5% of equity, one idea"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Day result",
						value: inr(props.risk.dayPnl),
						hint: `Limit ${inr(props.risk.dayLimit)} of start-of-day`
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
						label: "Drawdown",
						value: `${(props.risk.drawdown * 100).toFixed(1)}%`,
						hint: "Deposits do not reset the peak"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: lead ? STATUS[lead.status] : "No trade",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-fg",
						children: lead?.rationale ?? "No chain is loaded, so there is no setup. Standing aside is the position until a defined-risk idea fits the budget."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2 text-sm text-muted",
						children: [
							"Paper observation day ",
							props.paperDays,
							" of 60. The count is a log, not permission to treat a result as durable."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-3 text-xs text-brass",
						children: "ADVISORY ONLY — USER MUST VERIFY AND EXECUTE MANUALLY."
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: "INDmoney book",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-fg",
					children: props.ind?.ok ? `Read-only. Cash equity ${props.ind.equityValue == null ? "not loaded" : inr(props.ind.equityValue)}. Open derivative legs ${props.ind.positions?.filter((row) => row.book === "derivative").length ?? 0}. Open derivative orders ${props.ind.openOrderCount ?? "—"}.` : props.ind?.pending ? "Waiting for the read-only grant. The book is not guessed." : "The connection has not returned a snapshot yet."
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-xs text-muted",
					children: "This figure is your INDmoney Indian-stocks value, not the paper desk. Nothing here can be sold from Prahari."
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: "Weekly aspiration",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-fg",
					children: plan.narrative
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mt-2 text-sm text-muted",
					children: [
						"Equity that would make that perfect week equal the aspiration, still assuming no losses:",
						" ",
						plan.equityForTarget == null ? "—" : inr(plan.equityForTarget),
						". That is arithmetic, not a target the desk will chase."
					]
				})]
			})
		]
	});
}
function Market(props) {
	const pack = packIndicators(props.candles, true);
	const daily = packIndicators(props.daily, false);
	const levels = sessionLevels(props.daily, props.weekly);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					tone: "brass",
					disabled: props.busy !== null,
					onClick: props.onPublic,
					children: props.busy === "public" ? "Refreshing public feed…" : "Refresh delayed public feed"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					disabled: props.busy !== null,
					onClick: () => props.onInd(true),
					children: props.busy === "ind" ? "Reading INDmoney…" : "Refresh INDmoney snapshot"
				})]
			}),
			props.feedError ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-down",
				children: props.feedError
			}) : null,
			props.ind?.pending ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-muted",
				children: props.ind.error
			}) : props.ind?.error ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-down",
				children: props.ind.error
			}) : null,
			props.ind?.note ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-xs text-muted",
				children: props.ind.note
			}) : null,
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 lg:grid-cols-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(QuoteCard, {
						title: "Nifty 50",
						quote: overlayQuote(props.feed?.nifty, props.ind?.niftySpot),
						note: props.ind?.nifty ? `INDmoney snapshot. Expiry ${props.ind.nifty.expiry}, lot ${props.ind.nifty.lotSize}. Change uses the delayed public previous close.` : "Delayed public index points. Not an exchange tick and not an option price."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(QuoteCard, {
						title: "Nifty Bank",
						quote: overlayQuote(props.feed?.bank, props.ind?.bankSpot),
						note: props.ind?.bank ? `INDmoney snapshot. Expiry ${props.ind.bank.expiry}, lot ${props.ind.bank.lotSize}.` : "Delayed public index points."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(QuoteCard, {
						title: "India VIX",
						quote: props.feed?.vix,
						note: props.ind?.vix != null ? `INDmoney read ${props.ind.vix.toFixed(2)} when that snapshot loaded.` : "Index points, not a rupee price."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(QuoteCard, {
						title: "S&P 500",
						quote: props.feed?.spx,
						note: "US index points, previous session context. Not a reason to trade an Indian option."
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: "Nifty indicators",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid grid-cols-2 gap-3 text-sm lg:grid-cols-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["RSI 14 ", pack.rsi14?.toFixed(1) ?? daily.rsi14?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["EMA 20 ", pack.ema20?.toFixed(1) ?? daily.ema20?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["ATR 14 ", pack.atr14?.toFixed(1) ?? daily.atr14?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Session VWAP ", pack.vwap?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Prior day high ", levels.previousDayHigh?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Prior day low ", levels.previousDayLow?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Prior week high ", levels.previousWeekHigh?.toFixed(1) ?? "—"] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: ["Prior week low ", levels.previousWeekLow?.toFixed(1) ?? "—"] })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-3 text-xs text-muted",
						children: [
							"Breadth, participant flow, and a full stock futures scan are not in this feed. They are not filled in with guesses. MACD histogram ",
							daily.macd ? daily.macd.hist.toFixed(1) : "—",
							". Bollinger mid ",
							daily.bollinger?.mid.toFixed(1) ?? "—",
							"."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2 text-xs text-muted",
						children: [
							props.feed ? `Public feed fetched ${new Date(props.feed.fetchedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}. ${props.feed.clock}.` : "Public feed has not loaded.",
							" ",
							"A holiday can fall on a weekday. The clock does not know the exchange calendar."
						]
					})
				]
			})
		]
	});
}
function Setups(props) {
	const [question, setQuestion] = (0, import_react.useState)("");
	const lead = props.reports[0];
	const blocked = !props.risk.newAdviceAllowed || !lead || lead.status !== "VALIDATED_ADVISORY_SETUP";
	const context = [
		`Equity ${props.risk.equity.toFixed(0)}. Risk budget ${props.risk.riskBudget.toFixed(0)}. New advice allowed: ${props.risk.newAdviceAllowed}.`,
		`Engine stance: ${lead?.status ?? "NO_TRADE"}. ${lead?.rationale ?? "No chain."}`,
		props.risk.reasons.join(" ")
	].join("\n");
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Chain scan",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-muted",
					children: "The scan prices one lot of long options and defined-risk verticals. Naked shorts are discarded. A cheap premium is not enough: maximum loss has to fit the budget."
				}),
				props.ind?.nifty ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mb-3 text-sm text-fg",
					children: [
						"Nifty spot ",
						inr(props.ind.nifty.spot, 2),
						" · expiry ",
						props.ind.nifty.expiry,
						" · lot ",
						props.ind.nifty.lotSize,
						" · PCR",
						" ",
						props.ind.nifty.pcr ?? "—",
						". A vendor PCR label is not a signal. Data ",
						props.ind.nifty.stale ? "is not fresh enough for a validated setup." : "is inside the freshness window."
					]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-muted",
					children: "Load a read-only chain from Market, or build a manual one in the lab."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid gap-3",
					children: props.reports.map((report) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReportCard, {
						report,
						onPaper: props.onPaper
					}, report.id))
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Grok commentary",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-muted",
					children: "Grok can explain the engine. It cannot change the budget, invent a fill, or send an order. This button is the only time a model is called."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: question,
					onChange: (event) => setQuestion(event.target.value),
					placeholder: "Optional note. Headlines you paste are untrusted."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					className: "mt-3",
					tone: "brass",
					disabled: props.busy !== null,
					onClick: () => props.onAsk(question, context, blocked),
					children: props.busy === "grok" ? "Asking…" : "Ask Grok to comment"
				}),
				props.commentError ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 text-sm text-down",
					children: props.commentError
				}) : null,
				props.comment ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 text-sm text-fg",
					children: props.comment
				}) : null
			]
		})]
	});
}
function modelRows(spot, step, expiry) {
	const years = Math.max(yearsToExpiry(expiry), 1 / 365);
	const atm = Math.round(spot / step) * step;
	const rows = [];
	for (let i = -4; i <= 4; i++) {
		const strike = atm + i * step;
		const call = blackScholes({
			spot,
			strike,
			rate: .065,
			dividend: .012,
			vol: .16,
			years,
			right: "call"
		});
		const put = blackScholes({
			spot,
			strike,
			rate: .065,
			dividend: .012,
			vol: .16,
			years,
			right: "put"
		});
		if (!call || !put) continue;
		rows.push({
			strike,
			callBid: call.price * .99,
			callAsk: call.price * 1.01,
			putBid: put.price * .99,
			putAsk: put.price * 1.01,
			callOi: 0,
			putOi: 0,
			callIv: 16,
			putIv: 16,
			callDelta: call.delta,
			putDelta: put.delta,
			callGamma: call.gamma,
			putGamma: put.gamma,
			callTheta: call.theta,
			putTheta: put.theta,
			callVega: call.vega,
			putVega: put.vega,
			lotSize: null
		});
	}
	return rows;
}
function Lab(props) {
	const spec = contractBySymbol("NIFTY");
	const [symbol, setSymbol] = (0, import_react.useState)("NIFTY");
	const chosen = contractBySymbol(symbol) ?? spec;
	const [expiry, setExpiry] = (0, import_react.useState)("2026-12-15");
	const [spot, setSpot] = (0, import_react.useState)(props.ind?.nifty?.spot ?? props.feed?.nifty.price ?? 0);
	const [lot, setLot] = (0, import_react.useState)(chosen?.lotSize ?? 65);
	const [csv, setCsv] = (0, import_react.useState)("strike,call_bid,call_ask,put_bid,put_ask,call_oi,put_oi");
	const [rows, setRows] = (0, import_react.useState)([]);
	const [source, setSource] = (0, import_react.useState)("manual");
	const [history, setHistory] = (0, import_react.useState)("");
	const book = (0, import_react.useMemo)(() => {
		if (!chosen || rows.length === 0 || spot <= 0) return null;
		return {
			underlying: chosen.symbol === "BANKNIFTY" ? "BANKNIFTY" : "NIFTY",
			expiry,
			spot,
			spotAt: null,
			retrievedAt: (/* @__PURE__ */ new Date()).toISOString(),
			source,
			pcr: null,
			rows,
			stale: source !== "indmoney-readonly",
			lotSize: lot
		};
	}, [
		chosen,
		rows,
		spot,
		expiry,
		source,
		lot
	]);
	const reports = (0, import_react.useMemo)(() => {
		if (!book) return [];
		return scanBook({
			book,
			risk: props.risk,
			levels: sessionLevels(props.daily, props.weekly),
			schedule: {
				...NSE_CHARGE_ESTIMATE,
				brokeragePerOrder: props.settings.brokeragePerOrder
			},
			paperDays: props.paperDays
		});
	}, [
		book,
		props.risk,
		props.daily,
		props.weekly,
		props.settings.brokeragePerOrder,
		props.paperDays
	]);
	const report = reports.find((item) => item.curve.length > 0) ?? reports[0] ?? null;
	const backtest = (0, import_react.useMemo)(() => runBacktest(parseHistoryCsv(history), {
		...NSE_CHARGE_ESTIMATE,
		brokeragePerOrder: props.settings.brokeragePerOrder
	}), [history, props.settings.brokeragePerOrder]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Strategy laboratory",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-muted",
					children: "Simulation only. A model chain is not the market, and a manual chain is not validated just because the numbers fit."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "text-sm text-muted",
							children: ["Underlying", /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								value: symbol,
								onChange: (event) => {
									const next = event.target.value;
									setSymbol(next);
									const item = contractBySymbol(next);
									if (item) setLot(item.lotSize);
								},
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "NIFTY",
									children: "Nifty"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "BANKNIFTY",
									children: "Bank Nifty"
								})]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "text-sm text-muted",
							children: ["Expiry", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								value: expiry,
								onChange: (event) => setExpiry(event.target.value)
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "text-sm text-muted",
							children: ["Spot", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "number",
								value: spot || "",
								onChange: (event) => setSpot(Number(event.target.value))
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "text-sm text-muted",
							children: ["Lot size", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "number",
								value: lot,
								onChange: (event) => setLot(Number(event.target.value))
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 flex flex-wrap gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						onClick: () => {
							if (!chosen || spot <= 0) return;
							setRows(modelRows(spot, chosen.strikeStep, expiry));
							setSource("model");
						},
						children: "Illustrative model chain"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						onClick: () => {
							const chain = symbol === "BANKNIFTY" ? props.ind?.bank : props.ind?.nifty;
							if (!chain) return;
							setRows(chain.rows);
							setSpot(chain.spot);
							setExpiry(chain.expiry);
							setLot(chain.lotSize);
							setSource("indmoney-readonly");
						},
						children: "Use loaded read-only chain"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "mt-3 block text-sm text-muted",
					children: ["Or paste bid/ask rows", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						value: csv,
						onChange: (event) => setCsv(event.target.value)
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					className: "mt-3",
					onClick: () => {
						setRows(parseManualCsv(csv));
						setSource("manual");
					},
					children: "Use pasted quotes"
				}),
				report ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReportCard, { report }), report.curve.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-4 h-56",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ResponsiveContainer, {
							width: "100%",
							height: "100%",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(AreaChart, {
								data: report.curve,
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(XAxis, {
										dataKey: "spot",
										tick: {
											fill: "var(--color-muted)",
											fontSize: 12
										}
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(YAxis, { tick: {
										fill: "var(--color-muted)",
										fontSize: 12
									} }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tooltip, {}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Area, {
										dataKey: "pnl",
										stroke: "var(--color-brass)",
										fill: "var(--color-brass)",
										fillOpacity: .2
									})
								]
							})
						})
					}) : null]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-4 text-sm text-muted",
					children: "No structure yet. The desk will not invent a trade to fill the space."
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Historical file",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-muted",
					children: "Columns: date, underlying close, expiry, strike, call or put, bid, ask, lot size. If a signal day has no option row, that day is skipped. Today's chain is not reused as history."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
					value: history,
					onChange: (event) => setHistory(event.target.value),
					placeholder: "date,underlying,expiry,strike,right,bid,ask,lot"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 text-sm text-fg",
					children: backtest.status === "BLOCKED" ? backtest.reason : `In-sample ${backtest.inSample.trades} trades, ${inr(backtest.inSample.pnl)}. Out-of-sample ${backtest.outOfSample.trades} trades, ${inr(backtest.outOfSample.pnl)}. ${backtest.reason}`
				})
			]
		})]
	});
}
function Paper(props) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Paper book",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-brass",
					children: "SIMULATED — NOT A BROKER FILL. These rows are not positions at INDmoney."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "mb-3 text-sm text-muted",
					children: [
						"Observation days recorded: ",
						props.paperDays,
						" of 60. Booking is refused unless the risk engine validated the idea."
					]
				}),
				props.papers.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted",
					children: "No simulated positions. At the current budget, that may be the correct book."
				}) : null,
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid gap-3",
					children: props.papers.map((paper) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaperRow, {
						paper,
						onMark: props.onMark,
						onClose: props.onClose
					}, paper.id))
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Read-only INDmoney book",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mb-3 text-sm text-muted",
					children: "Loaded from your connected account. Cash holdings and open derivative legs are shown together. This desk cannot close, hedge, or cancel anything it shows."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					disabled: props.busy !== null,
					onClick: () => props.onInd(true),
					children: props.busy === "ind" ? "Reading INDmoney…" : "Refresh read-only book"
				}),
				props.ind?.positions && props.ind.positions.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "mt-3 overflow-x-auto",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "text-muted",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "Instrument"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "Book"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "Qty"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "Value"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1",
									children: "P&L"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: props.ind.positions.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-t border-line",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3",
									children: row.instrument
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3",
									children: row.book === "equity" ? "Cash" : "F&O"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3 tabular-nums",
									children: row.quantity ?? "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3 tabular-nums",
									children: row.value == null ? "—" : inr(row.value)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 tabular-nums",
									children: row.pnl == null ? "—" : inr(row.pnl)
								})
							]
						}, row.id)) })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-2 text-xs text-muted",
						children: [
							"Open derivative orders visible: ",
							props.ind.openOrderCount ?? "—",
							". Cash equity value",
							" ",
							props.ind.equityValue == null ? "—" : inr(props.ind.equityValue),
							". There is no cancel control here.",
							props.ind.positions.every((row) => row.book !== "derivative") ? " No open futures or options legs came back." : ""
						]
					})]
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-3 text-sm text-muted",
					children: props.ind?.positions ? "The snapshot returned no cash holdings and no open derivative legs." : "No position snapshot loaded."
				})
			]
		})]
	});
}
function PaperRow({ paper, onMark, onClose }) {
	const [mark, setMark] = (0, import_react.useState)(paper.markCash);
	const [message, setMessage] = (0, import_react.useState)(null);
	const pnl = (paper.status === "closed" ? paper.realised : mark + paper.entryCash) ?? 0;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
		className: "rounded-lg border border-line p-3",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-sm text-fg",
				children: [
					paper.report.strategy,
					" · ",
					paper.report.instrument
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-xs text-muted",
				children: [
					paper.status === "open" ? "Open simulation" : "Closed simulation",
					" · entry cash ",
					inr(paper.entryCash)
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "mt-1 text-sm tabular-nums text-fg",
				children: ["Marked result ", inr(pnl)]
			}),
			paper.status === "open" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "number",
						value: mark,
						onChange: (event) => setMark(Number(event.target.value))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						onClick: () => onMark(paper.id, mark),
						children: "Update mark"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						tone: "danger",
						onClick: () => setMessage(onClose(paper.id, mark, paper.report.charges / 2)),
						children: "Close simulation"
					})
				]
			}) : null,
			message ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-2 text-sm text-down",
				children: message
			}) : null
		]
	});
}
function Capital(props) {
	const [amount, setAmount] = (0, import_react.useState)(0);
	const [note, setNote] = (0, import_react.useState)("");
	const [message, setMessage] = (0, import_react.useState)(null);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "grid gap-3 sm:grid-cols-3",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
					label: "Equity",
					value: inr(props.risk.equity)
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
					label: "Available after reserve",
					value: inr(props.risk.availableCapital),
					hint: `${(props.settings.reserveFraction * 100).toFixed(0)}% held back`
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Stat, {
					label: "Open planned risk",
					value: inr(props.risk.openRisk),
					hint: `Cap ${inr(props.risk.openRiskCap)}`
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "Ledger",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "number",
							value: amount || "",
							onChange: (event) => setAmount(Number(event.target.value)),
							placeholder: "Amount"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: note,
							onChange: (event) => setNote(event.target.value),
							placeholder: "Note"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							tone: "brass",
							onClick: () => setMessage(props.onDeposit(amount, note)),
							children: "Deposit"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							onClick: () => setMessage(props.onWithdraw(amount)),
							children: "Withdraw"
						})
					]
				}),
				message ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm text-down",
					children: message
				}) : null,
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-4 h-56",
					children: props.snapshots.length > 1 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ResponsiveContainer, {
						width: "100%",
						height: "100%",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(AreaChart, {
							data: props.snapshots,
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(XAxis, {
									dataKey: "at",
									hide: true
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(YAxis, { tick: {
									fill: "var(--color-muted)",
									fontSize: 12
								} }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tooltip, {}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Area, {
									dataKey: "equity",
									stroke: "var(--color-brass)",
									fill: "var(--color-brass)",
									fillOpacity: .15
								})
							]
						})
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-muted",
						children: "The equity curve starts when the ledger changes. A flat ₹10,000 seed is not a performance record."
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-4 overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-left text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "text-muted",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "When"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "Kind"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1 pr-3",
									children: "Amount"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "py-1",
									children: "Note"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: props.ledger.map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-t border-line",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3",
									children: row.at.slice(0, 16)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3",
									children: row.kind
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1 pr-3 tabular-nums",
									children: inr(row.amount)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "py-1",
									children: row.note
								})
							]
						}, row.id)) })]
					})
				})
			]
		})]
	});
}
function Safety(props) {
	const [draft, setDraft] = (0, import_react.useState)(props.settings);
	const [phrase, setPhrase] = (0, import_react.useState)("");
	const [reset, setReset] = (0, import_react.useState)("");
	const [message, setMessage] = (0, import_react.useState)(null);
	const looser = draft.riskPerTrade > props.settings.riskPerTrade || draft.dailyLoss > props.settings.dailyLoss || draft.weeklyLoss > props.settings.weeklyLoss || draft.drawdownStop > props.settings.drawdownStop || draft.emergencyEquity < props.settings.emergencyEquity || draft.reserveFraction < props.settings.reserveFraction || draft.maxOpenRisk > props.settings.maxOpenRisk;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: props.risk.state.replaceAll("_", " "),
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-sm text-fg",
						children: [
							"New actionable setups: ",
							props.risk.newAdviceAllowed ? "allowed by the rules" : "stopped",
							". Review acknowledged: ",
							props.haltAck ? "yes" : "no",
							"."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "mt-2 list-disc pl-5 text-sm text-down",
						children: props.risk.reasons.map((reason) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: reason }, reason))
					}),
					props.risk.warnings.map((warning) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-1 text-sm text-brass",
						children: warning
					}, warning)),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						className: "mt-3",
						disabled: props.liveBreach || props.haltAck,
						onClick: props.onAck,
						children: "I have reviewed the halt"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-xs text-muted",
						children: "Acknowledgement does not close a real position. If the limit is still breached, the halt stays."
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: "Limits",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-3 sm:grid-cols-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Risk per trade %",
								value: draft.riskPerTrade * 100,
								onChange: (value) => setDraft({
									...draft,
									riskPerTrade: value / 100
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Daily loss %",
								value: draft.dailyLoss * 100,
								onChange: (value) => setDraft({
									...draft,
									dailyLoss: value / 100
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Weekly loss %",
								value: draft.weeklyLoss * 100,
								onChange: (value) => setDraft({
									...draft,
									weeklyLoss: value / 100
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Drawdown stop %",
								value: draft.drawdownStop * 100,
								onChange: (value) => setDraft({
									...draft,
									drawdownStop: value / 100
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Emergency equity ₹",
								value: draft.emergencyEquity,
								onChange: (value) => setDraft({
									...draft,
									emergencyEquity: value
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Reserve %",
								value: draft.reserveFraction * 100,
								onChange: (value) => setDraft({
									...draft,
									reserveFraction: value / 100
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Open risk cap %",
								value: draft.maxOpenRisk * 100,
								onChange: (value) => setDraft({
									...draft,
									maxOpenRisk: value / 100
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Num, {
								label: "Brokerage per order ₹",
								value: draft.brokeragePerOrder,
								onChange: (value) => setDraft({
									...draft,
									brokeragePerOrder: value
								})
							})
						]
					}),
					looser ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "mt-3 block text-sm text-muted",
						children: ["Type LOOSEN RISK to confirm", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: phrase,
							onChange: (event) => setPhrase(event.target.value)
						})]
					}) : null,
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						className: "mt-3",
						tone: "brass",
						onClick: () => setMessage(props.onSettings(draft, phrase)),
						children: "Save limits"
					}),
					message ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-2 text-sm text-down",
						children: message
					}) : null
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
				title: "Incidents",
				children: [
					props.incidents.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-muted",
						children: "No incidents this session."
					}) : null,
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "grid gap-2",
						children: props.incidents.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
							className: "text-sm text-fg",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "text-muted",
								children: [
									item.kind,
									" · ",
									item.at.slice(0, 16),
									" · "
								]
							}), item.detail]
						}, item.id))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						className: "mt-3",
						onClick: () => {
							if (typeof Notification === "undefined") return;
							Notification.requestPermission();
						},
						children: "Allow browser alerts for halts"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "mt-4 block text-sm text-muted",
						children: ["Type RESET PAPER DESK to wipe the local simulation", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							value: reset,
							onChange: (event) => setReset(event.target.value)
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						className: "mt-3",
						tone: "danger",
						onClick: () => setMessage(props.onReset(reset)),
						children: "Reset local paper desk"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "mt-3 text-xs text-muted",
						children: [
							"Today's IST date key ",
							istDateKey(),
							". Audits below are local only."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
						className: "mt-2 grid gap-1",
						children: props.audits.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
							className: "text-xs text-muted",
							children: [
								item.kind,
								": ",
								item.detail
							]
						}, item.id))
					})
				]
			})
		]
	});
}
function Num({ label, value, onChange }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
		className: "text-sm text-muted",
		children: [label, /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
			type: "number",
			value: Number.isFinite(value) ? value : 0,
			onChange: (event) => onChange(Number(event.target.value))
		})]
	});
}
function Method() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid gap-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Panel, {
			title: "How the desk is split",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-fg",
				children: "Market data, payoff maths, validation, and risk limits are separate. Grok may comment. It does not get a veto over the risk engine, and the risk engine does not send orders."
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mt-3 overflow-x-auto",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
					className: "w-full text-left text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
						className: "text-muted",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
							className: "py-1 pr-3",
							children: "Piece"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
							className: "py-1",
							children: "Status"
						})] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: [
						["Advisor-only boundary", "Implemented and tested. There is no order path."],
						["Risk, capital, payoff, charges", "Implemented and tested. Charges are an estimate."],
						["Black–Scholes and greeks", "Implemented and tested. A model, not an exchange print."],
						["Delayed index feed", "Implemented. Public and delayed. Not NSE direct."],
						["INDmoney read-only chain and positions", "Connected through your INDmoney plugin. Chain, candles, and the Indian-stocks book load on open. If the grant is still arriving, nothing is faked."],
						["Grok commentary", "Implemented, and only when you ask. It cannot set risk numbers."],
						["Paper book and 60-day log", "Implemented in this browser. Not a broker statement."],
						["Backtest", "Implemented for a file you supply. No historical option file is bundled."],
						["News wires, streaming protection", "Not implemented. Polling is not real-time protection."],
						["Native macOS app and Keychain", "Not implemented. This is the desk that can actually run here."]
					].map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
						className: "border-t border-line",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
							className: "py-2 pr-3",
							children: row[0]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
							className: "py-2",
							children: row[1]
						})]
					}, row[0])) })]
				})
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Panel, {
			title: "What stays with you",
			children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
				className: "list-disc pl-5 text-sm text-fg",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Confirm the live lot size and expiry on NSE before any real order. The catalogue was checked on 11 Dec 2026 and is replaced when a chain loads." }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "Place, change, and cancel orders only inside INDmoney. Do not paste passwords or API keys here." }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "The ₹25,000 week is an aspiration. Missing it is acceptable. No trade is acceptable." }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "A 20% drawdown halt is not a promise that losses stop at 20%." }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: "While this page is closed, nothing is being watched." })
				]
			})
		})]
	});
}
var VIEWS = [
	["desk", "Desk"],
	["market", "Market"],
	["setups", "Setups"],
	["lab", "Lab"],
	["paper", "Paper"],
	["capital", "Capital"],
	["safety", "Safety"],
	["method", "Method"]
];
function Desk() {
	const [view, setView] = (0, import_react.useState)("desk");
	const [clock, setClock] = (0, import_react.useState)("IST");
	const [feed, setFeed] = (0, import_react.useState)(null);
	const [ind, setInd] = (0, import_react.useState)(null);
	const [feedError, setFeedError] = (0, import_react.useState)(null);
	const [busy, setBusy] = (0, import_react.useState)(null);
	const [comment, setComment] = (0, import_react.useState)(null);
	const [commentError, setCommentError] = (0, import_react.useState)(null);
	const state = useDesk();
	const notified = (0, import_react.useRef)(false);
	(0, import_react.useEffect)(() => {
		Promise.resolve(useDesk.persist.rehydrate());
	}, []);
	(0, import_react.useEffect)(() => {
		const tick = () => setClock(istClock());
		tick();
		const timer = window.setInterval(tick, 3e4);
		return () => window.clearInterval(timer);
	}, []);
	(0, import_react.useEffect)(() => {
		useDesk.getState().noteSession();
		const timer = window.setInterval(() => useDesk.getState().noteSession(), 6e4);
		const onVisible = () => {
			if (document.visibilityState === "visible") useDesk.getState().noteSession();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, []);
	async function refreshPublic() {
		setBusy("public");
		try {
			setFeed(await loadPublicFeed());
			setFeedError(null);
		} catch (error) {
			setFeedError(error instanceof Error ? error.message : "The public feed failed.");
		} finally {
			setBusy(null);
		}
	}
	const refreshInd = (0, import_react.useCallback)(async (includePositions = true) => {
		setBusy("ind");
		try {
			const next = await loadIndFeed({ data: { includePositions } });
			setInd(next);
			if (next.loginRequired) redirectToLoginIfRequired({
				ok: false,
				data: null,
				loginRequired: true,
				...next.loginUrl ? { loginUrl: next.loginUrl } : {}
			});
			if (!next.ok && next.error && !next.pending) setFeedError(next.error);
			else setFeedError(null);
		} catch (error) {
			setFeedError(error instanceof Error ? error.message : "Read-only load failed.");
		} finally {
			setBusy(null);
		}
	}, []);
	(0, import_react.useEffect)(() => {
		refreshInd(true);
		const timer = window.setInterval(() => {
			if (document.visibilityState === "visible") refreshInd(true);
		}, 18e4);
		return () => window.clearInterval(timer);
	}, [refreshInd]);
	useRefetchWhenConnectorReady(ind?.pending === true, () => {
		refreshInd(true);
	});
	(0, import_react.useEffect)(() => {
		refreshPublic();
		const timer = window.setInterval(() => void refreshPublic(), 3e5);
		return () => window.clearInterval(timer);
	}, []);
	const unrealised = unrealisedOf(state.papers);
	const nav = replayNav(flowsOf(state.ledger), unrealised, state.peakNav);
	const openRisk = state.papers.filter((paper) => paper.status === "open").reduce((sum, paper) => sum + (Number.isFinite(paper.report.maxLoss) ? paper.report.maxLoss : 0), 0);
	const baseline = state.baseline.date ? state.baseline : {
		...state.baseline,
		date: istDateKey(),
		week: istWeekKey(),
		sodEquity: nav.equity,
		sowEquity: nav.equity
	};
	const risk = assess({
		nav,
		settings: state.settings,
		baseline,
		openRisk,
		haltAck: state.haltAck,
		nowDate: istDateKey(),
		nowWeek: istWeekKey()
	});
	const liveBreach = risk.reasons.some((reason) => !reason.includes("explicit review"));
	const daily = ind?.daily?.length ? ind.daily : feed?.niftyDaily.candles ?? [];
	const weekly = feed?.niftyWeekly.candles ?? [];
	const candles = ind?.intraday?.length ? ind.intraday : feed?.niftyIntraday.candles ?? [];
	const reports = (0, import_react.useMemo)(() => scanBook({
		book: ind?.nifty ?? null,
		risk,
		levels: sessionLevels(daily, weekly),
		schedule: {
			...NSE_CHARGE_ESTIMATE,
			brokeragePerOrder: state.settings.brokeragePerOrder
		},
		paperDays: state.observedDays.length
	}), [
		ind,
		risk,
		daily,
		weekly,
		state.settings.brokeragePerOrder,
		state.observedDays.length
	]);
	(0, import_react.useEffect)(() => {
		if (liveBreach) {
			useDesk.getState().flagHalt(risk.reasons[0] ?? "Risk halt");
			if (!notified.current && typeof Notification !== "undefined" && Notification.permission === "granted") {
				notified.current = true;
				new Notification("Prahari", { body: "New recommendations are halted. No order was sent." });
			}
		}
		useDesk.getState().rememberPeak(nav.peakNav, nav.equity, nav.nav);
	}, [
		liveBreach,
		risk.reasons,
		nav.peakNav,
		nav.equity,
		nav.nav
	]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("main", {
		className: "min-h-screen bg-bg text-fg",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
			className: "border-b border-line",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-end justify-between gap-3 px-4 py-4 lg:px-8",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "font-serif text-3xl text-fg",
						children: "Prahari"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-muted",
						children: "NSE futures and options desk"
					})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-brass",
						children: clock
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "px-4 pb-2 text-xs text-muted lg:px-8",
					children: ind?.ok ? `INDmoney connected, read-only. Nifty ${ind.niftySpot?.toLocaleString("en-IN") ?? "—"} · Bank Nifty ${ind.bankSpot?.toLocaleString("en-IN") ?? "—"} · VIX ${ind.vix?.toFixed(2) ?? "—"}. Snapshot only. No order can leave this desk.` : ind?.pending ? "INDmoney is connected in Grok. This desk is waiting for the read-only grant. Nothing is filled in while it waits." : ind?.error ? ind.error : "Opening the read-only INDmoney connection."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "bg-brass px-4 py-2 text-sm text-brass-ink lg:px-8",
					children: "ADVISORY ONLY — NOT EXECUTED. You verify every idea and place every order yourself. This desk cannot send one."
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "grid gap-4 px-4 py-4 lg:px-8",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("nav", {
				className: "flex flex-wrap gap-2",
				children: VIEWS.map(([id, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					tone: view === id ? "brass" : "ghost",
					onClick: () => setView(id),
					"aria-current": view === id,
					children: label
				}, id))
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Screens, {
				view,
				risk,
				reports,
				feed,
				ind,
				feedError,
				busy,
				comment,
				commentError,
				paperDays: state.observedDays.length,
				papers: state.papers,
				ledger: state.ledger,
				incidents: state.incidents,
				audits: state.audits,
				snapshots: state.snapshots,
				settings: state.settings,
				haltAck: state.haltAck,
				liveBreach,
				candles,
				daily,
				weekly,
				onPublic: () => void refreshPublic(),
				onInd: (includePositions) => {
					refreshInd(includePositions);
				},
				onAsk: (question, context, blocked) => {
					setBusy("grok");
					setComment(null);
					setCommentError(null);
					askDesk({ data: {
						question,
						context,
						engineBlocked: blocked
					} }).then((result) => {
						if (!result.ok) setCommentError(result.error);
						else setComment(`${result.stance === "NO_TRADE" ? "No trade. " : ""}${result.text}`);
					}).catch((error) => {
						setCommentError(error instanceof Error ? error.message : "Grok did not answer.");
					}).finally(() => setBusy(null));
				},
				onDeposit: (amount, note) => state.deposit(amount, note),
				onWithdraw: (amount) => state.withdraw(amount, risk.equity),
				onSettings: (next, phrase) => state.applySettings({
					...state.settings,
					...next
				}, phrase),
				onAck: () => state.acknowledgeHalt(),
				onPaper: (report) => {
					const entry = entryCashflow(report.legs, report.lotSize);
					const marks = report.legs.map((leg) => leg.side === "long" ? leg.bid ?? leg.premium : leg.ask ?? leg.premium);
					return state.openPaper(report, entry, liquidationValue(report.legs, report.lotSize, marks), report.charges / 2);
				},
				onMark: (id, mark) => state.markPaper(id, mark),
				onClose: (id, mark, charges) => state.closePaper(id, mark, charges),
				onReset: (phrase) => state.resetDesk(phrase)
			})]
		})]
	});
}
var SplitComponent = Desk;
//#endregion
export { SplitComponent as component, redirectToLoginIfRequired as n, isLoginRequired as t };
