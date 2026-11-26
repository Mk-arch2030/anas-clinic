'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { run } = require('./studio-seed-cli.cjs'); const { TOKEN } = require('./studio-seed.cjs');
const mk = (answers, extra = {}) => { const lines = []; const q = [...answers]; let seeded = null, ended = 0;
  return { lines, get seeded() { return seeded; }, get ended() { return ended; }, opts: { env: { DATABASE_URL: 'postgres://u:SECRETPW@h/db', VIP_EXPECTED_DATABASE: 'db' }, isTTY: true,
    ask: async () => q.shift(), askSecret: async () => q.shift(), createPool: async () => ({ end: async () => { ended++; } }),
    seed: async (_p, a) => { seeded = a; return { seeded: true }; }, out: s => lines.push(s), ...extra } }; };
test('refuses without a TTY and without config', async () => {
  const a = mk([], { isTTY: false }); assert.equal(await run(a.opts), 1); assert.equal(a.seeded, null);
  const b = mk([]); b.opts.env = {}; assert.equal(await run(b.opts), 1);
});
test('mismatched repeat refuses before any database use', async () => {
  const a = mk(['doc', 'nur', 'p1', 'p2', 'n1', 'n1']); assert.equal(await run(a.opts), 1); assert.equal(a.seeded, null);
});
test('happy path passes token and expected database, prints one fixed line, leaks nothing', async () => {
  const a = mk(['doc', 'nur', 'pA', 'pA', 'pB', 'pB']); assert.equal(await run(a.opts), 0);
  assert.equal(a.seeded.token, TOKEN); assert.equal(a.seeded.expectedDatabase, 'db'); assert.equal(a.ended, 1);
  assert.deepEqual(a.lines, ['Seeded Doctor and Nurse sign-ins.']);
  assert.ok(!a.lines.join('').match(/pA|pB|SECRETPW/));
});
test('seed failure prints a fixed line without the error text', async () => {
  const a = mk(['doc', 'nur', 'pA', 'pA', 'pB', 'pB'], { seed: async () => { throw new Error('connect postgres://u:SECRETPW@h/db'); } });
  assert.equal(await run(a.opts), 1); assert.ok(!a.lines.join('').includes('SECRETPW'));
});
