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
