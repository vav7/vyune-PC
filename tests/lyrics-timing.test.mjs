// Original synthetic timing only. Node 22.6+ (type-stripping support).
import test from 'node:test';
import assert from 'node:assert/strict';
import { activeLine, parseTime } from '../src/lib/timedLyrics.ts';
test('lookup crosses boundaries and resets on backward seek', () => {
  const lines = [
    { timeMs: 1000, text: 'A' },
    { timeMs: 2400, text: 'B' },
    { timeMs: 3100, text: 'C' },
  ];
  assert.equal(activeLine(lines, 0), -1);
  assert.equal(activeLine(lines, 1000), 0);
  assert.equal(activeLine(lines, 2399), 0);
  assert.equal(activeLine(lines, 2400), 1);
  assert.equal(activeLine(lines, 9999), 2);
  assert.equal(activeLine(lines, 500), -1);
  assert.equal(activeLine([], 100), -1);
});
test('TTML clock and offset expressions retain the original millisecond time', () => {
  for (const [value, expected] of [
    ['1.25s', 1250],
    ['500ms', 500],
    ['0:03.125', 3125],
    ['01:02:03.456', 3723456],
  ])
    assert.equal(parseTime(value), expected);
  for (const value of [null, '', 'bad', '12frames', '-1s']) assert.ok(Number.isNaN(parseTime(value)));
});
