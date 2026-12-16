# Prahari

Personal Nifty futures and options research desk. It reads a chain, prices defined-risk spreads, and says when not to trade.

It does not place, modify, or cancel a broker order. You review every idea and type every order yourself in your own broker app.

This is personal research. It is not SEBI-registered advice, not a certified system, and not a promise of profit.

## What it does

- Reads a Nifty option chain and India VIX from a read-only INDmoney connection when that grant is present.
- Prices one-lot vertical spreads. Naked short options are discarded.
- Keeps a loss cap. The default stake is ₹10,000, and one idea may not risk more than 40% of that equity. The lot is not resized to force a fit.
- Ranks a spread by the larger mapped index move: the distance from spot to the heaviest put strike below the price, versus the heaviest call strike above it.
- Checks that move against past sessions that actually traded the same index level, with a day range comparable to the current India VIX. A wall that those sessions rarely reached is not validated.
- On an open-interest midpoint, it will not open a new directional idea when spot is within 30 points of the midpoint of the call wall and the put wall, or after 14:00 IST. That rule comes from a published expiry study. This desk did not reproduce that study's results, and it does not copy anyone's trades.
- Shows a separate World page of public index and commodity charts. A missing series stays missing. A correlation is not treated as a cause, and that page cannot change a grade or the loss cap.

No trade is a valid result. A positive sketch is a ranking number, not a forecast.

## What it will not do

- Send an order, or automate a keyboard, mouse, or broker API.
- Sell a naked or uncovered option.
- Invent a premium, a headline, a flow number, or a person's fills.
- Treat GIFT Nifty, FII/DII, breadth, or an official USD/INR print as known when those feeds are not connected.
- Claim a win rate it has not measured on its own history.

## Stack

Vite, TanStack Start, React. The decision code lives in `src/lib/advisor/`. The screen is `src/components/prahar/`.

| Path | Role |
|---|---|
| `src/lib/advisor/scan.ts` | Chain scan, spread payoff, ranking |
| `src/lib/advisor/calibrate.ts` | Same-level history test and the 30-point / 14:00 rule |
| `src/lib/advisor/math.ts` | Black–Scholes, charges, expiry payoff |
| `src/lib/advisor/risk.ts` | Equity, loss cap, halt |
| `src/lib/advisor/global-intel.ts` | Paper-only world report |
| `src/lib/desk.functions.ts` | Read-only market reads |

## Run

```bash
npm install
npm test
npm run dev
```

The dev server listens on port 8080. `npm test` covers pricing, the loss cap, the level test, and the rule that a short correlation sample is not reported.

## Data

INDmoney is read-only and only works when the connection is granted in the host. Public charts, where used, are unofficial and can fail. Confirm every quote on your broker screen before you act. Five-minute polling is not real-time protection.

## Risk

The contractual maximum loss is what the cap uses, because a stop can be skipped. Charges in the desk are an estimate. Your contract note is the real one. Capital preservation outranks a profit target.
