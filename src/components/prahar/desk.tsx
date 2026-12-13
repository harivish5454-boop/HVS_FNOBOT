import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { redirectToLoginIfRequired, useRefetchWhenConnectorReady } from "@/lib/app-data";
import { istClock, istDateKey, istWeekKey } from "@/lib/advisor/contracts";
import { sessionLevels, type Candle } from "@/lib/advisor/indicators";
import { entryCashflow, liquidationValue, NSE_CHARGE_ESTIMATE } from "@/lib/advisor/math";
import { assess, replayNav } from "@/lib/advisor/risk";
import { scanBook } from "@/lib/advisor/scan";
import { flowsOf, unrealisedOf, useDesk } from "@/lib/advisor/store";
import { askDesk, loadIndFeed, loadPublicFeed, type IndFeed, type PublicFeed } from "@/lib/desk.functions";
import { Screens } from "./screens";
import { Button } from "./ui";

const VIEWS = [
  ["desk", "Desk"],
  ["market", "Market"],
  ["setups", "Setups"],
  ["lab", "Lab"],
  ["paper", "Paper"],
  ["capital", "Capital"],
  ["safety", "Safety"],
  ["method", "Method"],
] as const;

type ViewId = (typeof VIEWS)[number][0];

export function Desk() {
  const [view, setView] = useState<ViewId>("desk");
  const [clock, setClock] = useState("IST");
  const [feed, setFeed] = useState<PublicFeed | null>(null);
  const [ind, setInd] = useState<IndFeed | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const state = useDesk();
  const notified = useRef(false);

  useEffect(() => {
    void Promise.resolve(useDesk.persist.rehydrate());
  }, []);

  useEffect(() => {
    const tick = () => setClock(istClock());
    tick();
    const timer = window.setInterval(tick, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    useDesk.getState().noteSession();
    const timer = window.setInterval(() => useDesk.getState().noteSession(), 60000);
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

  const refreshInd = useCallback(async (includePositions = true) => {
    setBusy("ind");
    try {
      const next = await loadIndFeed({ data: { includePositions } });
      setInd(next);
      if (next.loginRequired) {
        redirectToLoginIfRequired({
          ok: false,
          data: null,
          loginRequired: true,
          ...(next.loginUrl ? { loginUrl: next.loginUrl } : {}),
        });
      }
      if (!next.ok && next.error && !next.pending) setFeedError(next.error);
      else setFeedError(null);
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : "Read-only load failed.");
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    void refreshInd(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshInd(true);
    }, 3 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshInd]);

  useRefetchWhenConnectorReady(ind?.pending === true, () => {
    void refreshInd(true);
  });

  useEffect(() => {
    void refreshPublic();
    const timer = window.setInterval(() => void refreshPublic(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const unrealised = unrealisedOf(state.papers);
  const nav = replayNav(flowsOf(state.ledger), unrealised, state.peakNav);
  const openRisk = state.papers
    .filter((paper) => paper.status === "open")
    .reduce((sum, paper) => sum + (Number.isFinite(paper.report.maxLoss) ? paper.report.maxLoss : 0), 0);
  const baseline = state.baseline.date
    ? state.baseline
    : { ...state.baseline, date: istDateKey(), week: istWeekKey(), sodEquity: nav.equity, sowEquity: nav.equity };
  const risk = assess({
    nav,
    settings: state.settings,
    baseline,
    openRisk,
    haltAck: state.haltAck,
    nowDate: istDateKey(),
    nowWeek: istWeekKey(),
  });
  const liveBreach = risk.reasons.some((reason) => !reason.includes("explicit review"));
  const daily = ind?.daily?.length ? ind.daily : (feed?.niftyDaily.candles ?? []);
  const weekly = feed?.niftyWeekly.candles ?? [];
  const candles: Candle[] = ind?.intraday?.length ? ind.intraday : (feed?.niftyIntraday.candles ?? []);
  const reports = useMemo(
    () =>
      scanBook({
        book: ind?.nifty ?? null,
        risk,
        levels: sessionLevels(daily, weekly),
        schedule: { ...NSE_CHARGE_ESTIMATE, brokeragePerOrder: state.settings.brokeragePerOrder },
        paperDays: state.observedDays.length,
      }),
    [ind, risk, daily, weekly, state.settings.brokeragePerOrder, state.observedDays.length],
  );

  useEffect(() => {
    if (liveBreach) {
      useDesk.getState().flagHalt(risk.reasons[0] ?? "Risk halt");
      if (!notified.current && typeof Notification !== "undefined" && Notification.permission === "granted") {
        notified.current = true;
        new Notification("Prahari", { body: "New recommendations are halted. No order was sent." });
      }
    }
    useDesk.getState().rememberPeak(nav.peakNav, nav.equity, nav.nav);
  }, [liveBreach, risk.reasons, nav.peakNav, nav.equity, nav.nav]);

  return (
    <main className="min-h-screen bg-bg text-fg">
      <header className="border-b border-line">
        <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-4 lg:px-8">
          <div>
            <p className="font-serif text-3xl text-fg">Prahari</p>
            <p className="text-sm text-muted">Personal Nifty research. No order can leave this desk.</p>
          </div>
          <p className="text-sm text-brass">{clock}</p>
        </div>
        <p className="px-4 pb-2 text-xs text-muted lg:px-8">
          {ind?.ok
            ? `INDmoney connected, read-only. Nifty ${ind.niftySpot?.toLocaleString("en-IN") ?? "—"} · Bank Nifty ${ind.bankSpot?.toLocaleString("en-IN") ?? "—"} · VIX ${ind.vix?.toFixed(2) ?? "—"}. Snapshot only. No order can leave this desk.`
            : ind?.pending
              ? "INDmoney is connected in Grok. This desk is waiting for the read-only grant. Nothing is filled in while it waits."
              : ind?.error
                ? ind.error
                : "Opening the read-only INDmoney connection."}
        </p>
        <p className="bg-brass px-4 py-2 text-sm text-brass-ink lg:px-8">
          ADVISORY ONLY — NOT EXECUTED. You verify every idea and place every order yourself. This desk cannot send one.
        </p>
      </header>
      <div className="grid gap-4 px-4 py-4 lg:px-8">
        <nav className="flex flex-wrap gap-2">
          {VIEWS.map(([id, label]) => (
            <Button key={id} tone={view === id ? "brass" : "ghost"} onClick={() => setView(id)} aria-current={view === id}>
              {label}
            </Button>
          ))}
        </nav>
        <Screens
          view={view}
          risk={risk}
          reports={reports}
          feed={feed}
          ind={ind}
          feedError={feedError}
          busy={busy}
          comment={comment}
          commentError={commentError}
          paperDays={state.observedDays.length}
          papers={state.papers}
          ledger={state.ledger}
          incidents={state.incidents}
          audits={state.audits}
          snapshots={state.snapshots}
          settings={state.settings}
          haltAck={state.haltAck}
          liveBreach={liveBreach}
          candles={candles}
          daily={daily}
          weekly={weekly}
          onPublic={() => void refreshPublic()}
          onInd={(includePositions) => {
            void refreshInd(includePositions);
          }}
          onAsk={(question, context, blocked) => {
            setBusy("grok");
            setComment(null);
            setCommentError(null);
            void askDesk({ data: { question, context, engineBlocked: blocked } })
              .then((result) => {
                if (!result.ok) setCommentError(result.error);
                else setComment(`${result.stance === "NO_TRADE" ? "No trade. " : ""}${result.text}`);
              })
              .catch((error: unknown) => {
                setCommentError(error instanceof Error ? error.message : "Grok did not answer.");
              })
              .finally(() => setBusy(null));
          }}
          onDeposit={(amount, note) => state.deposit(amount, note)}
          onWithdraw={(amount) => state.withdraw(amount, risk.equity)}
          onSettings={(next, phrase) => state.applySettings({ ...state.settings, ...next }, phrase)}
          onAck={() => state.acknowledgeHalt()}
          onPaper={(report) => {
            const entry = entryCashflow(report.legs, report.lotSize);
            const marks = report.legs.map((leg) =>
              leg.side === "long" ? (leg.bid ?? leg.premium) : (leg.ask ?? leg.premium),
            );
            return state.openPaper(report, entry, liquidationValue(report.legs, report.lotSize, marks), report.charges / 2);
          }}
          onMark={(id, mark) => state.markPaper(id, mark)}
          onClose={(id, mark, charges) => state.closePaper(id, mark, charges)}
          onReset={(phrase) => state.resetDesk(phrase)}
          onStake={(capital, lossFraction) => state.setStake(capital, lossFraction)}
        />
      </div>
    </main>
  );
}
