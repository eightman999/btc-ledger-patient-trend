# Strategy

This bot runs a patient, per-asset trend-following strategy. Each asset (ETH,
SOL, RAY) is tracked independently: the bot keeps the history of closes seen so
far, whether a position is open, any order pending fill from the previous
candle, the open price where the current position filled, and the step index of
the last sell.

Nothing happens for the first 96 candles (24 hours) per asset — the bot simply
answers `hold` while it warms up. After that it computes `ret`, the 24-hour
return of the close versus the close 96 candles earlier, and uses it as the sole
trend signal. Entries are conservative: the bot buys 30% of holdings only when
the asset is flat, its 24-hour return exceeds +1.5%, and at least 24 steps (6
hours) have passed since its last sell, so it does not churn back in after an
exit.

Exits are defensive: once held, the position is sold in full (100%) as soon as
the 24-hour return turns negative or the close drops more than 4% below the fill
open. Because every trade pays a 0.3% fee and the score penalizes the worst
equity drawdown, the strategy trades rarely — it only rides established
up-trends and steps aside quickly when they break, rather than trying to catch
every move.

Orders are decided on a candle and fill at the open of that asset's next candle,
exactly one step later; if the next candle arrives late (a gap), the order is
treated as rejected and the held state is unchanged. Malformed input lines
always answer `hold` so the bot stays in lockstep with the feed no matter what.
