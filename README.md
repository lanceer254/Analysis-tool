# Deriv Volatility Lab

A read-only live digit analytics dashboard for 13 Deriv synthetic volatility indices, focused on **OVER 2** and **UNDER 7**.

## Features
- Connects to Deriv's public market-data WebSocket: `wss://api.derivws.com/trading/v1/options/ws/public`
- Requests up to 1,000 historical ticks per symbol, then subscribes to live ticks.
- Maintains a rolling 1,000-tick sample for each market.
- F (frequency) circles show observed counts for digits 0–9.
- D (distribution) circles show each digit's share of the observed sample.
- Green OVER 2 bar measures digits 3–9; red UNDER 7 bar measures digits 0–6.
- Latest digit is marked with a blue cursor.
- Responsive layout, market search, reconnect handling, and connection status.

## Markets
`R_10`, `R_25`, `R_50`, `R_75`, `R_100`, `1HZ10V`, `1HZ15V`, `1HZ25V`, `1HZ30V`, `1HZ50V`, `1HZ75V`, `1HZ90V`, `1HZ100V`.

## Run locally
Open `index.html` in a modern browser, or serve this folder with any static web server.

## Deploy
The included GitHub Actions workflow publishes the static site to GitHub Pages on pushes to `main`.

## Notes
This is descriptive historical-frequency analysis, not a prediction engine. OVER 2 and UNDER 7 overlap on digits 3–6, so their percentages are not complementary and do not sum to 100%. The dashboard is read-only and does not place trades. Live data requires network access to Deriv's public WebSocket.
