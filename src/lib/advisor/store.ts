import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { istDateKey, istWeekKey } from "./contracts";
import type { AdviceReport } from "./scan";
import {
  INITIAL_SETTINGS,
  isLooser,
  replayNav,
  type Baseline,
  type Flow,
  type RiskSettings,
} from "./risk";

export type LedgerItem = {
  id: string;
  at: string;
  kind: "seed" | "deposit" | "withdrawal" | "realised" | "cost";
  amount: number;
  note: string;
};

export type PaperPosition = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  report: AdviceReport;
  entryCash: number;
  markCash: number;
  status: "open" | "closed";
  realised: number | null;
};

export type Incident = { id: string; at: string; kind: string; detail: string };

export type DeskState = {
  ledger: LedgerItem[];
  settings: RiskSettings;
  baseline: Baseline;
  peakNav: number;
  papers: PaperPosition[];
  observedDays: string[];
  incidents: Incident[];
  audits: Incident[];
  haltAck: boolean;
  lastSeenAt: string | null;
  snapshots: { at: string; equity: number; nav: number }[];
};

type Actions = {
  noteSession: () => void;
  deposit: (amount: number, note: string) => string | null;
  withdraw: (amount: number, equity: number) => string | null;
  applySettings: (next: RiskSettings, phrase: string) => string | null;
  setStake: (capital: number, lossFraction: number) => string | null;
  acknowledgeHalt: () => void;
  openPaper: (report: AdviceReport, entryCash: number, markCash: number, charges: number) => string | null;
  markPaper: (id: string, markCash: number) => void;
  closePaper: (id: string, markCash: number, exitCharges: number) => string | null;
  rememberPeak: (peak: number, equity: number, nav: number) => void;
  resetDesk: (phrase: string) => string | null;
  flagHalt: (reason: string) => void;
};

const seed = (): LedgerItem => ({
  id: "seed",
  at: "2026-12-11T00:00:00+05:30",
  kind: "seed",
  amount: 10000,
  note: "Initial simulated capital. Not a trading profit.",
});

function empty(): DeskState {
  return {
    ledger: [seed()],
    settings: INITIAL_SETTINGS,
    baseline: {
      date: "",
      week: "",
      sodEquity: 10000,
      sowEquity: 10000,
      sodPerformance: 0,
      sowPerformance: 0,
    },
    peakNav: 1,
    papers: [],
    observedDays: [],
    incidents: [],
    audits: [],
    haltAck: true,
    lastSeenAt: null,
    snapshots: [],
  };
}

export function flowsOf(ledger: LedgerItem[]): Flow[] {
  return ledger.map((item) => {
    if (item.kind === "withdrawal") return { kind: "contribution", amount: -Math.abs(item.amount), at: item.at };
    if (item.kind === "cost") return { kind: "performance", amount: -Math.abs(item.amount), at: item.at };
    if (item.kind === "seed" || item.kind === "deposit") return { kind: "contribution", amount: item.amount, at: item.at };
    return { kind: "performance", amount: item.amount, at: item.at };
  });
}

export function unrealisedOf(papers: PaperPosition[]): number {
  return papers
    .filter((paper) => paper.status === "open")
    .reduce((sum, paper) => sum + paper.markCash + paper.entryCash, 0);
}

function pushIncident(list: Incident[], kind: string, detail: string): Incident[] {
  return [{ id: crypto.randomUUID(), at: new Date().toISOString(), kind, detail }, ...list].slice(0, 80);
}

export const useDesk = create<DeskState & Actions>()(
  persist(
    (set, get) => ({
      ...empty(),
      noteSession: () => {
        const state = get();
        const now = new Date();
        const date = istDateKey(now);
        const week = istWeekKey(now);
        const unrealised = unrealisedOf(state.papers);
        const nav = replayNav(flowsOf(state.ledger), unrealised, state.peakNav);
        const trading = nav.equity - nav.contributions;
        let baseline = state.baseline;
        let incidents = state.incidents;
        if (baseline.date !== date) {
          baseline = {
            ...baseline,
            date,
            sodEquity: nav.equity,
            sodPerformance: trading,
          };
        }
        if (baseline.week !== week) {
          baseline = { ...baseline, week, sowEquity: nav.equity, sowPerformance: trading };
        }
        if (state.lastSeenAt) {
          const gap = now.getTime() - new Date(state.lastSeenAt).getTime();
          if (gap > 5 * 60 * 1000) {
            incidents = pushIncident(
              incidents,
              "GAP",
              "The desk was closed or in the background. Nothing was monitored during that gap.",
            );
          }
        }
        const observed = state.observedDays.includes(date) ? state.observedDays : [...state.observedDays, date];
        set({
          baseline,
          incidents,
          observedDays: observed,
          lastSeenAt: now.toISOString(),
          peakNav: Math.max(state.peakNav, nav.peakNav),
        });
      },
      deposit: (amount, note) => {
        if (!Number.isFinite(amount) || amount <= 0) return "Enter a deposit above zero.";
        const item: LedgerItem = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          kind: "deposit",
          amount,
          note: note || "Deposit. Not a trading profit.",
        };
        set((state) => ({
          ledger: [...state.ledger, item],
          audits: pushIncident(state.audits, "DEPOSIT", `Deposit ${amount}. High-water mark is not reset.`),
        }));
        return null;
      },
      withdraw: (amount, equity) => {
        if (!Number.isFinite(amount) || amount <= 0) return "Enter a withdrawal above zero.";
        if (amount > equity) return "Withdrawal is above current equity.";
        const item: LedgerItem = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          kind: "withdrawal",
          amount,
          note: "Withdrawal. Not a trading loss.",
        };
        set((state) => ({
          ledger: [...state.ledger, item],
          audits: pushIncident(state.audits, "WITHDRAWAL", `Withdrawal ${amount}.`),
        }));
        return null;
      },
      applySettings: (next, phrase) => {
        const current = get().settings;
        if (isLooser(next, current) && phrase.trim().toUpperCase() !== "LOOSEN RISK") {
          return "Type LOOSEN RISK to confirm a looser limit. It will be audited.";
        }
        set((state) => ({
          settings: next,
          audits: pushIncident(
            state.audits,
            "SETTINGS",
            isLooser(next, current) ? "Risk limits were loosened after confirmation." : "Risk limits were updated.",
          ),
        }));
        return null;
      },
      setStake: (capital, lossFraction) => {
        if (!Number.isFinite(capital) || capital < 1000) return "Capital has to be at least ₹1,000.";
        if (!Number.isFinite(lossFraction) || lossFraction < 0.01 || lossFraction > 0.4 + 1e-9) {
          return "The loss limit has to be between 1% and 40% of that capital. 40% is already enough to pause the desk after one idea.";
        }
        const state = get();
        if (state.papers.some((paper) => paper.status === "open")) return "Close the paper position before changing capital.";
        const nav = replayNav(flowsOf(state.ledger), 0, state.peakNav);
        const gap = capital - nav.equity;
        let ledger = state.ledger;
        if (gap > 1) {
          ledger = [
            ...ledger,
            {
              id: crypto.randomUUID(),
              at: new Date().toISOString(),
              kind: "deposit",
              amount: gap,
              note: "Capital set on the desk. Not a trading profit.",
            },
          ];
        } else if (gap < -1) {
          ledger = [
            ...ledger,
            {
              id: crypto.randomUUID(),
              at: new Date().toISOString(),
              kind: "withdrawal",
              amount: -gap,
              note: "Capital set on the desk. Not a trading loss.",
            },
          ];
        }
        const settings: RiskSettings = {
          ...state.settings,
          riskPerTrade: lossFraction,
          dailyLoss: lossFraction,
          weeklyLoss: lossFraction,
          drawdownStop: lossFraction,
          maxOpenRisk: lossFraction,
          reserveFraction: 0,
          emergencyEquity: 0,
          weeklyTarget: 0,
        };
        set({
          ledger,
          settings,
          audits: pushIncident(
            state.audits,
            "STAKE",
            `Capital set near ₹${Math.round(capital)}. Loss cap ${(lossFraction * 100).toFixed(0)}% of that capital. No order was sent.`,
          ),
        });
        return null;
      },
      acknowledgeHalt: () => {
        set((state) => ({
          haltAck: true,
          audits: pushIncident(state.audits, "REVIEW", "You acknowledged a halt review. This does not close any real broker position."),
        }));
      },
      openPaper: (report, entryCash, markCash, charges) => {
        if (report.status !== "VALIDATED_ADVISORY_SETUP") {
          return "Only a validated advisory setup can be booked, and even then it is simulated.";
        }
        if (!get().haltAck) return "The desk is waiting on a review.";
        const paper: PaperPosition = {
          id: crypto.randomUUID(),
          openedAt: new Date().toISOString(),
          closedAt: null,
          report,
          entryCash,
          markCash,
          status: "open",
          realised: null,
        };
        const cost: LedgerItem | null =
          charges > 0
            ? {
                id: crypto.randomUUID(),
                at: new Date().toISOString(),
                kind: "cost",
                amount: charges,
                note: "Estimated entry charges on a simulated fill. Not a broker debit.",
              }
            : null;
        set((state) => ({
          papers: [paper, ...state.papers],
          ledger: cost ? [...state.ledger, cost] : state.ledger,
          incidents: pushIncident(state.incidents, "PAPER", "Simulated entry recorded. No broker order was sent."),
        }));
        return null;
      },
      markPaper: (id, markCash) => {
        set((state) => ({
          papers: state.papers.map((paper) => (paper.id === id && paper.status === "open" ? { ...paper, markCash } : paper)),
        }));
      },
      closePaper: (id, markCash, exitCharges) => {
        const paper = get().papers.find((item) => item.id === id && item.status === "open");
        if (!paper) return "That simulated position is not open.";
        const realised = markCash + paper.entryCash;
        const stamp = new Date().toISOString();
        set((state) => ({
          papers: state.papers.map((item) =>
            item.id === id ? { ...item, status: "closed", closedAt: stamp, markCash, realised } : item,
          ),
          ledger: [
            ...state.ledger,
            { id: crypto.randomUUID(), at: stamp, kind: "realised", amount: realised, note: "Simulated close. Not a broker fill." },
            ...(exitCharges > 0
              ? [{ id: crypto.randomUUID(), at: stamp, kind: "cost" as const, amount: exitCharges, note: "Estimated exit charges on a simulated close." }]
              : []),
          ],
        }));
        return null;
      },
      rememberPeak: (peak, equity, nav) => {
        const state = get();
        const last = state.snapshots[state.snapshots.length - 1];
        const snapshot =
          !last || Math.abs(last.equity - equity) > 0.5
            ? [...state.snapshots, { at: new Date().toISOString(), equity, nav }].slice(-240)
            : state.snapshots;
        if (peak > state.peakNav + 1e-9 || snapshot !== state.snapshots) {
          set({ peakNav: Math.max(state.peakNav, peak), snapshots: snapshot });
        }
      },
      resetDesk: (phrase) => {
        if (phrase.trim().toUpperCase() !== "RESET PAPER DESK") return "Type RESET PAPER DESK to wipe the local simulation.";
        set({ ...empty(), audits: pushIncident(get().audits, "RESET", "Local paper desk reset. Real broker positions were not touched.") });
        return null;
      },
      flagHalt: (reason) => {
        if (!get().haltAck) return;
        set((state) => ({
          haltAck: false,
          incidents: pushIncident(state.incidents, "HALT", reason),
        }));
      },
    }),
    {
      name: "prahar-desk-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<DeskState>;
        const prior = saved.settings;
        const stale =
          prior != null &&
          Math.abs(prior.riskPerTrade - 0.005) < 1e-9 &&
          Math.abs(prior.dailyLoss - 0.015) < 1e-9;
        return { ...current, ...saved, settings: stale || !prior ? INITIAL_SETTINGS : { ...INITIAL_SETTINGS, ...prior } };
      },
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
        snapshots: state.snapshots,
      }),
    },
  ),
);
