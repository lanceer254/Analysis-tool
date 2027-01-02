'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const open = html.indexOf('<script>');
const close = html.indexOf('</script>', open);
assert.ok(open >= 0 && close > open, 'inline application script should exist');
const script = html.slice(open + 8, close);
new vm.Script(script, { filename: 'index.html:inline-script' });

const sanitizerLine = script.split('\n').find(line => line.startsWith('function sanitizeCachedTicks('));
assert.ok(sanitizerLine, 'sanitizeCachedTicks function should be present');
const sanitize = vm.runInNewContext('(' + sanitizerLine.replace(/^function sanitizeCachedTicks/, 'function ') + ')');
const now = 1_800_000_000_000;
const sec = now / 1000;
const input = [
  { time: sec - 30, price: 100 },
  { time: sec - 20, price: 101 },
  { time: sec - 30, price: 100 },
  { time: sec - 10, price: 102 },
  { time: sec - 15, price: 0 },
  { time: sec + 61, price: 103 },
  { time: sec - 6 * 60 * 60 - 1, price: 104 }
];
const result = sanitize(input, now);
assert.equal(JSON.stringify(result.map(x => [x.time, x.price])), JSON.stringify([
  [sec - 30, 100], [sec - 20, 101], [sec - 10, 102]
]));
assert.equal(sanitize(null, now).length, 0);
assert.equal(sanitize([], NaN).length, 0);
const sameTimeDifferentPrice = sanitize([
  { time: sec - 1, price: 7 }, { time: sec - 1, price: 8 }
], now);
assert.equal(sameTimeDifferentPrice.length, 2);
const capped = sanitize(Array.from({length: 5002}, (_, i) => ({
  time: sec - 5002 + i, price: i + 1
})), now);
assert.equal(capped.length, 5000);
assert.equal(capped[0].price, 3);

// Boundary regression: the documented freshness and clock-skew limits are inclusive.
const boundaries = sanitize([
  { time: sec - 6 * 60 * 60, price: 10 },
  { time: sec + 60, price: 11 },
  { time: sec - 6 * 60 * 60 - 0.001, price: 12 },
  { time: sec + 60.001, price: 13 }
], now);
assert.equal(JSON.stringify(boundaries.map(x => x.price)), JSON.stringify([10, 11]));

// Invalid numeric values must not leak into cached history.
const invalidNumbers = sanitize([
  { time: sec - 1, price: Infinity },
  { time: NaN, price: 14 },
  { time: sec - 1, price: -1 },
  { time: sec - 1, price: 15 }
], now);
assert.equal(JSON.stringify(invalidNumbers.map(x => x.price)), JSON.stringify([15]));

console.log('PASS: inline JavaScript syntax');
console.log('PASS: non-adjacent duplicate removal');
console.log('PASS: distinct prices at same timestamp retained');
console.log('PASS: invalid, stale and future ticks rejected');
console.log('PASS: invalid inputs return empty history');
console.log('PASS: history capped at 5,000 ticks');
console.log('PASS: freshness and future-skew boundaries are inclusive');
console.log('PASS: non-finite and negative prices are rejected');

// Sanitization must not reorder or rewrite the caller's cached array.
const unsortedInput = [
  { time: sec - 2, price: 20 },
  { time: sec - 1, price: 30 },
  { time: sec - 2, price: 21 }
];
const originalInput = JSON.stringify(unsortedInput);
const sortedOutput = sanitize(unsortedInput, now);
assert.equal(JSON.stringify(sortedOutput.map(x => [x.time, x.price])), JSON.stringify([
  [sec - 2, 20], [sec - 2, 21], [sec - 1, 30]
]));
assert.equal(JSON.stringify(unsortedInput), originalInput);
console.log('PASS: chronological sort is stable and does not mutate input');
 
// Sanitization should be idempotent: reprocessing a clean cache must not
// change its contents or introduce/drop observations.
let seed = 0x51a7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000;
};
const generated = [];
for (let i = 0; i < 800; i++) {
  const time = sec - Math.floor(random() * 2400);
  const price = 50 + Math.floor(random() * 25);
  generated.push({ time, price });
  if (i % 7 === 0) generated.push({ time, price });
}
generated.push({ time: sec - 1, price: NaN });
const cleanOnce = sanitize(generated, now);
const cleanTwice = sanitize(cleanOnce, now);
assert.equal(JSON.stringify(cleanTwice), JSON.stringify(cleanOnce));
for (let i = 0; i < cleanOnce.length; i++) {
  assert.ok(Number.isFinite(cleanOnce[i].time) && Number.isFinite(cleanOnce[i].price) && cleanOnce[i].price > 0);
  if (i > 0) assert.ok(cleanOnce[i - 1].time <= cleanOnce[i].time, 'sanitized ticks should be chronological');
}
const uniqueKeys = new Set(cleanOnce.map(x => x.time + '|' + x.price));
assert.equal(uniqueKeys.size, cleanOnce.length, 'sanitized ticks should contain no duplicate timestamp-price pairs');
console.log('PASS: deterministic generated data remains valid, unique, chronological and idempotent');

// Cache records must use finite numeric fields, not coercible strings or primitives.
const malformedRecords = sanitize([
  null,
  undefined,
  "not-a-tick",
  { time: String(sec - 1), price: 16 },
  { time: sec - 1, price: "16" },
  { time: sec - 1, price: 16 }
], now);
assert.equal(JSON.stringify(malformedRecords.map(x => [x.time, x.price])), JSON.stringify([
  [sec - 1, 16]
]));
console.log('PASS: malformed records and numeric strings are rejected without coercion');
// Frozen inputs make accidental in-place sorting or record mutation fail loudly.
const frozenInput = Object.freeze([
  Object.freeze({ time: sec - 3, price: 40 }),
  Object.freeze({ time: sec - 1, price: 42 }),
  Object.freeze({ time: sec - 2, price: 41 })
]);
const frozenOutput = sanitize(frozenInput, now);
assert.equal(JSON.stringify(frozenOutput.map(x => [x.time, x.price])), JSON.stringify([
  [sec - 3, 40], [sec - 2, 41], [sec - 1, 42]
]));
assert.equal(frozenInput[0].price, 40);
console.log('PASS: frozen cached records are accepted without mutation');

// Sanitized observations are detached snapshots, not aliases of cached input records.
const sourceRecord = { time: sec - 4, price: 55 };
const detached = sanitize([sourceRecord], now);
assert.notEqual(detached[0], sourceRecord);
detached[0].price = 99;
assert.equal(sourceRecord.price, 55, 'editing sanitized output must not mutate source cache records');
console.log('PASS: sanitized records are detached from source objects');

// Live payload parsing must reject missing/invalid source epochs instead of fabricating wall-clock timestamps.
const parseLiveTickMatch = script.match(/function parseLiveTick\(t\)[\s\S]*?\n\}/);
assert.ok(parseLiveTickMatch, 'live tick parser should be present');
const parseLiveTick = vm.runInNewContext(
  '(' + parseLiveTickMatch[0].replace(/^function parseLiveTick/, 'function ') + ')'
);
assert.deepEqual(JSON.parse(JSON.stringify(parseLiveTick({ quote: '12.5', epoch: 1800000000 }))),
  { price: 12.5, time: 1800000000 });
for (const malformed of [
  { quote: 12.5 },
  { quote: 12.5, epoch: null },
  { quote: 12.5, epoch: 'not-a-time' },
  { quote: 0, epoch: 1800000000 },
  { quote: Infinity, epoch: 1800000000 }
]) assert.equal(parseLiveTick(malformed), null);
console.log('PASS: malformed live payloads cannot receive fabricated timestamps');

// OHLC candle integrity: reject impossible ranges and non-positive/non-finite values.
const candleMatch = script.match(/function isValidCandle\(c\)[\s\S]*?\n\}/);
assert.ok(candleMatch, 'candle validator should be present');
const isValidCandle = vm.runInNewContext(
  '(' + candleMatch[0].replace(/^function isValidCandle/, 'function ') + ')'
);
assert.equal(isValidCandle({ time: 100, open: 10, high: 13, low: 9, close: 12 }), true);
for (const malformedCandle of [
  { time: 100, open: 10, high: 9, low: 8, close: 9 },
  { time: 100, open: 10, high: 12, low: 11, close: 11.5 },
  { time: 100, open: 0, high: 12, low: 0, close: 11 },
  { time: 100, open: 10, high: Infinity, low: 9, close: 11 },
  { time: 0, open: 10, high: 12, low: 9, close: 11 },
  { time: 100.5, open: 10, high: 12, low: 9, close: 11 }
]) assert.equal(isValidCandle(malformedCandle), false);
console.log('PASS: malformed and impossible OHLC candles are rejected');

// Candle-history payloads can be absent or contain null/non-object entries.
// Normalize defensively before mapping fields so malformed records cannot throw.
const normalizeMatch = script.match(/function normalizeCandleHistory\(input\)[\s\S]*?\n\}/);
assert.ok(normalizeMatch, 'candle history normalizer should be present');
const normalizeCandleHistory = vm.runInNewContext(
  '(' + normalizeMatch[0].replace(/^function normalizeCandleHistory/, 'function ') + ')',
  { isValidCandle }
);
assert.deepEqual(JSON.parse(JSON.stringify(normalizeCandleHistory([
  null,
  'bad candle',
  42,
  { epoch: 100, open: 10, high: 12, low: 9, close: 11 },
  { epoch: 101, open: 10, high: 9, low: 8, close: 9 },
  { epoch: 102, open: 10, high: 13, low: 9, close: 12 }
]))), [
  { time: 100, open: 10, high: 12, low: 9, close: 11 },
  { time: 102, open: 10, high: 13, low: 9, close: 12 }
]);
assert.deepEqual(JSON.parse(JSON.stringify(normalizeCandleHistory(null))), []);
assert.deepEqual(JSON.parse(JSON.stringify(normalizeCandleHistory({ candles: [] }))), []);
const coercibleCandles = normalizeCandleHistory([
  { epoch: '103', open: 10, high: 12, low: 9, close: 11 },
  { epoch: 104, open: '10', high: 12, low: 9, close: 11 },
  { epoch: 105, open: 10, high: 12, low: 9, close: 11 },
  { epoch: 106, open: null, high: 12, low: 9, close: 11 },
  { epoch: 107, open: 10, high: 12, low: 9, close: 11 }
]);
assert.deepEqual(JSON.parse(JSON.stringify(coercibleCandles)), [
  { time: 105, open: 10, high: 12, low: 9, close: 11 },
  { time: 107, open: 10, high: 12, low: 9, close: 11 }
]);
console.log('PASS: candle normalizer rejects string, null and coercible numeric fields');


// Live-feed ingestion guard: exercise freshness, clock-skew, ordering and replay rules.
const liveGuardMatch = script.match(/function shouldAcceptLiveTick\([\s\S]*?\n\}/);
assert.ok(liveGuardMatch, 'live tick acceptance guard should be present');
const shouldAcceptLiveTick = vm.runInNewContext(
  '(' + liveGuardMatch[0].replace(/^function shouldAcceptLiveTick/, 'function ') + ')'
);
const liveNow = now / 1000;
assert.equal(shouldAcceptLiveTick({ history: [] }, 10, liveNow, liveNow), true);
assert.equal(shouldAcceptLiveTick({ history: [] }, 10, liveNow - 86400, liveNow), true);
assert.equal(shouldAcceptLiveTick({ history: [] }, 10, liveNow - 86401, liveNow), false);
assert.equal(shouldAcceptLiveTick({ history: [] }, 10, liveNow + 60, liveNow), true);
assert.equal(shouldAcceptLiveTick({ history: [] }, 10, liveNow + 60.001, liveNow), false);
const latestTick = { history: [{ time: liveNow - 10, price: 100 }] };
assert.equal(shouldAcceptLiveTick(latestTick, 101, liveNow - 10, liveNow), true,
  'a different quote at the same epoch is valid');
assert.equal(shouldAcceptLiveTick(latestTick, 100, liveNow - 10, liveNow), false,
  'an exact replay is rejected');
assert.equal(shouldAcceptLiveTick(latestTick, 101, liveNow - 11, liveNow), false,
  'out-of-order ticks are rejected');
for (const badPrice of [0, -1, NaN, Infinity]) {
  assert.equal(shouldAcceptLiveTick({ history: [] }, badPrice, liveNow, liveNow), false);
}
assert.equal(shouldAcceptLiveTick({ history: [] }, 10, NaN, liveNow), false);
console.log('PASS: live tick freshness, skew, ordering, replay and price guards');

// Candle-history normalization must be chronological and deterministic when the
// upstream payload repeats an epoch. The final valid record for that epoch wins.
const normalizedDuplicates = normalizeCandleHistory([
  { epoch: 102, open: 10, high: 12, low: 9, close: 11 },
  { epoch: 100, open: 8, high: 10, low: 7, close: 9 },
  { epoch: 102, open: 11, high: 13, low: 10, close: 12 },
  { epoch: 101, open: 9, high: 11, low: 8, close: 10 }
]);
assert.deepEqual(JSON.parse(JSON.stringify(normalizedDuplicates)), [
  { time: 100, open: 8, high: 10, low: 7, close: 9 },
  { time: 101, open: 9, high: 11, low: 8, close: 10 },
  { time: 102, open: 11, high: 13, low: 10, close: 12 }
]);
console.log('PASS: candle history is sorted and duplicate epochs resolve deterministically');

// Candle normalization must not mutate upstream API records, including frozen records.
const frozenCandles = Object.freeze([
  Object.freeze({ epoch: 202, open: 12, high: 14, low: 11, close: 13 }),
  Object.freeze({ epoch: 200, open: 10, high: 12, low: 9, close: 11 }),
  Object.freeze({ epoch: 201, open: 11, high: 13, low: 10, close: 12 })
]);
const frozenCandleSnapshot = JSON.stringify(frozenCandles);
const normalizedFrozenCandles = normalizeCandleHistory(frozenCandles);
assert.equal(JSON.stringify(frozenCandles), frozenCandleSnapshot,
  'normalizing candle history must not mutate upstream records');
assert.deepEqual(JSON.parse(JSON.stringify(normalizedFrozenCandles.map(c => c.time))), [200, 201, 202]);
console.log('PASS: candle normalization preserves frozen source records');

// Candle normalization is idempotent, and a later malformed duplicate must not
// erase the last valid candle retained for that timestamp.
const idempotentInput = [
  { epoch: 302, open: 12, high: 14, low: 11, close: 13 },
  { epoch: 300, open: 10, high: 12, low: 9, close: 11 },
  { epoch: 302, open: 13, high: 15, low: 12, close: 14 },
  { epoch: 302, open: 13, high: 12, low: 11, close: 14 }
];
const normalizedOnce = normalizeCandleHistory(idempotentInput);
const normalizedTwice = normalizeCandleHistory(normalizedOnce.map(c => ({
  epoch: c.time, open: c.open, high: c.high, low: c.low, close: c.close
})));
assert.deepEqual(JSON.parse(JSON.stringify(normalizedTwice)),
  JSON.parse(JSON.stringify(normalizedOnce)));
assert.deepEqual(JSON.parse(JSON.stringify(normalizedOnce)), [
  { time: 300, open: 10, high: 12, low: 9, close: 11 },
  { time: 302, open: 13, high: 15, low: 12, close: 14 }
]);
console.log('PASS: candle normalization is idempotent and malformed duplicates cannot erase valid data');

// Request IDs are one-shot: completed responses must be removed from their
// registry so duplicate/late responses are ignored and pending maps stay bounded.
const requestHelperMatch = script.match(/function takePendingRequest\(registry,req\)[\s\S]*?\n\}/);
assert.ok(requestHelperMatch, 'one-shot request registry helper should be present');
const takePendingRequest = vm.runInNewContext(
  '(' + requestHelperMatch[0].replace(/^function takePendingRequest/, 'function ') + ')'
);
const pendingRequests = { 41: 'market-a', 42: 'market-b' };
assert.equal(takePendingRequest(pendingRequests, 41), 'market-a');
assert.equal(Object.prototype.hasOwnProperty.call(pendingRequests, 41), false);
assert.equal(takePendingRequest(pendingRequests, 41), null,
  'a duplicate response must not consume the same request twice');
assert.equal(takePendingRequest(pendingRequests, 99), null,
  'unknown request IDs must be ignored');
assert.deepEqual(JSON.parse(JSON.stringify(pendingRequests)), { 42: 'market-b' });
const emptyRequests = {};
assert.equal(takePendingRequest(emptyRequests, 1), null);
console.log('PASS: market-data request IDs are consumed once and duplicate responses are ignored');
