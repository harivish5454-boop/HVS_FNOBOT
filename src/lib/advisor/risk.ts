/** Capital, drawdown, and hard limits. A model cannot change these results. */

export type Flow = { kind: "contribution" | "performance"; amount: number; at: string };

export type NavState = {
  units: number;
  nav: number;
  peakNav: number;
  equity: number;
  contributions: number;
  performance: number;
};

export function replayNav(flows: Flow[], unrealised = 0, storedPeak = 1): NavState {
  let units = 0;
  let nav = 1;
  let peakNav = 1;
  let contributions = 0;
  let performance = 0;
  for (const flow of flows) {
    if (flow.kind === "contribution") {
      contributions += flow.amount;
      if (units <= 0 && flow.amount > 0) {
        units = flow.amount;
        nav = 1;
        continue;
      }
      if (units <= 0) continue;
      if (flow.amount > 0) {
        units += flow.amount / nav;
      } else {
        const equity = nav * units;
        const withdraw = Math.min(-flow.amount, Math.max(0, equity));
        units -= withdraw / nav;
      }
    } else {
      performance += flow.amount;
      if (units <= 0) continue;
      const equity = nav * units + flow.amount;
      nav = equity / units;
      if (nav > peakNav) peakNav = nav;
    }
  }
  const bookEquity = units > 0 ? nav * units : contributions + performance;
  const equity = bookEquity + unrealised;
  const mtmNav = units > 0 ? equity / units : nav;
  peakNav = Math.max(peakNav, storedPeak, mtmNav > 0 ? Math.max(storedPeak, 0) : storedPeak);
  if (mtmNav > peakNav) peakNav = mtmNav;
  return { units, nav: mtmNav, peakNav, equity, contributions, performance };
}

export function drawdownFraction(nav: NavState): number {
  if (nav.peakNav <= 0) return 0;
  return Math.max(0, (nav.peakNav - nav.nav) / nav.peakNav);
}

export type RiskSettings = {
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

export const INITIAL_SETTINGS: RiskSettings = {
  riskPerTrade: 0.4,
  dailyLoss: 0.4,
  weeklyLoss: 0.4,
  drawdownStop: 0.4,
  emergencyEquity: 0,
  reserveFraction: 0,
  maxOpenRisk: 0.4,
  weeklyTarget: 0,
  brokeragePerOrder: 20,
};

export type Baseline = {
  date: string;
  week: string;
  sodEquity: number;
  sowEquity: number;
  sodPerformance: number;
  sowPerformance: number;
};

export type Halt = {
  active: boolean;
  reasons: string[];
  acked: boolean;
};

export type RiskAssessment = {
  state: "NORMAL" | "WARNING" | "RISK_LIMIT_BREACH" | "EMERGENCY_SHUTDOWN";
  newAdviceAllowed: boolean;
  reasons: string[];
  warnings: string[];
  equity: number;
  riskBudget: number;
  availableCapital: number;
  dayPnl: number;
  weekPnl: number;
  dayLimit: number;
  weekLimit: number;
  drawdown: number;
  openRisk: number;
  openRiskCap: number;
};

export function assess(input: {
  nav: NavState;
  settings: RiskSettings;
  baseline: Baseline;
  openRisk: number;
  haltAck: boolean;
  nowDate: string;
  nowWeek: string;
}): RiskAssessment {
  const { nav, settings, baseline } = input;
  const tradingPnl = nav.equity - nav.contributions;
  const dayTrading = tradingPnl - baseline.sodPerformance;
  const weekTrading = tradingPnl - baseline.sowPerformance;
  const dayLimit = settings.dailyLoss * baseline.sodEquity;
  const weekLimit = settings.weeklyLoss * baseline.sowEquity;
  const drawdown = drawdownFraction(nav);
  const reasons: string[] = [];
  const warnings: string[] = [];
  let emergency = false;
  let limit = false;
  if (dayTrading <= -dayLimit) {
    limit = true;
    reasons.push(
      `Daily loss ${formatInr(dayTrading)} reached the ${pct(settings.dailyLoss)} limit of start-of-day equity.`,
    );
  } else if (dayTrading <= -dayLimit * 0.6) {
    warnings.push("More than 60% of the daily loss limit is used.");
  }
  if (weekTrading <= -weekLimit) {
    limit = true;
    reasons.push(
      `Weekly loss ${formatInr(weekTrading)} reached the ${pct(settings.weeklyLoss)} limit of start-of-week equity.`,
    );
  }
  if (drawdown >= settings.drawdownStop - 1e-9) {
    emergency = true;
    reasons.push(
      `Peak-to-trough drawdown is ${pct(drawdown)}, at or beyond ${pct(settings.drawdownStop)}.`,
    );
  } else if (drawdown >= settings.drawdownStop * 0.75) {
    warnings.push("Drawdown is inside 75% of the shutdown threshold.");
  }
  if (nav.equity < settings.emergencyEquity) {
    emergency = true;
    reasons.push(
      `Equity ${formatInr(nav.equity)} is below the emergency floor of ${formatInr(settings.emergencyEquity)}.`,
    );
  }
  if (!input.haltAck && !emergency && !limit) {
    reasons.push("A halt needs an explicit review before new setups can be issued.");
  }
  const state: RiskAssessment["state"] = emergency
    ? "EMERGENCY_SHUTDOWN"
    : limit || !input.haltAck
      ? "RISK_LIMIT_BREACH"
      : warnings.length > 0
        ? "WARNING"
        : "NORMAL";
  const riskBudget = Math.max(0, nav.equity) * settings.riskPerTrade;
  const availableCapital = Math.max(
    0,
    nav.equity * (1 - settings.reserveFraction) - input.openRisk,
  );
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
    openRiskCap: nav.equity * settings.maxOpenRisk,
  };
}

function formatInr(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}₹${Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export type Plausibility = {
  plausible: false;
  equity: number;
  weeklyTarget: number;
  requiredReturn: number;
  optimisticWeek: number;
  equityForTarget: number | null;
  narrative: string;
};

/**
 * Optimistic week: 5 winning trades, each making 2 times the planned risk,
 * and no losers. Still not a forecast. Used only to show the target is
 * outside the risk rules.
 */
export function weeklyPlausibility(equity: number, settings: RiskSettings): Plausibility {
  const risk = equity * settings.riskPerTrade;
  if (settings.weeklyTarget <= 0) {
    return {
      plausible: false,
      equity,
      weeklyTarget: 0,
      requiredReturn: 0,
      optimisticWeek: 5 * 2 * risk,
      equityForTarget: null,
      narrative: `No weekly profit target is set. The loss cap is ${(settings.riskPerTrade * 100).toFixed(0)}% of equity, about ₹${risk.toLocaleString("en-IN", { maximumFractionDigits: 0 })} on one idea. One loss of that size pauses new ideas. It is not a forecast of profit.`,
    };
  }
  const optimisticWeek = 5 * 2 * risk;
  const requiredReturn = equity > 0 ? settings.weeklyTarget / equity : Number.POSITIVE_INFINITY;
  const equityForTarget = settings.riskPerTrade > 0 ? settings.weeklyTarget / (5 * 2 * settings.riskPerTrade) : null;
  return {
    plausible: false,
    equity,
    weeklyTarget: settings.weeklyTarget,
    requiredReturn,
    optimisticWeek,
    equityForTarget,
    narrative:
      `₹${settings.weeklyTarget.toLocaleString("en-IN")} in a week is ${equity > 0 ? `${(requiredReturn * 100).toFixed(0)}%` : "undefined"} of current equity. ` +
      `At ${(settings.riskPerTrade * 100).toFixed(1)}% risk, five winning trades of 2R and no losers would make about ₹${optimisticWeek.toLocaleString("en-IN", { maximumFractionDigits: 0 })}. ` +
      `That story is already unrealistic, and it still misses the aspiration. ` +
      `The desk will not raise risk, size, or trade count to chase it.`,
  };
}

export function isLooser(next: RiskSettings, prev: RiskSettings): boolean {
  return (
    next.riskPerTrade > prev.riskPerTrade + 1e-12 ||
    next.dailyLoss > prev.dailyLoss + 1e-12 ||
    next.weeklyLoss > prev.weeklyLoss + 1e-12 ||
    next.drawdownStop > prev.drawdownStop + 1e-12 ||
    next.emergencyEquity < prev.emergencyEquity - 1e-9 ||
    next.reserveFraction < prev.reserveFraction - 1e-12 ||
    next.maxOpenRisk > prev.maxOpenRisk + 1e-12
  );
}

export function fitsBudget(maxLoss: number, budget: number): boolean {
  return Number.isFinite(maxLoss) && maxLoss > 0 && maxLoss <= budget + 1e-6;
}
