# Volatility Lab — Deriv Analysis

A static GitHub Pages dashboard for live market observation and experimental signal research.

## Selected markets

The dashboard discovers symbols from Deriv's public `active_symbols` feed and subscribes to ticks for:

| Intended market | Research contract |
| --- | --- |
| Volatility 10 (1s) | Accumulator |
| Volatility 25 | Rise / Fall |
| Volatility 50 (1s) | Rise / Fall |
| Volatility 75 | Accumulator |

Exact symbol availability can change. The app matches display names/symbol codes from the live catalogue and requests `contracts_for` for each matched symbol. It reports whether ACCU or Rise/Fall is listed by Deriv for that symbol. A catalogue listing does not guarantee availability for every account or region.

## Run

Open the GitHub Pages site, then select **Connect live data**. The app uses the public Deriv WebSocket endpoint with application ID 1089. No Deriv account token is requested, and the app does not place trades.

For local testing, serve this directory with any static HTTP server (for example, `python -m http.server 8000`) and open `http://localhost:8000`.

## Current analysis

- Live tick subscription with a 60-tick historical warm-up for EMA/RSI initialisation and rolling live price history
- Duplicate-timestamp protection when historical and live streams meet
- Per-symbol `contracts_for` checks to verify whether ACCU or Rise/Fall contracts are listed before treating the selected pairing as supported
- 9/21 EMA trend comparison
- 14-period RSI
- Short-horizon momentum
- A preliminary price-dispersion/range-stability observation for Accumulator research
- A local in-session signal log
- Forward signal checks: five subsequent ticks for Rise/Fall direction alignment and ten subsequent ticks for Accumulator-style range containment

The displayed model score is a heuristic indicator score, **not** a calibrated probability of winning. Forward checks are simplified research observations, not settled contract outcomes: the Rise/Fall check compares the price after five ticks with the signal entry, while the Accumulator check tests ten subsequent ticks against a two-standard-deviation band estimated from the preceding sample. The Accumulator logic does not request a contract quote or determine whether a particular growth rate/barrier is viable. Directional alignment and range-hold observations are reported separately because they are different research tests.

## Important limitations

- Synthetic-index price movements are generated algorithmically. Technical indicators do not establish a predictive edge.
- No backtest, walk-forward validation, or out-of-sample performance claim is included yet.
- No order placement, account authentication, balance access, or automated trading is implemented.
- Contract availability and terms must be confirmed in Deriv for the exact symbol and account.
- Public WebSocket availability, API terms, and application-ID requirements may change.

## Next engineering milestones

1. Validate symbol-to-contract availability against Deriv's contract/proposal API.
2. Capture timestamped tick datasets and persist reproducible research samples.
3. Build a non-look-ahead backtest with realistic contract settlement and payout assumptions.
4. Add walk-forward evaluation, calibration, drawdown, and sample-size reporting.
5. Only consider any execution workflow after explicit separate authorization and extensive validation.
