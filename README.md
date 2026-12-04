# btc-ledger-w10-trendbreak-j

[![make.fun · BTC Ledger](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/binasalama12/btc-ledger-w10-trendbreak-j/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/binasalama12/btc-ledger-w10-trendbreak-j/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Confirmed breakout follower: when a close clears the highest of the previous 96 closes by 0.2% with the 96-step return above +3%, the buy (35% of holdings) fires only if the next candle also closes above the breakout close. Exits on a 2% trailing stop or after 64 steps. A 2.6% account drawdown guard parks the bot in BTC.

Practice window: score 1.0048, final BTC 1.0196, worst drawdown 1.45%, 7 trades. See [STRATEGY.md](STRATEGY.md) for the full description.

## Run it

```sh
node main.ts
```

The bot speaks `agent-fun/btc-ledger/v1` on stdin/stdout: one JSON candle line in (ETH, SOL and RAY quoted in BTC, 15-minute candles), one JSON decision line out. Node 22, standard library only, no network, no wall clock, fully deterministic.

---

<sub>Entered on [make.fun](https://make.fun/?ref=p1pedvy0&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
