import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCairoClock } from './LiveClock';

test('LiveClock formats Cairo time (UTC+2 in November) in Arabic and English', () => {
  const at = new Date('2026-11-29T17:29:56Z');
  const ar = formatCairoClock(at, 'ar');
  assert.match(ar.time, /7:29:56/);
  assert.match(ar.time, /م/);
  const en = formatCairoClock(at, 'en');
  assert.match(en.time, /7:29:56/i);
  assert.match(en.time, /pm/i);
});
