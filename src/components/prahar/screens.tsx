import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { contractBySymbol, inr, istDateKey, yearsToExpiry, type ContractSpec } from "@/lib/advisor/contracts";
import { packIndicators, sessionLevels, type Candle } from "@/lib/advisor/indicators";
import { dayRhymes } from "@/lib/advisor/analog";
import { blackScholes, NSE_CHARGE_ESTIMATE } from "@/lib/advisor/math";
import { parseHistoryCsv, parseManualCsv, type PublicQuote } from "@/lib/advisor/parse";
import { runBacktest } from "@/lib/advisor/backtest";
import { weeklyPlausibility, type RiskAssessment } from "@/lib/advisor/risk";
import { scanBook, type AdviceReport, type ChainBook, type ChainRow } from "@/lib/advisor/scan";
import type { IndFeed, PublicFeed } from "@/lib/desk.functions";
import type { PaperPosition } from "@/lib/advisor/store";
import { Button, Panel, Stat } from "./ui";

const STATUS: Record<AdviceReport["status"], string> = {
  NO_TRADE: "No trade",
  VALIDATED_ADVISORY_SETUP: "Validated advisory setup",
  WATCHLIST: "Watchlist",
  RESEARCH_CANDIDATE: "Research candidate",
  INVALIDATED: "Invalidated",
};

export type ScreenProps = {
  view: string;
  risk: RiskAssessment;
  reports: AdviceReport[];
  feed: PublicFeed | null;
  ind: IndFeed | null;
  feedError: string | null;
  busy: string | null;
  comment: string | null;
  commentError: string | null;
  paperDays: number;
  papers: PaperPosition[];
  ledger: { id: string; at: string; kind: string; amount: number; note: string }[];
  incidents: { id: string; at: string; kind: string; detail: string }[];
  audits: { id: string; at: string; kind: string; detail: string }[];
  snapshots: { at: string; equity: number; nav: number }[];
  settings: {
    riskPerTrade: number;
    dailyLoss: number;
    weeklyLoss: number;
    drawdownStop: number;
    emergencyEquity: number;
    reserveFraction: number;
    maxOpenRisk: number;
    weeklyTarget: number;
    brokeragePerOrder: number;
  };
  haltAck: boolean;
  liveBreach: boolean;
  candles: Candle[];
  daily: Candle[];
  weekly: Candle[];
  onPublic: () => void;
  onInd: (positions: boolean) => void;
  onAsk: (question: string, context: string, blocked: boolean) => void;
  onDeposit: (amount: number, note: string) => string | null;
  onWithdraw: (amount: number) => string | null;
  onSettings: (next: ScreenProps["settings"], phrase: string) => string | null;
  onAck: () => void;
  onPaper: (report: AdviceReport) => string | null;
  onMark: (id: string, mark: number) => void;
  onClose: (id: string, mark: number, charges: number) => string | null;
  onReset: (phrase: string) => string | null;
  onStake: (capital: number, lossFraction: number) => string | null;
};

function tone(status: AdviceReport["status"]): string {
  if (status === "NO_TRADE") return "text-brass";
  if (status === "VALIDATED_ADVISORY_SETUP") return "text-up";
  if (status === "INVALIDATED") return "text-down";
  return "text-fg";
}

function overlayQuote(quote: PublicQuote | undefined, price: number | null | undefined): PublicQuote | undefined {
  if (!quote || price == null) return quote;
  return { ...quote, price, error: null };
}

function QuoteCard({ title, quote, note }: { title: string; quote: PublicQuote | undefined; note: string }) {
  const change =
    quote?.price != null && quote.previous != null && quote.previous !== 0
      ? ((quote.price - quote.previous) / quote.previous) * 100
      : null;
  const digits = quote?.price != null && quote.price < 100 ? 2 : 1;
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{title}</p>
      <p className="mt-2 font-serif text-3xl tabular-nums text-fg">
        {quote?.price != null ? quote.price.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits }) : "—"}
      </p>
      <p className={`mt-1 text-sm tabular-nums ${change != null && change < 0 ? "text-down" : "text-up"}`}>
        {change == null ? "No change computed" : `${change > 0 ? "+" : ""}${change.toFixed(2)}% vs previous close`}
      </p>
      <p className="mt-2 text-xs text-muted">{quote?.error ?? note}</p>
    </div>
  );
}

function ReportCard({ report, onPaper }: { report: AdviceReport; onPaper?: (report: AdviceReport) => void }) {
  return (
    <article className="rounded-lg border border-line bg-surface-2 p-4">
      <p className={`text-sm font-medium ${tone(report.status)}`}>
        {report.grade ? `Grade ${report.grade} · ` : ""}
        {STATUS[report.status]}
      </p>
      <h3 className="mt-1 font-serif text-2xl text-fg">{report.strategy}</h3>
      <p className="text-sm text-muted">
        {report.underlying} · {report.expiry} · {report.direction}
      </p>
      <p className="mt-3 text-sm text-fg">{report.rationale}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <p>Max loss {Number.isFinite(report.maxLoss) ? inr(report.maxLoss) : "Undefined"}</p>
        <p>Max profit {report.maxProfit == null ? "Undefined" : inr(report.maxProfit)}</p>
        <p>Capital {inr(report.capitalRequired)}</p>
        <p>Charges est. {inr(report.charges)}</p>
        <p>Rupee delta {report.rupeeDelta == null ? "—" : inr(report.rupeeDelta, 1)}</p>
        <p>Reward/risk {report.rewardRisk == null ? "—" : report.rewardRisk.toFixed(2)}</p>
        <p>Sketch chance {report.pop == null ? "—" : `${(report.pop * 100).toFixed(0)}%`}</p>
        <p>Sketch edge {report.edge == null ? "—" : inr(report.edge)}</p>
      </div>
      <p className="mt-3 text-sm text-muted">Entry: {report.entryText}</p>
      <p className="mt-1 text-sm text-muted">{report.stopPlan}</p>
      <p className="mt-1 text-sm text-muted">Spread: {report.spreadText}</p>
      <p className="mt-1 text-sm text-muted">IV: {report.ivText}</p>
      <p className="mt-1 text-sm text-muted">
        Theta {report.theta == null ? "—" : inr(report.theta, 0)} /day · Vega {report.vega == null ? "—" : report.vega.toFixed(2)} · Gamma{" "}
        {report.gamma == null ? "—" : report.gamma.toFixed(4)}
      </p>
      <p className="mt-1 text-xs text-muted">{report.greekSource}</p>
      <p className="mt-2 text-sm text-fg">{report.support}. {report.resistance}.</p>
      {report.blockers.length > 0 ? (
        <ul className="mt-3 list-disc pl-5 text-sm text-down">
          {report.blockers.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
      {report.scenarios.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-3">Underlying</th>
                <th className="py-1 pr-3">Model value</th>
                <th className="py-1">Model P&L</th>
              </tr>
            </thead>
            <tbody>
              {report.scenarios.map((scene) => (
                <tr key={`${scene.label}-${scene.underlying}`} className="border-t border-line">
                  <td className="py-1 pr-3 tabular-nums">{scene.underlying.toFixed(1)}</td>
                  <td className="py-1 pr-3 tabular-nums">{scene.package == null ? "—" : inr(scene.package)}</td>
                  <td className="py-1 tabular-nums">{scene.pnl == null ? "—" : inr(scene.pnl)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-muted">{report.scenarios[0]?.note}</p>
        </div>
      ) : null}
      <p className="mt-3 text-xs text-brass">{report.banner}</p>
      <p className="mt-1 text-xs text-muted">{report.probabilityNote} Confidence: {report.confidence}.</p>
      {onPaper && report.status === "VALIDATED_ADVISORY_SETUP" ? (
        <Button className="mt-3" tone="brass" onClick={() => onPaper(report)}>
          Book as paper only
        </Button>
      ) : null}
    </article>
  );
}

export function Screens(props: ScreenProps) {
  if (props.view === "market") return <Market {...props} />;
  if (props.view === "setups") return <Setups {...props} />;
  if (props.view === "lab") return <Lab {...props} />;
  if (props.view === "paper") return <Paper {...props} />;
  if (props.view === "capital") return <Capital {...props} />;
  if (props.view === "safety") return <Safety {...props} />;
  if (props.view === "method") return <Method />;
  return <Overview {...props} />;
}

function StakeBox({
  equity,
  loss,
  onStake,
}: {
  equity: number;
  loss: number;
  onStake: (capital: number, lossFraction: number) => string | null;
}) {
  const [capital, setCapital] = useState(String(Math.round(equity)));
  const [pct, setPct] = useState(String(Math.round(loss * 100)));
  const [message, setMessage] = useState<string | null>(null);
  return (
    <form
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        setMessage(onStake(Number(capital), Number(pct) / 100));
      }}
    >
      <label className="text-sm text-muted">
        Capital you will use (₹)
        <input value={capital} onChange={(event) => setCapital(event.target.value)} inputMode="decimal" />
      </label>
      <label className="text-sm text-muted">
        Loss you will accept (% of that capital)
        <input value={pct} onChange={(event) => setPct(event.target.value)} inputMode="decimal" />
      </label>
      <Button type="submit" tone="brass">
        Apply
      </Button>
      <p className="text-xs text-muted sm:col-span-3">
        {message ??
          "These two numbers are the only stake inputs. 40% is the ceiling. One idea that loses the full cap pauses new ideas. This does not place an order."}
      </p>
    </form>
  );
}

function Overview(props: ScreenProps) {
  const plan = weeklyPlausibility(props.risk.equity, props.settings);
  const ideas = props.reports.filter((item) => item.status !== "NO_TRADE" && item.grade);
  const lead = ideas[0] ?? props.reports[0];
  const chainMissing = !props.ind?.nifty;
  const rhyme = useMemo(() => dayRhymes(props.daily), [props.daily]);
  const bars = rhyme.matches.map((item) => ({
    date: item.date.slice(5),
    next: Number((item.nextReturn * 100).toFixed(2)),
  }));
  return (
    <div className="grid gap-4">
      <Panel title="Your stake">
        <StakeBox equity={props.risk.equity} loss={props.settings.riskPerTrade} onStake={props.onStake} />
      </Panel>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Simulated equity" value={inr(props.risk.equity)} hint="The capital figure above, plus paper results" />
        <Stat label="Loss cap" value={inr(props.risk.riskBudget)} hint={`${(props.settings.riskPerTrade * 100).toFixed(0)}% of equity, one idea`} />
        <Stat label="Day result" value={inr(props.risk.dayPnl)} hint={`Pause at ${inr(props.risk.dayLimit)}`} />
        <Stat label="Drawdown" value={`${(props.risk.drawdown * 100).toFixed(1)}%`} hint="Deposits do not reset the peak" />
      </div>
      <Panel title={ideas.length > 0 ? "Ideas this refresh" : "No trade"}>
        {ideas.length === 0 ? (
          <p className="text-sm text-fg">
            {chainMissing
              ? "Nothing is listed because this desk has not received an INDmoney option chain. It will not invent strikes or premiums."
              : (lead?.rationale ?? "The loaded chain produced no defined-risk spread with a positive expiry profit after charges.")}
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted">
              Ordered by a binary expiry sketch after charges, not by the biggest theoretical profit. A positive sketch is still not a forecast.
              Grade D means the sketch is negative. Validated means the maximum loss also fits {inr(props.risk.riskBudget)} and the chain is fresh.
              Nothing is sent to a broker.
            </p>
            <div className="grid gap-3">
              {ideas.map((report) => (
                <ReportCard key={report.id} report={report} />
              ))}
            </div>
          </>
        )}
        <p className="mt-3 text-xs text-brass">ADVISORY ONLY — USER MUST VERIFY AND EXECUTE MANUALLY. PERSONAL RESEARCH. NOT SEBI CERTIFIED.</p>
      </Panel>
      <Panel title="What followed similar days">
        <p className="text-sm text-fg">
          {rhyme.sessionDate
            ? `${rhyme.weekday} ${rhyme.sessionDate}. Prior session ${rhyme.priorReturn == null ? "—" : `${(rhyme.priorReturn * 100).toFixed(2)}%`}. Matches ${rhyme.matches.length}. Median next close ${rhyme.medianNext == null ? "—" : `${(rhyme.medianNext * 100).toFixed(2)}%`}. Share that closed up ${rhyme.upShare == null ? "—" : `${(rhyme.upShare * 100).toFixed(0)}%`}.`
            : rhyme.note}
        </p>
        <p className="mt-2 text-xs text-muted">{rhyme.note}</p>
        {bars.length > 0 ? (
          <div className="mt-3 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars}>
                <XAxis dataKey="date" tick={{ fill: "currentColor", fontSize: 11 }} />
                <YAxis tick={{ fill: "currentColor", fontSize: 11 }} unit="%" />
                <Tooltip />
                <Bar dataKey="next" fill="currentColor" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : null}
      </Panel>
      <Panel title="Sentiment and news">
        <p className="text-sm text-fg">
          India VIX {props.ind?.vix == null ? (props.feed?.vix.price == null ? "not loaded" : props.feed.vix.price.toFixed(2)) : props.ind.vix.toFixed(2)}.
          Nifty last change {props.feed?.nifty.price != null && props.feed.nifty.previous ? `${(((props.feed.nifty.price - props.feed.nifty.previous) / props.feed.nifty.previous) * 100).toFixed(2)}%` : "not computed"}.
          The index details call did not return a news list, so there is no headline score. Price and VIX are context. They do not override the loss cap.
        </p>
      </Panel>
      <Panel title="Lessons, not copied strategies">
        <ul className="list-disc pl-5 text-sm text-fg">
          <li>Accounts that survived options sold defined risk, or sized a naked short far smaller than the account. This desk still refuses naked shorts.</li>
          <li>A high theoretical reward against a far strike is usually the worse bet. The sketch above is there to stop that sort.</li>
          <li>Public premium-selling practice is to trade liquid strikes and cut winners before expiry week squeezes the last premium. It is a lesson, not a signal.</li>
          <li>Open interest is positioning, not proof of who is right.</li>
          <li>A 40% loss cap can end the account on one gap. Traders who lasted usually risked a small slice, not 40%. The cap is yours. The desk will not raise it.</li>
        </ul>
        <p className="mt-2 text-xs text-muted">
          Tradetron is connected read-only. The signed-in account has no saved strategy templates, so no entry rules were copied. Patni Capital's unpublished Nifty basket was not extracted. This desk cannot deploy a strategy or send an order.
        </p>
      </Panel>
      <Panel title="INDmoney book">
        <p className="text-sm text-fg">
          {props.ind?.ok
            ? `Read-only. Cash equity ${props.ind.equityValue == null ? "not loaded" : inr(props.ind.equityValue)}. Open derivative legs ${props.ind.positions?.filter((row) => row.book === "derivative").length ?? 0}. Open derivative orders ${props.ind.openOrderCount ?? "—"}.`
            : props.ind?.pending
              ? "Waiting for the read-only grant. The book is not guessed."
              : "The connection has not returned a snapshot yet."}
        </p>
        <p className="mt-2 text-xs text-muted">This figure is your INDmoney Indian-stocks value, not the paper desk. Nothing here can be sold from Prahari.</p>
      </Panel>
      <Panel title="Weekly aspiration">
        <p className="text-sm text-fg">{plan.narrative}</p>
        <p className="mt-2 text-sm text-muted">
          Equity that would make that perfect week equal the aspiration, still assuming no losses:{" "}
          {plan.equityForTarget == null ? "—" : inr(plan.equityForTarget)}. That is arithmetic, not a target the desk will chase.
        </p>
      </Panel>
    </div>
  );
}

function Market(props: ScreenProps) {
  const pack = packIndicators(props.candles, true);
  const daily = packIndicators(props.daily, false);
  const levels = sessionLevels(props.daily, props.weekly);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <Button tone="brass" disabled={props.busy !== null} onClick={props.onPublic}>
          {props.busy === "public" ? "Refreshing public feed…" : "Refresh delayed public feed"}
        </Button>
        <Button disabled={props.busy !== null} onClick={() => props.onInd(true)}>
          {props.busy === "ind" ? "Reading INDmoney…" : "Refresh INDmoney snapshot"}
        </Button>
      </div>
      {props.feedError ? <p className="text-sm text-down">{props.feedError}</p> : null}
      {props.ind?.pending ? <p className="text-sm text-muted">{props.ind.error}</p> : props.ind?.error ? <p className="text-sm text-down">{props.ind.error}</p> : null}
      {props.ind?.note ? <p className="text-xs text-muted">{props.ind.note}</p> : null}
      <div className="grid gap-3 lg:grid-cols-2">
        <QuoteCard
          title="Nifty 50"
          quote={overlayQuote(props.feed?.nifty, props.ind?.niftySpot)}
          note={
            props.ind?.nifty
              ? `INDmoney snapshot. Expiry ${props.ind.nifty.expiry}, lot ${props.ind.nifty.lotSize}. Change uses the delayed public previous close.`
              : "Delayed public index points. Not an exchange tick and not an option price."
          }
        />
        <QuoteCard
          title="Nifty Bank"
          quote={overlayQuote(props.feed?.bank, props.ind?.bankSpot)}
          note={props.ind?.bank ? `INDmoney snapshot. Expiry ${props.ind.bank.expiry}, lot ${props.ind.bank.lotSize}.` : "Delayed public index points."}
        />
        <QuoteCard title="India VIX" quote={props.feed?.vix} note={props.ind?.vix != null ? `INDmoney read ${props.ind.vix.toFixed(2)} when that snapshot loaded.` : "Index points, not a rupee price."} />
        <QuoteCard title="S&P 500" quote={props.feed?.spx} note="US index points, previous session context. Not a reason to trade an Indian option." />
      </div>
      <Panel title="Nifty indicators">
        <div className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
          <p>RSI 14 {pack.rsi14?.toFixed(1) ?? daily.rsi14?.toFixed(1) ?? "—"}</p>
          <p>EMA 20 {pack.ema20?.toFixed(1) ?? daily.ema20?.toFixed(1) ?? "—"}</p>
          <p>ATR 14 {pack.atr14?.toFixed(1) ?? daily.atr14?.toFixed(1) ?? "—"}</p>
          <p>Session VWAP {pack.vwap?.toFixed(1) ?? "—"}</p>
          <p>Prior day high {levels.previousDayHigh?.toFixed(1) ?? "—"}</p>
          <p>Prior day low {levels.previousDayLow?.toFixed(1) ?? "—"}</p>
          <p>Prior week high {levels.previousWeekHigh?.toFixed(1) ?? "—"}</p>
          <p>Prior week low {levels.previousWeekLow?.toFixed(1) ?? "—"}</p>
        </div>
        <p className="mt-3 text-xs text-muted">
          Breadth, participant flow, and a full stock futures scan are not in this feed. They are not filled in with guesses.
          MACD histogram {daily.macd ? daily.macd.hist.toFixed(1) : "—"}. Bollinger mid {daily.bollinger?.mid.toFixed(1) ?? "—"}.
        </p>
        <p className="mt-2 text-xs text-muted">
          {props.feed ? `Public feed fetched ${new Date(props.feed.fetchedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}. ${props.feed.clock}.` : "Public feed has not loaded."}{" "}
          A holiday can fall on a weekday. The clock does not know the exchange calendar.
        </p>
      </Panel>
    </div>
  );
}

function Setups(props: ScreenProps) {
  const [question, setQuestion] = useState("");
  const lead = props.reports[0];
  const blocked = !props.risk.newAdviceAllowed || !lead || lead.status !== "VALIDATED_ADVISORY_SETUP";
  const context = [
    `Equity ${props.risk.equity.toFixed(0)}. Risk budget ${props.risk.riskBudget.toFixed(0)}. New advice allowed: ${props.risk.newAdviceAllowed}.`,
    `Engine stance: ${lead?.status ?? "NO_TRADE"}. ${lead?.rationale ?? "No chain."}`,
    props.risk.reasons.join(" "),
  ].join("\n");
  return (
    <div className="grid gap-4">
      <Panel title="Chain scan">
        <p className="mb-3 text-sm text-muted">
          The scan prices one lot of long options and defined-risk verticals. Naked shorts are discarded. A cheap premium is not enough:
          maximum loss has to fit the budget.
        </p>
        {props.ind?.nifty ? (
          <p className="mb-3 text-sm text-fg">
            Nifty spot {inr(props.ind.nifty.spot, 2)} · expiry {props.ind.nifty.expiry} · lot {props.ind.nifty.lotSize} · PCR{" "}
            {props.ind.nifty.pcr ?? "—"}. A vendor PCR label is not a signal. Data {props.ind.nifty.stale ? "is not fresh enough for a validated setup." : "is inside the freshness window."}
          </p>
        ) : (
          <p className="mb-3 text-sm text-muted">Load a read-only chain from Market, or build a manual one in the lab.</p>
        )}
        <div className="grid gap-3">
          {props.reports.map((report) => (
            <ReportCard key={report.id} report={report} onPaper={props.onPaper} />
          ))}
        </div>
      </Panel>
      <Panel title="Grok commentary">
        <p className="mb-3 text-sm text-muted">
          Grok can explain the engine. It cannot change the budget, invent a fill, or send an order. This button is the only time a model is called.
        </p>
        <textarea value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Optional note. Headlines you paste are untrusted." />
        <Button className="mt-3" tone="brass" disabled={props.busy !== null} onClick={() => props.onAsk(question, context, blocked)}>
          {props.busy === "grok" ? "Asking…" : "Ask Grok to comment"}
        </Button>
        {props.commentError ? <p className="mt-3 text-sm text-down">{props.commentError}</p> : null}
        {props.comment ? <p className="mt-3 text-sm text-fg">{props.comment}</p> : null}
      </Panel>
    </div>
  );
}

function modelRows(spot: number, step: number, expiry: string): ChainRow[] {
  const years = Math.max(yearsToExpiry(expiry), 1 / 365);
  const atm = Math.round(spot / step) * step;
  const rows: ChainRow[] = [];
  for (let i = -4; i <= 4; i++) {
    const strike = atm + i * step;
    const call = blackScholes({ spot, strike, rate: 0.065, dividend: 0.012, vol: 0.16, years, right: "call" });
    const put = blackScholes({ spot, strike, rate: 0.065, dividend: 0.012, vol: 0.16, years, right: "put" });
    if (!call || !put) continue;
    rows.push({
      strike,
      callBid: call.price * 0.99,
      callAsk: call.price * 1.01,
      putBid: put.price * 0.99,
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
      lotSize: null,
    });
  }
  return rows;
}

function Lab(props: ScreenProps) {
  const spec = contractBySymbol("NIFTY");
  const [symbol, setSymbol] = useState<ContractSpec["symbol"]>("NIFTY");
  const chosen = contractBySymbol(symbol) ?? spec;
  const [expiry, setExpiry] = useState("2026-12-15");
  const [spot, setSpot] = useState(props.ind?.nifty?.spot ?? props.feed?.nifty.price ?? 0);
  const [lot, setLot] = useState(chosen?.lotSize ?? 65);
  const [csv, setCsv] = useState("strike,call_bid,call_ask,put_bid,put_ask,call_oi,put_oi");
  const [rows, setRows] = useState<ChainRow[]>([]);
  const [source, setSource] = useState<ChainBook["source"]>("manual");
  const [history, setHistory] = useState("");
  const book = useMemo<ChainBook | null>(() => {
    if (!chosen || rows.length === 0 || spot <= 0) return null;
    return {
      underlying: chosen.symbol === "BANKNIFTY" ? "BANKNIFTY" : "NIFTY",
      expiry,
      spot,
      spotAt: null,
      retrievedAt: new Date().toISOString(),
      source,
      pcr: null,
      rows,
      stale: source !== "indmoney-readonly",
      lotSize: lot,
    };
  }, [chosen, rows, spot, expiry, source, lot]);
  const reports = useMemo(() => {
    if (!book) return [];
    return scanBook({
      book,
      risk: props.risk,
      levels: sessionLevels(props.daily, props.weekly),
      schedule: { ...NSE_CHARGE_ESTIMATE, brokeragePerOrder: props.settings.brokeragePerOrder },
      paperDays: props.paperDays,
    });
  }, [book, props.risk, props.daily, props.weekly, props.settings.brokeragePerOrder, props.paperDays]);
  const report = reports.find((item) => item.curve.length > 0) ?? reports[0] ?? null;
  const backtest = useMemo(() => runBacktest(parseHistoryCsv(history), { ...NSE_CHARGE_ESTIMATE, brokeragePerOrder: props.settings.brokeragePerOrder }), [history, props.settings.brokeragePerOrder]);
  return (
    <div className="grid gap-4">
      <Panel title="Strategy laboratory">
        <p className="mb-3 text-sm text-muted">
          Simulation only. A model chain is not the market, and a manual chain is not validated just because the numbers fit.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm text-muted">
            Underlying
            <select value={symbol} onChange={(event) => {
              const next = event.target.value as ContractSpec["symbol"];
              setSymbol(next);
              const item = contractBySymbol(next);
              if (item) setLot(item.lotSize);
            }}>
              <option value="NIFTY">Nifty</option>
              <option value="BANKNIFTY">Bank Nifty</option>
            </select>
          </label>
          <label className="text-sm text-muted">Expiry<input value={expiry} onChange={(event) => setExpiry(event.target.value)} /></label>
          <label className="text-sm text-muted">Spot<input type="number" value={spot || ""} onChange={(event) => setSpot(Number(event.target.value))} /></label>
          <label className="text-sm text-muted">Lot size<input type="number" value={lot} onChange={(event) => setLot(Number(event.target.value))} /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            onClick={() => {
              if (!chosen || spot <= 0) return;
              setRows(modelRows(spot, chosen.strikeStep, expiry));
              setSource("model");
            }}
          >
            Illustrative model chain
          </Button>
          <Button
            onClick={() => {
              const chain = symbol === "BANKNIFTY" ? props.ind?.bank : props.ind?.nifty;
              if (!chain) return;
              setRows(chain.rows);
              setSpot(chain.spot);
              setExpiry(chain.expiry);
              setLot(chain.lotSize);
              setSource("indmoney-readonly");
            }}
          >
            Use loaded read-only chain
          </Button>
        </div>
        <label className="mt-3 block text-sm text-muted">
          Or paste bid/ask rows
          <textarea value={csv} onChange={(event) => setCsv(event.target.value)} />
        </label>
        <Button className="mt-3" onClick={() => { setRows(parseManualCsv(csv)); setSource("manual"); }}>
          Use pasted quotes
        </Button>
        {report ? (
          <div className="mt-4">
            <ReportCard report={report} />
            {report.curve.length > 0 ? (
              <div className="mt-4 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.curve}>
                    <XAxis dataKey="spot" tick={{ fill: "var(--color-muted)", fontSize: 12 }} />
                    <YAxis tick={{ fill: "var(--color-muted)", fontSize: 12 }} />
                    <Tooltip />
                    <Area dataKey="pnl" stroke="var(--color-brass)" fill="var(--color-brass)" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">No structure yet. The desk will not invent a trade to fill the space.</p>
        )}
      </Panel>
      <Panel title="Historical file">
        <p className="mb-3 text-sm text-muted">
          Columns: date, underlying close, expiry, strike, call or put, bid, ask, lot size. If a signal day has no option row, that day is skipped.
          Today's chain is not reused as history.
        </p>
        <textarea value={history} onChange={(event) => setHistory(event.target.value)} placeholder="date,underlying,expiry,strike,right,bid,ask,lot" />
        <p className="mt-3 text-sm text-fg">
          {backtest.status === "BLOCKED"
            ? backtest.reason
            : `In-sample ${backtest.inSample.trades} trades, ${inr(backtest.inSample.pnl)}. Out-of-sample ${backtest.outOfSample.trades} trades, ${inr(backtest.outOfSample.pnl)}. ${backtest.reason}`}
        </p>
      </Panel>
    </div>
  );
}

function Paper(props: ScreenProps) {
  return (
    <div className="grid gap-4">
      <Panel title="Paper book">
        <p className="mb-3 text-sm text-brass">SIMULATED — NOT A BROKER FILL. These rows are not positions at INDmoney.</p>
        <p className="mb-3 text-sm text-muted">
          Observation days recorded: {props.paperDays} of 60. Booking is refused unless the risk engine validated the idea.
        </p>
        {props.papers.length === 0 ? <p className="text-sm text-muted">No simulated positions. At the current budget, that may be the correct book.</p> : null}
        <div className="grid gap-3">
          {props.papers.map((paper) => (
            <PaperRow key={paper.id} paper={paper} onMark={props.onMark} onClose={props.onClose} />
          ))}
        </div>
      </Panel>
      <Panel title="Read-only INDmoney book">
        <p className="mb-3 text-sm text-muted">
          Loaded from your connected account. Cash holdings and open derivative legs are shown together. This desk cannot close, hedge, or cancel anything it shows.
        </p>
        <Button disabled={props.busy !== null} onClick={() => props.onInd(true)}>
          {props.busy === "ind" ? "Reading INDmoney…" : "Refresh read-only book"}
        </Button>
        {props.ind?.positions && props.ind.positions.length > 0 ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="py-1 pr-3">Instrument</th>
                  <th className="py-1 pr-3">Book</th>
                  <th className="py-1 pr-3">Qty</th>
                  <th className="py-1 pr-3">Value</th>
                  <th className="py-1">P&L</th>
                </tr>
              </thead>
              <tbody>
                {props.ind.positions.map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="py-1 pr-3">{row.instrument}</td>
                    <td className="py-1 pr-3">{row.book === "equity" ? "Cash" : "F&O"}</td>
                    <td className="py-1 pr-3 tabular-nums">{row.quantity ?? "—"}</td>
                    <td className="py-1 pr-3 tabular-nums">{row.value == null ? "—" : inr(row.value)}</td>
                    <td className="py-1 tabular-nums">{row.pnl == null ? "—" : inr(row.pnl)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted">
              Open derivative orders visible: {props.ind.openOrderCount ?? "—"}. Cash equity value{" "}
              {props.ind.equityValue == null ? "—" : inr(props.ind.equityValue)}. There is no cancel control here.
              {props.ind.positions.every((row) => row.book !== "derivative")
                ? " No open futures or options legs came back."
                : ""}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">
            {props.ind?.positions
              ? "The snapshot returned no cash holdings and no open derivative legs."
              : "No position snapshot loaded."}
          </p>
        )}
      </Panel>
    </div>
  );
}

function PaperRow({
  paper,
  onMark,
  onClose,
}: {
  paper: PaperPosition;
  onMark: (id: string, mark: number) => void;
  onClose: (id: string, mark: number, charges: number) => string | null;
}) {
  const [mark, setMark] = useState(paper.markCash);
  const [message, setMessage] = useState<string | null>(null);
  const pnl = (paper.status === "closed" ? paper.realised : mark + paper.entryCash) ?? 0;
  return (
    <article className="rounded-lg border border-line p-3">
      <p className="text-sm text-fg">{paper.report.strategy} · {paper.report.instrument}</p>
      <p className="text-xs text-muted">{paper.status === "open" ? "Open simulation" : "Closed simulation"} · entry cash {inr(paper.entryCash)}</p>
      <p className="mt-1 text-sm tabular-nums text-fg">Marked result {inr(pnl)}</p>
      {paper.status === "open" ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <input type="number" value={mark} onChange={(event) => setMark(Number(event.target.value))} />
          <Button onClick={() => onMark(paper.id, mark)}>Update mark</Button>
          <Button
            tone="danger"
            onClick={() => setMessage(onClose(paper.id, mark, paper.report.charges / 2))}
          >
            Close simulation
          </Button>
        </div>
      ) : null}
      {message ? <p className="mt-2 text-sm text-down">{message}</p> : null}
    </article>
  );
}

function Capital(props: ScreenProps) {
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Equity" value={inr(props.risk.equity)} />
        <Stat label="Available after reserve" value={inr(props.risk.availableCapital)} hint={`${(props.settings.reserveFraction * 100).toFixed(0)}% held back`} />
        <Stat label="Open planned risk" value={inr(props.risk.openRisk)} hint={`Cap ${inr(props.risk.openRiskCap)}`} />
      </div>
      <Panel title="Ledger">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]">
          <input type="number" value={amount || ""} onChange={(event) => setAmount(Number(event.target.value))} placeholder="Amount" />
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Note" />
          <Button tone="brass" onClick={() => setMessage(props.onDeposit(amount, note))}>Deposit</Button>
          <Button onClick={() => setMessage(props.onWithdraw(amount))}>Withdraw</Button>
        </div>
        {message ? <p className="mt-2 text-sm text-down">{message}</p> : null}
        <div className="mt-4 h-56">
          {props.snapshots.length > 1 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={props.snapshots}>
                <XAxis dataKey="at" hide />
                <YAxis tick={{ fill: "var(--color-muted)", fontSize: 12 }} />
                <Tooltip />
                <Area dataKey="equity" stroke="var(--color-brass)" fill="var(--color-brass)" fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-muted">The equity curve starts when the ledger changes. A flat ₹10,000 seed is not a performance record.</p>
          )}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-3">When</th>
                <th className="py-1 pr-3">Kind</th>
                <th className="py-1 pr-3">Amount</th>
                <th className="py-1">Note</th>
              </tr>
            </thead>
            <tbody>
              {props.ledger.map((row) => (
                <tr key={row.id} className="border-t border-line">
                  <td className="py-1 pr-3">{row.at.slice(0, 16)}</td>
                  <td className="py-1 pr-3">{row.kind}</td>
                  <td className="py-1 pr-3 tabular-nums">{inr(row.amount)}</td>
                  <td className="py-1">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function Safety(props: ScreenProps) {
  const [draft, setDraft] = useState(props.settings);
  const [phrase, setPhrase] = useState("");
  const [reset, setReset] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const looser =
    draft.riskPerTrade > props.settings.riskPerTrade ||
    draft.dailyLoss > props.settings.dailyLoss ||
    draft.weeklyLoss > props.settings.weeklyLoss ||
    draft.drawdownStop > props.settings.drawdownStop ||
    draft.emergencyEquity < props.settings.emergencyEquity ||
    draft.reserveFraction < props.settings.reserveFraction ||
    draft.maxOpenRisk > props.settings.maxOpenRisk;
  return (
    <div className="grid gap-4">
      <Panel title={props.risk.state.replaceAll("_", " ")}>
        <p className="text-sm text-fg">
          New actionable setups: {props.risk.newAdviceAllowed ? "allowed by the rules" : "stopped"}. Review acknowledged: {props.haltAck ? "yes" : "no"}.
        </p>
        <ul className="mt-2 list-disc pl-5 text-sm text-down">
          {props.risk.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        {props.risk.warnings.map((warning) => (
          <p key={warning} className="mt-1 text-sm text-brass">{warning}</p>
        ))}
        <Button className="mt-3" disabled={props.liveBreach || props.haltAck} onClick={props.onAck}>
          I have reviewed the halt
        </Button>
        <p className="mt-2 text-xs text-muted">Acknowledgement does not close a real position. If the limit is still breached, the halt stays.</p>
      </Panel>
      <Panel title="Limits">
        <div className="grid gap-3 sm:grid-cols-2">
          <Num label="Risk per trade %" value={draft.riskPerTrade * 100} onChange={(value) => setDraft({ ...draft, riskPerTrade: value / 100 })} />
          <Num label="Daily loss %" value={draft.dailyLoss * 100} onChange={(value) => setDraft({ ...draft, dailyLoss: value / 100 })} />
          <Num label="Weekly loss %" value={draft.weeklyLoss * 100} onChange={(value) => setDraft({ ...draft, weeklyLoss: value / 100 })} />
          <Num label="Drawdown stop %" value={draft.drawdownStop * 100} onChange={(value) => setDraft({ ...draft, drawdownStop: value / 100 })} />
          <Num label="Emergency equity ₹" value={draft.emergencyEquity} onChange={(value) => setDraft({ ...draft, emergencyEquity: value })} />
          <Num label="Reserve %" value={draft.reserveFraction * 100} onChange={(value) => setDraft({ ...draft, reserveFraction: value / 100 })} />
          <Num label="Open risk cap %" value={draft.maxOpenRisk * 100} onChange={(value) => setDraft({ ...draft, maxOpenRisk: value / 100 })} />
          <Num label="Brokerage per order ₹" value={draft.brokeragePerOrder} onChange={(value) => setDraft({ ...draft, brokeragePerOrder: value })} />
        </div>
        {looser ? (
          <label className="mt-3 block text-sm text-muted">
            Type LOOSEN RISK to confirm
            <input value={phrase} onChange={(event) => setPhrase(event.target.value)} />
          </label>
        ) : null}
        <Button className="mt-3" tone="brass" onClick={() => setMessage(props.onSettings(draft, phrase))}>
          Save limits
        </Button>
        {message ? <p className="mt-2 text-sm text-down">{message}</p> : null}
      </Panel>
      <Panel title="Incidents">
        {props.incidents.length === 0 ? <p className="text-sm text-muted">No incidents this session.</p> : null}
        <ul className="grid gap-2">
          {props.incidents.map((item) => (
            <li key={item.id} className="text-sm text-fg">
              <span className="text-muted">{item.kind} · {item.at.slice(0, 16)} · </span>
              {item.detail}
            </li>
          ))}
        </ul>
        <Button
          className="mt-3"
          onClick={() => {
            if (typeof Notification === "undefined") return;
            void Notification.requestPermission();
          }}
        >
          Allow browser alerts for halts
        </Button>
        <label className="mt-4 block text-sm text-muted">
          Type RESET PAPER DESK to wipe the local simulation
          <input value={reset} onChange={(event) => setReset(event.target.value)} />
        </label>
        <Button className="mt-3" tone="danger" onClick={() => setMessage(props.onReset(reset))}>
          Reset local paper desk
        </Button>
        <p className="mt-3 text-xs text-muted">Today's IST date key {istDateKey()}. Audits below are local only.</p>
        <ul className="mt-2 grid gap-1">
          {props.audits.map((item) => (
            <li key={item.id} className="text-xs text-muted">{item.kind}: {item.detail}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="text-sm text-muted">
      {label}
      <input type="number" value={Number.isFinite(value) ? value : 0} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Method() {
  const rows = [
    ["Advisor-only boundary", "Implemented and tested. There is no order path."],
    ["Risk, capital, payoff, charges", "Implemented and tested. Charges are an estimate."],
    ["Black–Scholes and greeks", "Implemented and tested. A model, not an exchange print."],
    ["Delayed index feed", "Implemented. Public and delayed. Not NSE direct."],
    ["INDmoney read-only chain and positions", "Connected through your INDmoney plugin. Chain, candles, and the Indian-stocks book load on open. If the grant is still arriving, nothing is faked."],
    ["Grok commentary", "Implemented, and only when you ask. It cannot set risk numbers."],
    ["Paper book and 60-day log", "Implemented in this browser. Not a broker statement."],
    ["Backtest", "Implemented for a file you supply. No historical option file is bundled."],
    ["News wires, streaming protection", "Not implemented. Polling is not real-time protection."],
    ["Native macOS app and Keychain", "Not implemented. This is the desk that can actually run here."],
  ];
  return (
    <div className="grid gap-4">
      <Panel title="How the desk is split">
        <p className="text-sm text-fg">
          Market data, payoff maths, validation, and risk limits are separate. Grok may comment. It does not get a veto over the risk engine, and the risk engine does not send orders.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-3">Piece</th>
                <th className="py-1">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row[0]} className="border-t border-line">
                  <td className="py-2 pr-3">{row[0]}</td>
                  <td className="py-2">{row[1]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="What stays with you">
        <ul className="list-disc pl-5 text-sm text-fg">
          <li>Confirm the live lot size and expiry on NSE before any real order. The catalogue was checked on 11 Dec 2026 and is replaced when a chain loads.</li>
          <li>Place, change, and cancel orders only inside INDmoney. Do not paste passwords or API keys here.</li>
          <li>The ₹25,000 week is an aspiration. Missing it is acceptable. No trade is acceptable.</li>
          <li>A 20% drawdown halt is not a promise that losses stop at 20%.</li>
          <li>While this page is closed, nothing is being watched.</li>
        </ul>
      </Panel>
    </div>
  );
}