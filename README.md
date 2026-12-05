# makefun-token-radar-v2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/sunxi123987/makefun-token-radar-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/sunxi123987/makefun-token-radar-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks 178 pre-token protocols by implied value, priced from the snapshot's own fitted models, each with a concrete 10-step farm plan. The board covers the whole 40-protocol watchlist plus every genuine launch candidate below the floor; live-token protocols are set aside with their market caps, and wrapped, staked or bridged products are named as set aside instead of ranked as launches — the previous model ranked 48 of them, this one ranks none. The dashboard is a static page — sortable, filterable, with a detail view per protocol, a model sandbox, and a ledger that accounts for all 758 protocols in the snapshot.

## The model (radar-5)

Implied value is fitted, not asserted, and every input comes from the sealed snapshot itself:

- **Fitted value**: a log-log fit of log(market cap) on log(TVL) over the 128 live-token protocols that carry a market cap — per category where the category has at least 8 of them, else over all 128. A category's slope is shrunk toward the global slope (10 pseudo-observations of it) and capped at 1.0, so a small category cannot price a protocol far larger than its own comparables on its own extrapolation: Dexs fits a slope of 1.78 on 11 comparables with a standard error of 0.87, and that slope priced a $376M protocol 43x what the global curve would. Held out twice: 5-fold median pricing error x3.55 against x4.98 for the flat category median (within a factor of 2 for 30.5% vs 18.8%), and walk-forward — fitted on protocols listed before 2024-06-01, tested on those listed after — x3.16 against x5.03 flat.
- **Launch odds**: a logistic regression on the 302 protocols listed at least two years, outcome "has a token", from age in years and the category's token rate. Held out twice: 5-fold Brier 0.190 against 0.219 for the base rate, and walk-forward (trained on protocols listed before 2023-06-01, tested on those listed 2023-06-01..2024-06-01) 0.186 against 0.201 base. The odds are the fitted probability that a protocol with these figures has a token by now, read as its launch propensity.
- **Implied value** = fitted value x launch odds. Each row also carries a verdict — WAIT when the last week fell 25% or more, past the exit rule — a bootstrap rank range (200 refits of the size curve, 5th to 95th percentile), and its net value: the implied value minus the gas and the forgone Treasury-bill interest of farming it.

Every value term is kept only if it passes two held-out tests (5-fold and walk-forward), and a placebo is run to show the tests can say no. The dashboard's terms table shows the numbers: the size curve, the launch odds and the category token rate are kept; the breadth term (extra chains), seven-day growth inside the odds, and log TVL inside the odds were dropped — none of them improves either held-out test; the placebo noise term, the double-gate comps rule and the "odds fall with age" hazard reading were tested and rejected (the double-gate prices worse overall, x3.67 vs x3.55; the derived hazard rises with age, correlation +0.83).

The fits are computed from the snapshot at run time, so the model is a function of the sealed data, not of a hand-written list. The dashboard shows the fits, their held-out errors and the coefficients — plus, in each detail view, the size curve plotted against its live comparables, and a farm book ranking the board by implied value per dollar of capital.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Then open `out/dashboard/index.html` (it reads `out/data.js`, written beside it). Node 22.18 or later, standard library only, no install.

---

<sub>Entered on [make.fun](https://make.fun/?ref=73e5aafn&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
