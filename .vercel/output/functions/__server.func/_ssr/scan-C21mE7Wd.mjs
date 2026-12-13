//#region node_modules/.nitro/vite/services/ssr/assets/scan-C21mE7Wd.js
var CONTRACTS = [
	{
		symbol: "NIFTY",
		name: "Nifty 50",
		lotSize: 65,
		strikeStep: 50,
		expiryStyle: "Weekly Tuesday, plus month-end. Holidays move the date.",
		indKey: "INDI00012",
		yahoo: "^NSEI"
	},
	{
		symbol: "BANKNIFTY",
		name: "Nifty Bank",
		lotSize: 30,
		strikeStep: 100,
		expiryStyle: "Monthly, last Tuesday. No weekly series in the Dec 2026 list.",
		indKey: "INDI00024",
		yahoo: "^NSEBANK"
	},
	{
		symbol: "FINNIFTY",
		name: "Nifty Financial Services",
		lotSize: 60,
		strikeStep: 50,
		expiryStyle: "Monthly, last Tuesday.",
		indKey: "",
		yahoo: ""
	},
	{
		symbol: "MIDCPNIFTY",
		name: "Nifty Midcap Select",
		lotSize: 120,
		strikeStep: 25,
		expiryStyle: "Monthly.",
		indKey: "",
		yahoo: ""
	}
];
var VIX_IND_KEY = "INDI00318";
function contractBySymbol(symbol) {
	return CONTRACTS.find((item) => item.symbol === symbol);
}
function istDateKey(date = /* @__PURE__ */ new Date()) {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Kolkata",
		year: "numeric",
		month: "2-digit",
		day: "2-digit"
	}).format(date);
}
function istClock(date = /* @__PURE__ */ new Date()) {
	return new Intl.DateTimeFormat("en-IN", {
		timeZone: "Asia/Kolkata",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		day: "2-digit",
		month: "short"
	}).format(date);
}
function istWeekKey(date = /* @__PURE__ */ new Date()) {
	const key = istDateKey(date);
	const utc = /* @__PURE__ */ new Date(`${key}T00:00:00Z`);
	const day = utc.getUTCDay() || 7;
	utc.setUTCDate(utc.getUTCDate() + 4 - day);
	const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
	const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
	return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
var HOLIDAY_NOTE = "A weekday clock is not an exchange calendar. Holidays are not fully encoded.";
function marketClock(date = /* @__PURE__ */ new Date()) {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Asia/Kolkata",
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	}).formatToParts(date);
	const weekday = parts.find((part) => part.type === "weekday")?.value ?? "";
	const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
	const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
	const mins = hour * 60 + minute;
	if (weekday === "Sat" || weekday === "Sun") return {
		phase: "weekend",
		label: "Weekend — NSE cash session closed",
		holidayNote: HOLIDAY_NOTE
	};
	if (mins < 555) return {
		phase: "before-open",
		label: "Before the 9:15 IST open",
		holidayNote: HOLIDAY_NOTE
	};
	if (mins < 930) return {
		phase: "open",
		label: "Inside the 9:15–15:30 IST window",
		holidayNote: HOLIDAY_NOTE
	};
	return {
		phase: "after-close",
		label: "After the 15:30 IST close",
		holidayNote: HOLIDAY_NOTE
	};
}
function yearsToExpiry(expiry, now = /* @__PURE__ */ new Date()) {
	const ms = (/* @__PURE__ */ new Date(`${expiry}T15:30:00+05:30`)).getTime() - now.getTime();
	if (!Number.isFinite(ms)) return 0;
	return ms / 315576e5;
}
function inr(value, digits = 0) {
	if (!Number.isFinite(value)) return "—";
	return new Intl.NumberFormat("en-IN", {
		style: "currency",
		currency: "INR",
		maximumFractionDigits: digits,
		minimumFractionDigits: digits
	}).format(value);
}
function num(value) {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
	return null;
}
function isoExpiry(raw) {
	if (/^\d{8}$/.test(raw)) return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
	return raw;
}
function side(raw) {
	return raw && typeof raw === "object" ? raw : null;
}
/** MCP gate payloads sometimes arrive as a JSON string or a content array. */
function unwrapToolPayload(raw) {
	if (typeof raw === "string") {
		const trimmed = raw.trim();
		if (trimmed.startsWith("{") || trimmed.startsWith("[")) try {
			return unwrapToolPayload(JSON.parse(trimmed));
		} catch {
			return raw;
		}
		return raw;
	}
	const body = side(raw);
	if (!body) return raw;
	if (Array.isArray(body.content)) {
		const text = body.content.map((part) => side(part) && typeof side(part)?.text === "string" ? String(side(part)?.text) : "").join("\n").trim();
		if (text.startsWith("{") || text.startsWith("[")) try {
			return unwrapToolPayload(JSON.parse(text));
		} catch {
			return body;
		}
	}
	return body;
}
function parseIndChain(raw, underlying, fallbackLot, now = /* @__PURE__ */ new Date()) {
	const body = side(unwrapToolPayload(raw));
	if (!body) return null;
	const rowsRaw = Array.isArray(body.option_chain_data) ? body.option_chain_data : [];
	const entity = side(body.entity_details);
	const spot = num(entity?.live_price) ?? 0;
	const expiry = isoExpiry(String(body.selected_expiry ?? ""));
	const retrieved = typeof body.retrieved_at_ist === "string" ? body.retrieved_at_ist : null;
	const rows = [];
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
			lotSize: callLot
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
		lotSize: lot
	};
}
function positive(value) {
	const parsed = num(value);
	return parsed != null && parsed > 0 ? parsed : null;
}
function ageMinutes(stamp, now) {
	if (!stamp) return null;
	const normalised = stamp.includes("T") ? stamp : stamp.replace(" ", "T") + "+05:30";
	const ms = new Date(normalised).getTime();
	if (!Number.isFinite(ms)) return null;
	return (now.getTime() - ms) / 6e4;
}
function parseIndCandles(raw) {
	const body = side(unwrapToolPayload(raw));
	const list = Array.isArray(body?.candles) ? body.candles : [];
	const candles = [];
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
			volume: num(row.volume) ?? 0
		});
	}
	return candles;
}
function parseIndBook(raw) {
	const body = side(unwrapToolPayload(raw));
	if (!body) return {
		rows: [],
		openOrderCount: null,
		equityValue: null
	};
	const equity = Array.isArray(body.holdings) ? body.holdings : [];
	const derivatives = Array.isArray(body.derivative_positions) ? body.derivative_positions : [];
	const orders = Array.isArray(body.open_derivative_orders) ? body.open_derivative_orders : null;
	const rows = [];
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
			pnl: num(row.total_pnl)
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
			pnl: num(row.realised_gains)
		});
	}
	const summary = side(body.asset_summary);
	return {
		rows: rows.slice(0, 40),
		openOrderCount: orders ? orders.length : null,
		equityValue: num(summary?.total_value)
	};
}
function parseYahoo(symbol, raw) {
	const chart = side(side(raw)?.chart);
	const result = Array.isArray(chart?.result) ? side(chart.result[0]) : null;
	if (!result) return {
		symbol,
		price: null,
		previous: null,
		time: null,
		candles: [],
		error: "No chart in the public feed."
	};
	const meta = side(result.meta);
	const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
	const quoteList = side(result.indicators)?.quote;
	const quote = Array.isArray(quoteList) ? side(quoteList[0]) : side(quoteList);
	const opens = Array.isArray(quote?.open) ? quote.open : [];
	const highs = Array.isArray(quote?.high) ? quote.high : [];
	const lows = Array.isArray(quote?.low) ? quote.low : [];
	const closes = Array.isArray(quote?.close) ? quote.close : [];
	const volumes = Array.isArray(quote?.volume) ? quote.volume : [];
	const candles = [];
	timestamps.forEach((stamp, index) => {
		const close = num(closes[index]);
		const open = num(opens[index]);
		const high = num(highs[index]);
		const low = num(lows[index]);
		const t = num(stamp);
		if (close == null || open == null || high == null || low == null || t == null) return;
		candles.push({
			t: t * 1e3,
			open,
			high,
			low,
			close,
			volume: num(volumes[index]) ?? 0
		});
	});
	return {
		symbol,
		price: num(meta?.regularMarketPrice),
		previous: num(meta?.chartPreviousClose) ?? num(meta?.previousClose),
		time: num(meta?.regularMarketTime),
		candles,
		error: null
	};
}
function parseManualCsv(text) {
	const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
	const rows = [];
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
			lotSize: null
		});
	}
	return rows;
}
function parseHistoryCsv(text) {
	const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
	const bars = [];
	for (const line of lines) {
		if (line.toLowerCase().startsWith("date")) continue;
		const [date, underlyingClose, expiry, strike, right, bid, ask, lotSize] = line.split(",").map((part) => part.trim());
		const close = num(underlyingClose);
		const k = num(strike);
		const b = num(bid);
		const a = num(ask);
		const lot = num(lotSize);
		if (!date || close == null || !expiry || k == null || right !== "call" && right !== "put" || b == null || a == null || lot == null) continue;
		bars.push({
			date,
			underlyingClose: close,
			expiry,
			strike: k,
			right,
			bid: b,
			ask: a,
			lotSize: lot
		});
	}
	return bars;
}
/** Published retail schedule used as an estimate. Confirm on the contract note. */
var NSE_CHARGE_ESTIMATE = {
	id: "nse-fno-retail-estimate-2024-10",
	note: "Estimate from the October 2024 STT change and NSE transaction-charge revision. IPF and state differences are not itemised. Not tax advice.",
	brokeragePerOrder: 20,
	sttOptionsSell: .001,
	sttFuturesSell: 2e-4,
	exchangeOptions: 3503e-7,
	exchangeFutures: 173e-7,
	sebi: 1e-6,
	stampOptionsBuy: 3e-5,
	stampFuturesBuy: 2e-5,
	gst: .18
};
var ZERO_CHARGES = {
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
	gst: 0
};
function normCdf(x) {
	const a1 = .254829592;
	const a2 = -.284496736;
	const a3 = 1.421413741;
	const a4 = -1.453152027;
	const a5 = 1.061405429;
	const p = .3275911;
	const sign = x < 0 ? -1 : 1;
	const abs = Math.abs(x) / Math.SQRT2;
	const t = 1 / (1 + p * abs);
	return .5 * (1 + sign * (1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-abs * abs)));
}
function normPdf(x) {
	return Math.exp(-.5 * x * x) / Math.sqrt(2 * Math.PI);
}
/** European Black–Scholes. Theta is premium points per calendar day. Vega is per 1 vol point (0.01). */
function blackScholes(input) {
	const { spot, strike, rate, dividend, vol, years, right } = input;
	if (spot <= 0 || strike <= 0 || vol <= 0 || years <= 0) return null;
	const sqrtT = Math.sqrt(years);
	const d1 = (Math.log(spot / strike) + (rate - dividend + .5 * vol * vol) * years) / (vol * sqrtT);
	const d2 = d1 - vol * sqrtT;
	const disc = Math.exp(-rate * years);
	const divDisc = Math.exp(-dividend * years);
	const nd1 = normCdf(d1);
	const nd2 = normCdf(d2);
	const pdf = normPdf(d1);
	const call = spot * divDisc * nd1 - strike * disc * nd2;
	const put = strike * disc * normCdf(-d2) - spot * divDisc * normCdf(-d1);
	const price = right === "call" ? call : put;
	const delta = right === "call" ? divDisc * nd1 : divDisc * (nd1 - 1);
	const gamma = divDisc * pdf / (spot * vol * sqrtT);
	const thetaAnnual = -(spot * divDisc * pdf * vol) / (2 * sqrtT) - (right === "call" ? -dividend * spot * divDisc * nd1 + rate * strike * disc * nd2 : dividend * spot * divDisc * normCdf(-d1) - rate * strike * disc * normCdf(-d2));
	const vega = spot * divDisc * pdf * sqrtT / 100;
	return {
		price,
		delta,
		gamma,
		theta: thetaAnnual / 365,
		vega
	};
}
function intrinsic(right, spot, strike) {
	return right === "call" ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
}
/** Signed cash at entry. Negative means premium paid. Hypothetical until the user trades. */
function entryCashflow(legs, lotSize) {
	let cash = 0;
	for (const leg of legs) {
		const points = leg.premium * lotSize * leg.lots;
		cash += leg.side === "long" ? -points : points;
	}
	return cash;
}
function liquidationValue(legs, lotSize, marks) {
	let cash = 0;
	legs.forEach((leg, i) => {
		const points = (marks[i] ?? 0) * lotSize * leg.lots;
		cash += leg.side === "long" ? points : -points;
	});
	return cash;
}
function slopeAtInfinity(legs, right) {
	return legs.filter((leg) => leg.right === right).reduce((sum, leg) => sum + (leg.side === "long" ? leg.lots : -leg.lots), 0);
}
/** Expiry intrinsic payoff. Exact at strikes for vanilla European structures. */
function expiryPayoff(legs, lotSize, charges = 0) {
	const uncovered = [];
	if (slopeAtInfinity(legs, "call") < -1e-9) uncovered.push("Uncovered short calls remain as the underlying rises.");
	if (slopeAtInfinity(legs, "put") < -1e-9) uncovered.push("Uncovered short puts remain as the underlying falls.");
	const strikes = legs.map((leg) => leg.strike);
	const hi = Math.max(...strikes, 1);
	const anchors = [
		0,
		...strikes,
		hi * 3
	];
	const unique = [...new Set(anchors.map((n) => Math.round(n * 100) / 100))].sort((a, b) => a - b);
	const cash = entryCashflow(legs, lotSize);
	const pnlAt = (spot) => {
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
		return {
			spot,
			pnl
		};
	});
	const defined = uncovered.length === 0 && Number.isFinite(maxLoss);
	const breakevens = [];
	for (let i = 1; i < evaluated.length; i++) {
		const a = evaluated[i - 1];
		const b = evaluated[i];
		if (!a || !b) continue;
		if (a.pnl === 0) breakevens.push(a.spot);
		if (a.pnl < 0 && b.pnl > 0 || a.pnl > 0 && b.pnl < 0) {
			const t = a.pnl / (a.pnl - b.pnl);
			breakevens.push(a.spot + t * (b.spot - a.spot));
		}
	}
	const curve = [];
	const start = Math.max(0, Math.min(...strikes) * .85);
	const end = Math.max(...strikes) * 1.15;
	const steps = 48;
	for (let i = 0; i <= steps; i++) {
		const spot = start + (end - start) * i / steps;
		curve.push({
			spot,
			pnl: pnlAt(spot)
		});
	}
	return {
		defined,
		uncovered,
		maxLoss: defined ? Math.max(0, -maxLoss) : Number.POSITIVE_INFINITY,
		maxProfit: defined ? Math.max(0, maxProfit) : null,
		breakevens,
		worstSpot,
		bestSpot,
		curve
	};
}
function round2(n) {
	return Math.round(n * 100) / 100;
}
function chargeForFill(input) {
	const turnover = Math.abs(input.premium) * input.lotSize * input.lots;
	const brokerage = input.schedule.brokeragePerOrder;
	const stt = turnover * (input.side === "short" ? input.kind === "option" ? input.schedule.sttOptionsSell : input.schedule.sttFuturesSell : 0);
	const exchange = turnover * (input.kind === "option" ? input.schedule.exchangeOptions : input.schedule.exchangeFutures);
	const sebi = turnover * input.schedule.sebi;
	const stamp = input.side === "long" ? turnover * (input.kind === "option" ? input.schedule.stampOptionsBuy : input.schedule.stampFuturesBuy) : 0;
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
		total: round2(total)
	};
}
/** Entry plus a hypothetical exit at the same premium. Exit is not an order. */
function roundTripCharges(legs, lotSize, schedule) {
	const lines = [];
	for (const leg of legs) {
		lines.push(chargeForFill({
			schedule,
			premium: leg.premium,
			lotSize,
			lots: leg.lots,
			side: leg.side,
			kind: "option"
		}));
		lines.push(chargeForFill({
			schedule,
			premium: leg.premium,
			lotSize,
			lots: leg.lots,
			side: leg.side === "long" ? "short" : "long",
			kind: "option"
		}));
	}
	return {
		total: round2(lines.reduce((sum, line) => sum + line.total, 0)),
		lines
	};
}
function replayNav(flows, unrealised = 0, storedPeak = 1) {
	let units = 0;
	let nav = 1;
	let peakNav = 1;
	let contributions = 0;
	let performance = 0;
	for (const flow of flows) if (flow.kind === "contribution") {
		contributions += flow.amount;
		if (units <= 0 && flow.amount > 0) {
			units = flow.amount;
			nav = 1;
			continue;
		}
		if (units <= 0) continue;
		if (flow.amount > 0) units += flow.amount / nav;
		else {
			const equity = nav * units;
			const withdraw = Math.min(-flow.amount, Math.max(0, equity));
			units -= withdraw / nav;
		}
	} else {
		performance += flow.amount;
		if (units <= 0) continue;
		nav = (nav * units + flow.amount) / units;
		if (nav > peakNav) peakNav = nav;
	}
	const equity = (units > 0 ? nav * units : contributions + performance) + unrealised;
	const mtmNav = units > 0 ? equity / units : nav;
	peakNav = Math.max(peakNav, storedPeak, mtmNav > 0 ? Math.max(storedPeak, 0) : storedPeak);
	if (mtmNav > peakNav) peakNav = mtmNav;
	return {
		units,
		nav: mtmNav,
		peakNav,
		equity,
		contributions,
		performance
	};
}
function drawdownFraction(nav) {
	if (nav.peakNav <= 0) return 0;
	return Math.max(0, (nav.peakNav - nav.nav) / nav.peakNav);
}
var INITIAL_SETTINGS = {
	riskPerTrade: .005,
	dailyLoss: .015,
	weeklyLoss: .03,
	drawdownStop: .2,
	emergencyEquity: 8e3,
	reserveFraction: .5,
	maxOpenRisk: .015,
	weeklyTarget: 25e3,
	brokeragePerOrder: 20
};
function assess(input) {
	const { nav, settings, baseline } = input;
	const tradingPnl = nav.equity - nav.contributions;
	const dayTrading = tradingPnl - baseline.sodPerformance;
	const weekTrading = tradingPnl - baseline.sowPerformance;
	const dayLimit = settings.dailyLoss * baseline.sodEquity;
	const weekLimit = settings.weeklyLoss * baseline.sowEquity;
	const drawdown = drawdownFraction(nav);
	const reasons = [];
	const warnings = [];
	let emergency = false;
	let limit = false;
	if (dayTrading <= -dayLimit) {
		limit = true;
		reasons.push(`Daily loss ${formatInr(dayTrading)} reached the ${pct(settings.dailyLoss)} limit of start-of-day equity.`);
	} else if (dayTrading <= -dayLimit * .6) warnings.push("More than 60% of the daily loss limit is used.");
	if (weekTrading <= -weekLimit) {
		limit = true;
		reasons.push(`Weekly loss ${formatInr(weekTrading)} reached the ${pct(settings.weeklyLoss)} limit of start-of-week equity.`);
	}
	if (drawdown >= settings.drawdownStop - 1e-9) {
		emergency = true;
		reasons.push(`Peak-to-trough drawdown is ${pct(drawdown)}, at or beyond ${pct(settings.drawdownStop)}.`);
	} else if (drawdown >= settings.drawdownStop * .75) warnings.push("Drawdown is inside 75% of the shutdown threshold.");
	if (nav.equity < settings.emergencyEquity) {
		emergency = true;
		reasons.push(`Equity ${formatInr(nav.equity)} is below the emergency floor of ${formatInr(settings.emergencyEquity)}.`);
	}
	if (!input.haltAck && !emergency && !limit) reasons.push("A halt needs an explicit review before new setups can be issued.");
	const state = emergency ? "EMERGENCY_SHUTDOWN" : limit || !input.haltAck ? "RISK_LIMIT_BREACH" : warnings.length > 0 ? "WARNING" : "NORMAL";
	const riskBudget = Math.max(0, nav.equity) * settings.riskPerTrade;
	const availableCapital = Math.max(0, nav.equity * (1 - settings.reserveFraction) - input.openRisk);
	return {
		state,
		newAdviceAllowed: !emergency && !limit && input.haltAck,
		reasons,
		warnings,
		equity: nav.equity,
		riskBudget,
		availableCapital,
		dayPnl: dayTrading,
		weekPnl: weekTrading,
		dayLimit,
		weekLimit,
		drawdown,
		openRisk: input.openRisk,
		openRiskCap: nav.equity * settings.maxOpenRisk
	};
}
function formatInr(value) {
	return `${value < 0 ? "-" : ""}₹${Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}
function pct(value) {
	return `${(value * 100).toFixed(1)}%`;
}
/**
* Optimistic week: 5 winning trades, each making 2 times the planned risk,
* and no losers. Still not a forecast. Used only to show the target is
* outside the risk rules.
*/
function weeklyPlausibility(equity, settings) {
	const optimisticWeek = 10 * (equity * settings.riskPerTrade);
	const requiredReturn = equity > 0 ? settings.weeklyTarget / equity : Number.POSITIVE_INFINITY;
	const equityForTarget = settings.riskPerTrade > 0 ? settings.weeklyTarget / (10 * settings.riskPerTrade) : null;
	return {
		plausible: false,
		equity,
		weeklyTarget: settings.weeklyTarget,
		requiredReturn,
		optimisticWeek,
		equityForTarget,
		narrative: `₹${settings.weeklyTarget.toLocaleString("en-IN")} in a week is ${equity > 0 ? `${(requiredReturn * 100).toFixed(0)}%` : "undefined"} of current equity. At ${(settings.riskPerTrade * 100).toFixed(1)}% risk, five winning trades of 2R and no losers would make about ₹${optimisticWeek.toLocaleString("en-IN", { maximumFractionDigits: 0 })}. That story is already unrealistic, and it still misses the aspiration. The desk will not raise risk, size, or trade count to chase it.`
	};
}
function isLooser(next, prev) {
	return next.riskPerTrade > prev.riskPerTrade + 1e-12 || next.dailyLoss > prev.dailyLoss + 1e-12 || next.weeklyLoss > prev.weeklyLoss + 1e-12 || next.drawdownStop > prev.drawdownStop + 1e-12 || next.emergencyEquity < prev.emergencyEquity - 1e-9 || next.reserveFraction < prev.reserveFraction - 1e-12 || next.maxOpenRisk > prev.maxOpenRisk + 1e-12;
}
function fitsBudget(maxLoss, budget) {
	return Number.isFinite(maxLoss) && maxLoss > 0 && maxLoss <= budget + 1e-6;
}
var BANNER = "ADVISORY ONLY — USER MUST VERIFY AND EXECUTE MANUALLY";
function finite(value) {
	return typeof value === "number" && Number.isFinite(value);
}
function quote(bid, ask) {
	if (!finite(bid) || !finite(ask) || ask <= 0 || bid < 0 || ask < bid) return null;
	return {
		bid,
		ask
	};
}
function tight(bid, ask) {
	const mid = (bid + ask) / 2;
	if (mid <= 0) return false;
	return (ask - bid) / mid <= .03 || ask - bid <= .5;
}
function legFrom(row, right, side, lots, source) {
	const q = quote(right === "call" ? row.callBid : row.putBid, right === "call" ? row.callAsk : row.putAsk);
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
		premiumSource: source
	};
}
function fillModelGreeks(leg, spot, expiry, rate, dividend, now) {
	if (leg.greekSource === "chain" && finite(leg.delta)) return leg;
	const years = yearsToExpiry(expiry, now);
	const vol = leg.iv && leg.iv > 0 ? leg.iv : .16;
	const model = blackScholes({
		spot,
		strike: leg.strike,
		rate,
		dividend,
		vol,
		years,
		right: leg.right
	});
	if (!model) return leg;
	return {
		...leg,
		delta: model.delta,
		gamma: model.gamma,
		theta: model.theta,
		vega: model.vega,
		greekSource: "model",
		iv: leg.iv ?? vol
	};
}
function describe(legs) {
	if (legs.length === 1) {
		const leg = legs[0];
		if (!leg) return {
			strategy: "Unknown",
			direction: "None"
		};
		if (leg.side === "long" && leg.right === "call") return {
			strategy: "Long call",
			direction: "Bullish"
		};
		if (leg.side === "long" && leg.right === "put") return {
			strategy: "Long put",
			direction: "Bearish"
		};
		return {
			strategy: "Single leg",
			direction: "Undefined"
		};
	}
	if (legs.length === 2 && legs.every((leg) => leg.right === "call")) {
		const long = legs.find((leg) => leg.side === "long");
		const short = legs.find((leg) => leg.side === "short");
		if (long && short && long.strike < short.strike) return {
			strategy: "Bull call debit spread",
			direction: "Bullish, defined risk"
		};
		if (long && short && long.strike > short.strike) return {
			strategy: "Bear call credit spread",
			direction: "Bearish or neutral, defined risk"
		};
	}
	if (legs.length === 2 && legs.every((leg) => leg.right === "put")) {
		const long = legs.find((leg) => leg.side === "long");
		const short = legs.find((leg) => leg.side === "short");
		if (long && short && long.strike > short.strike) return {
			strategy: "Bear put debit spread",
			direction: "Bearish, defined risk"
		};
		if (long && short && long.strike < short.strike) return {
			strategy: "Bull put credit spread",
			direction: "Bullish or neutral, defined risk"
		};
	}
	if (legs.length === 4) return {
		strategy: "Iron condor",
		direction: "Range, defined risk"
	};
	return {
		strategy: "Defined-risk combination",
		direction: "See legs"
	};
}
function packageAt(legs, spot, expiry, rate, dividend, now, lotSize) {
	let value = 0;
	for (const leg of legs) {
		const years = yearsToExpiry(expiry, now);
		const vol = leg.iv && leg.iv > 0 ? leg.iv : null;
		if (!vol) return null;
		const model = blackScholes({
			spot,
			strike: leg.strike,
			rate,
			dividend,
			vol,
			years,
			right: leg.right
		});
		if (!model) return null;
		const points = model.price * lotSize * leg.lots;
		value += leg.side === "long" ? points : -points;
	}
	return value;
}
function buildReport(input) {
	const { book, risk, schedule, now } = input;
	const spec = contractBySymbol(book.underlying);
	const lotSize = book.lotSize || spec?.lotSize || 0;
	const legs = input.legs.map((leg) => fillModelGreeks(leg, book.spot, book.expiry, input.rate, input.dividend, now));
	const charges = roundTripCharges(legs, lotSize, schedule);
	const payoff = expiryPayoff(legs, lotSize, charges.total);
	const named = describe(legs);
	const debit = Math.max(0, -entryCashflow(legs, lotSize));
	const blockers = [];
	if (!payoff.defined) blockers.push(...payoff.uncovered, "Maximum loss is not defined. Naked short options are not eligible.");
	if (!Number.isFinite(payoff.maxLoss)) blockers.push("Maximum loss could not be calculated.");
	if (lotSize <= 0) blockers.push("Lot size is missing.");
	if (book.stale) blockers.push("Market data is stale. No actionable setup is issued from it.");
	if (book.source === "model") blockers.push("Premiums are model estimates, not a live chain.");
	if (!risk.newAdviceAllowed) blockers.push("Risk controls are not allowing new actionable setups.");
	const loss = payoff.defined ? payoff.maxLoss : Number.POSITIVE_INFINITY;
	if (!fitsBudget(loss, risk.riskBudget)) blockers.push(`Maximum loss ${loss.toFixed(0)} is above the risk budget ${risk.riskBudget.toFixed(0)}. The lot is not resized to force a fit.`);
	if (debit > risk.availableCapital + 1e-6) blockers.push("Premium required is above capital left after the reserve and open risk.");
	if (input.openRisk + (Number.isFinite(loss) ? loss : 0) > risk.openRiskCap + 1e-6) blockers.push("Open planned risk would exceed the aggregate open-risk cap.");
	const spreads = legs.map((leg) => leg.bid != null && leg.ask != null ? {
		bid: leg.bid,
		ask: leg.ask,
		oiOk: true
	} : null);
	const wide = legs.some((leg) => leg.bid == null || leg.ask == null || !tight(leg.bid, leg.ask));
	if (wide) blockers.push("Bid/ask is missing or wider than the liquidity rule.");
	const thinOi = book.rows.some((row) => {
		if (!legs.some((leg) => leg.strike === row.strike)) return false;
		return legs.some((leg) => {
			const oi = leg.right === "call" ? row.callOi : row.putOi;
			return !finite(oi) || oi < lotSize * 100;
		});
	});
	if (thinOi) blockers.push("Open interest is below 100 lots or was not supplied.");
	if (yearsToExpiry(book.expiry, now) <= 0) blockers.push("Expiry is not in the future.");
	const hardFail = blockers.some((item) => item.includes("not defined") || item.includes("Naked") || item.includes("risk budget") || item.includes("Lot size") || item.includes("could not") || item.includes("Expiry") || item.includes("aggregate"));
	const soft = blockers.length > 0 && !hardFail;
	let status = "VALIDATED_ADVISORY_SETUP";
	if (!payoff.defined || hardFail) status = "INVALIDATED";
	else if (book.source === "model" || book.source === "manual") status = "RESEARCH_CANDIDATE";
	else if (soft || book.stale || !risk.newAdviceAllowed) status = "WATCHLIST";
	if (blockers.some((item) => item.includes("risk budget") || item.includes("reserve") || item.includes("aggregate") || item.includes("stale") || item.includes("Risk controls"))) status = payoff.defined ? "INVALIDATED" : "INVALIDATED";
	const rupeeDelta = legs.reduce((sum, leg) => {
		if (!finite(leg.delta)) return sum;
		const sign = leg.side === "long" ? 1 : -1;
		return sum + leg.delta * sign * lotSize * leg.lots;
	}, 0);
	const theta = legs.every((leg) => finite(leg.theta)) ? legs.reduce((sum, leg) => sum + (leg.theta ?? 0) * (leg.side === "long" ? 1 : -1) * lotSize * leg.lots, 0) : null;
	const vega = legs.every((leg) => finite(leg.vega)) ? legs.reduce((sum, leg) => sum + (leg.vega ?? 0) * (leg.side === "long" ? 1 : -1) * lotSize * leg.lots, 0) : null;
	const gamma = legs.every((leg) => finite(leg.gamma)) ? legs.reduce((sum, leg) => sum + (leg.gamma ?? 0) * (leg.side === "long" ? 1 : -1) * lotSize * leg.lots, 0) : null;
	const support = input.levels?.previousDayLow != null ? `Previous day low ${input.levels.previousDayLow.toFixed(2)}` : "Previous day low is not in the loaded candles.";
	const resistance = input.levels?.previousDayHigh != null ? `Previous day high ${input.levels.previousDayHigh.toFixed(2)}` : "Previous day high is not in the loaded candles.";
	const scenarios = [
		input.levels?.previousDayLow,
		book.spot,
		input.levels?.previousDayHigh
	].filter((value) => finite(value)).map((underlying) => {
		const packageValue = packageAt(legs, underlying, book.expiry, input.rate, input.dividend, now, lotSize);
		const pnl = packageValue == null ? null : packageValue + entryCashflow(legs, lotSize) - charges.total;
		return {
			label: underlying === book.spot ? "Spot unchanged, model" : "Level, model",
			underlying,
			package: packageValue,
			pnl,
			note: "Black–Scholes estimate with the leg IV held constant. Not a traded price and not a guaranteed outcome."
		};
	});
	const rewardRisk = payoff.maxProfit != null && loss > 0 && Number.isFinite(loss) ? payoff.maxProfit / loss : null;
	return {
		id: `${book.underlying}-${book.expiry}-${legs.map((leg) => `${leg.side[0]}${leg.right[0]}${leg.strike}x${leg.lots}`).join("/")}`,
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
		entryText: legs.map((leg) => `${leg.side} ${leg.right} ${leg.strike} at ${leg.premium.toFixed(2)} (bid ${leg.bid ?? "—"} / ask ${leg.ask ?? "—"})`).join("; "),
		stopPlan: "Premium plan: reconsider if the long premium is about half the entry, or if the underlying breaks the cited level. This is not an order. The risk budget uses the full contractual maximum loss, because a stop can be skipped.",
		targets: [
			resistance,
			support,
			"A third target is not invented when the structure does not justify one."
		],
		capitalRequired: debit,
		maxLoss: Number.isFinite(loss) ? loss : Number.POSITIVE_INFINITY,
		maxProfit: payoff.maxProfit,
		breakevens: payoff.breakevens,
		rewardRisk,
		rupeeDelta: legs.every((leg) => finite(leg.delta)) ? rupeeDelta : null,
		gamma,
		theta,
		vega,
		greekSource: legs.some((leg) => leg.greekSource === "model") ? "Model where the chain greek was missing. Chain greeks kept where present." : "Chain greeks where the feed supplied them.",
		ivText: legs.map((leg) => `${leg.right} ${leg.strike}: ${leg.iv != null ? `${(leg.iv * 100).toFixed(1)}%` : "not supplied"}`).join("; "),
		liquidity: thinOi || wide ? "Fails the desk liquidity rule." : "Spread and open interest passed the desk rule.",
		spreadText: spreads.map((item, index) => {
			const leg = legs[index];
			if (!item || !leg) return "spread unknown";
			return `${leg.right} ${leg.strike}: ${(item.ask - item.bid).toFixed(2)}`;
		}).join("; "),
		charges: charges.total,
		support,
		resistance,
		rationale: `${named.strategy}. Expiry payoff is contractual only if the structure is held to expiry and the fills match these quotes. Nothing here has been sent to a broker.`,
		probabilityNote: "Chain or model delta is a rough chance of expiring in the money for a single option, not a probability of making money after costs. No win rate is claimed.",
		confidence: input.paperDays >= 60 ? "low" : "insufficient",
		assumptions: [
			"European expiry payoff. Indian index and stock options are treated as European.",
			`Interest rate ${(input.rate * 100).toFixed(1)}% and dividend yield ${(input.dividend * 100).toFixed(1)}% are assumptions, not forecasts.`,
			"Charges use the estimate schedule plus the brokerage setting. Confirm them on a contract note.",
			"A credit is hypothetical until you sell the spread yourself. It is not cash the desk has received.",
			"Five-minute polling is not real-time protection."
		],
		invalidation: [
			"Quote moves outside the shown bid/ask before you act.",
			"Chain timestamp goes stale.",
			"Underlying breaks the cited day level against the idea.",
			"Risk limits flip the desk into a halt."
		],
		sources: [book.source === "indmoney-readonly" ? "INDmoney read-only chain" : book.source === "manual" ? "Manual quotes you typed" : "Black–Scholes illustration, not a market", `Lot size ${lotSize}. Catalogue note ${spec?.expiryStyle ?? "confirm the contract"}`],
		blockers,
		scenarios,
		curve: payoff.curve,
		banner: BANNER
	};
}
function combos(rows) {
	const out = [];
	for (const row of rows) for (const right of ["call", "put"]) {
		const leg = legFrom(row, right, "long", 1, "chain");
		if (leg) out.push([leg]);
	}
	for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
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
	return out;
}
function scanBook(input) {
	const now = input.now ?? /* @__PURE__ */ new Date();
	const schedule = input.schedule ?? {
		...NSE_CHARGE_ESTIMATE,
		brokeragePerOrder: NSE_CHARGE_ESTIMATE.brokeragePerOrder
	};
	if (!input.book || input.book.rows.length === 0) return [noTrade(now, input.book, "No option chain is loaded. The desk will not invent strikes or premiums.", null)];
	const ranked = combos(input.book.rows).map((legs) => buildReport({
		legs,
		book: input.book,
		risk: input.risk,
		levels: input.levels,
		schedule,
		now,
		rate: input.rate ?? .065,
		dividend: input.dividend ?? .012,
		paperDays: input.paperDays,
		openRisk: input.risk.openRisk
	})).sort((a, b) => rank(a) - rank(b) || a.maxLoss - b.maxLoss);
	if (ranked.filter((item) => item.status === "VALIDATED_ADVISORY_SETUP" || item.status === "WATCHLIST" || item.status === "RESEARCH_CANDIDATE").length === 0) {
		const smallest = ranked.filter((item) => Number.isFinite(item.maxLoss)).sort((a, b) => a.maxLoss - b.maxLoss)[0];
		return [noTrade(now, input.book, smallest ? `Smallest defined one-lot maximum loss on this chain is about ₹${smallest.maxLoss.toFixed(0)}, against a risk budget of ₹${input.risk.riskBudget.toFixed(0)}. NO TRADE.` : "No defined-risk structure on this chain fits the rules. NO TRADE.", smallest ?? null), ...ranked.slice(0, 6)];
	}
	return ranked.slice(0, 12);
}
function rank(report) {
	if (report.status === "VALIDATED_ADVISORY_SETUP") return 0;
	if (report.status === "WATCHLIST") return 1;
	if (report.status === "RESEARCH_CANDIDATE") return 2;
	if (report.status === "NO_TRADE") return 3;
	return 4;
}
function noTrade(now, book, reason, nearest) {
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
		assumptions: ["Capital preservation outranks the weekly aspiration."],
		invalidation: ["A later chain can be checked again. This note expires when the data changes."],
		sources: ["Desk risk engine", nearest ? `Nearest rejected idea: ${nearest.strategy}` : "No priced structure"],
		blockers: [reason],
		scenarios: [],
		curve: [],
		banner: BANNER
	};
}
/** Rejects a model that tries to smuggle an order or a naked short past the engine. */
function acceptModelComment(raw, engineBlocked) {
	if (!raw || typeof raw !== "object") return {
		ok: false,
		text: "Grok returned an unreadable answer. No analysis was invented.",
		stance: "NO_TRADE"
	};
	const body = raw;
	const summary = typeof body.summary === "string" ? body.summary.slice(0, 1800) : "";
	if (!summary) return {
		ok: false,
		text: "Grok returned an empty answer. No analysis was invented.",
		stance: "NO_TRADE"
	};
	const lowered = summary.toLowerCase();
	if (lowered.includes("order placed") || lowered.includes("i bought") || lowered.includes("i sold") || lowered.includes("execute the order")) return {
		ok: false,
		text: "The model answer implied an execution. It was discarded.",
		stance: "NO_TRADE"
	};
	if (engineBlocked) return {
		ok: true,
		text: summary,
		stance: "NO_TRADE"
	};
	return {
		ok: true,
		text: summary,
		stance: body.stance === "NO_TRADE" ? "NO_TRADE" : "COMMENT"
	};
}
//#endregion
export { parseYahoo as C, unwrapToolPayload as D, scanBook as E, weeklyPlausibility as O, parseManualCsv as S, roundTripCharges as T, marketClock as _, ZERO_CHARGES as a, parseIndCandles as b, blackScholes as c, inr as d, isLooser as f, liquidationValue as g, istWeekKey as h, VIX_IND_KEY as i, yearsToExpiry as k, contractBySymbol as l, istDateKey as m, INITIAL_SETTINGS as n, acceptModelComment as o, istClock as p, NSE_CHARGE_ESTIMATE as r, assess as s, CONTRACTS as t, entryCashflow as u, parseHistoryCsv as v, replayNav as w, parseIndChain as x, parseIndBook as y };
