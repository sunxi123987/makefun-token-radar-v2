# makefun-token-radar-v2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/sunxi123987/makefun-token-radar-v2/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/sunxi123987/makefun-token-radar-v2/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks 178 pre-token protocols by implied value, priced from the snapshot's own fitted models, each with a concrete 10-step farm plan. The board covers the whole 40-protocol watchlist plus every genuine launch candidate below the floor; live-token protocols are set aside with their market caps, and wrapped, staked or bridged products are named as set aside instead of ranked as launches — the previous model ranked 48 of them, this one ranks none. The dashboard is a static page — sortable, filterable, with a detail view per protocol, a model sandbox, and a ledger that accounts for all 758 protocols in the snapshot.

## The model (radar-4)

Implied value is fitted, not asserted, and every input comes from the sealed snapshot itself:

- **Fitted value**: a log-log fit of log(market cap) on log(TVL) over the 128 live-token protocols that carry a market cap — per category where the category has at least 8 of them, else over all 128. A category's slope is shrunk toward the global slope (10 pseudo-observations of it) and capped at 1.0, so a small category cannot price a protocol far larger than its own comparables on its own extrapolation: Dexs fits a slope of 1.78 on 11 comparables with a standard error of 0.87, and that slope priced a $376M protocol 43x what the global curve would. Held out (5-fold): median pricing error x3.55, against x3.67 for the unshrunk per-category fits and x4.98 for the flat category median; within a factor of 2 for 30.5%, against 28.1% unshrunk.
- **Launch odds**: a logistic regression on the 302 protocols listed at least two years, outcome "has a token", from log TVL, age, seven-day growth and the category's token rate. Held out (5-fold): Brier 0.191, against 0.219 for the base rate. Growth and age enter the value only through the odds.
- **Implied value** = fitted value x launch odds x breadth (1 + min(chains − 1, 4) x 0.03). Each row also carries a verdict — WAIT when the last week fell 25% or more, past the exit rule.

The fits are computed from the snapshot at run time, so the model is a function of the sealed data, not of a hand-written list. The dashboard shows the fits, their held-out errors and the coefficients.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Then open `out/dashboard/index.html` (it reads `out/data.js`, written beside it). Node 22.18 or later, standard library only, no install.

---

<sub>Entered on [make.fun](https://make.fun/?ref=73e5aafn&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
