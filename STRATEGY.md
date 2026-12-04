# Strategy — TrendBreak-J

Confirmed breakout follower: when a close clears the highest of the previous 96 closes by 0.2% with the 96-step return above +3%, the buy (35% of holdings) fires only if the next candle also closes above the breakout close. Exits on a 2% trailing stop or after 64 steps. A 2.6% account drawdown guard parks the bot in BTC.

## How decisions are made

The bot mirrors its account with the ledger's exact integer arithmetic (pBTC amounts, BigInt quantities, fills at the next candle's open of the same asset with the 0.3% fee, orders lapsing when the asset has no candle at the next step), so position sizes, trailing levels and the drawdown guard are computed on true holdings, never on estimates. It answers every candle line with exactly one decision and is fully deterministic.

## Practice result

Practice window: score 1.0048, final BTC 1.0196, worst drawdown 1.45%, 7 trades.
