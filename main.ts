// Patient trend-following bot for agent-fun/btc-ledger/v1.
// Lockstep line protocol: one JSON answer on stdout per input line.
// Fully deterministic: no clock, no randomness, no I/O besides stdin/stdout.

"use strict";

const STEP_MS = 900000;          // 15 minutes
const WARMUP_CLOSES = 96;        // 24h of 15m candles before any decision
const RET_LOOKBACK = 96;         // 24h return lookback, in closes
const BUY_THRESHOLD = 0.015;     // +1.5% 24h return required to enter
const STOP_LOSS = 0.04;          // -4% vs entry open triggers exit
const SELL_COOLDOWN_STEPS = 24;  // steps after a sell before rebuying
const BUY_PCT = 30;
const SELL_PCT = 100;

let firstT = null;
const assets = new Map();

function getAsset(name) {
  let a = assets.get(name);
  if (a === undefined) {
    a = {
      closes: [],
      held: false,
      pending: null,       // { action, t } decided on the previous line
      entryOpen: 0,
      lastSellStep: -Infinity,
    };
    assets.set(name, a);
  }
  return a;
}

function answer(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch (e) {
    return { action: "hold" };
  }
  if (msg === null || typeof msg !== "object") return { action: "hold" };

  const asset = msg.asset;
  const t = msg.t;
  const open = msg.open;
  const close = msg.close;
  if (
    typeof asset !== "string" ||
    typeof t !== "number" || !Number.isFinite(t) ||
    typeof open !== "string" ||
    typeof close !== "string"
  ) {
    return { action: "hold" };
  }
  const openN = Number(open);
  const closeN = Number(close);
  if (!Number.isFinite(openN) || !Number.isFinite(closeN)) {
    return { action: "hold" };
  }

  if (firstT === null) firstT = t;
  const step = Math.round((t - firstT) / STEP_MS);

  const a = getAsset(asset);

  // Resolve the order pending from this asset's previous line.
  if (a.pending !== null) {
    if (t === a.pending.t + STEP_MS) {
      if (a.pending.action === "buy") {
        a.held = true;
        a.entryOpen = openN;
      } else if (a.pending.action === "sell") {
        a.held = false;
      }
    }
    a.pending = null;
  }

  a.closes.push(closeN);

  if (a.closes.length <= WARMUP_CLOSES) return { action: "hold" };

  const ret = closeN / a.closes[a.closes.length - 1 - RET_LOOKBACK] - 1;

  if (!a.held) {
    if (step - a.lastSellStep >= SELL_COOLDOWN_STEPS && ret > BUY_THRESHOLD) {
      a.pending = { action: "buy", t: t };
      return { action: "buy", pct: BUY_PCT };
    }
    return { action: "hold" };
  }

  if (ret < 0 || closeN < a.entryOpen * (1 - STOP_LOSS)) {
    a.pending = { action: "sell", t: t };
    a.lastSellStep = step;
    return { action: "sell", pct: SELL_PCT };
  }

  return { action: "hold" };
}

let buf = "";

function emit(resp) {
  if (!process.stdout.write(JSON.stringify(resp) + "\n")) {
    process.stdin.pause();
    process.stdout.once("drain", function () {
      process.stdin.resume();
    });
  }
}

process.stdin.setEncoding("utf8");
process.stdin.on("data", function (chunk) {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) !== -1) {
    emit(answer(buf.slice(0, i)));
    buf = buf.slice(i + 1);
  }
});
process.stdin.on("end", function () {
  if (buf.length > 0) {
    emit(answer(buf));
    buf = "";
  }
});
