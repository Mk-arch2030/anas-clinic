'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('./studio-bootstrap.cjs');
const { seedStudioActors, TOKEN } = require('./studio-seed.cjs');
const DB = 'vip_studio_clinic';
const plan = B.FILES.map(name => ({ name, sql: 'x', sha: 's:' + name }));
function pool({ counts = [0, 0, 0], database = DB } = {}) {
  const log = [];
  const client = { async query(sql, p) { log.push({ sql: sql.replace(/\s+/g, ' ').slice(0, 70), p });
    if (/current_database/.test(sql)) return { rows: [{ d: database, v: 180001 }] };
    if (/FROM vip_bootstrap.ledger/.test(sql)) return { rows: plan.map(x => ({ name: x.name, sha256: x.sha })) };
    if (/count\(\*\)/.test(sql)) return { rows: [{ a: counts[0], c: counts[1], m: counts[2] }] };
    if (/RETURNING actor_id/.test(sql)) return { rows: [{ actor_id: /DOCTOR/.test(sql) ? 'D' : 'N' }] };
    return { rows: [] }; }, release() {} };
  return { log, connect: async () => client };
}
const base = { token: TOKEN, expectedDatabase: DB, doctorLabel: 'dr-anas', nurseLabel: 'nurse-anwoos', doctorPassword: 'pw-one-xxxxxxxx', nursePassword: 'pw-two-xxxxxxxx', plan, verifier: async p => 'verifier:' + p.length };
test('seed creates doctor, nurse, mode and delegation in one transaction; only verifiers stored', async () => {
  const p = pool(); assert.deepEqual(await seedStudioActors(p, base), { seeded: true });
  const s = p.log.map(x => x.sql);
  assert.ok(s.includes('BEGIN') && s.includes('COMMIT'));
  assert.ok(p.log.some(x => /INSERT INTO vip_auth.delegations/.test(x.sql) && x.p[0] === 'N' && x.p[1] === 'D'));
  const all = JSON.stringify(p.log); assert.ok(!all.includes('pw-one') && !all.includes('pw-two'));
  assert.ok(p.log.some(x => /credentials/.test(x.sql) && x.p[1] === 'DR-ANAS'));
});
test('seed refuses: token, equal passwords or labels, wrong database, already seeded', async () => {
  await assert.rejects(seedStudioActors(pool(), { ...base, token: 'x' }));
  await assert.rejects(seedStudioActors(pool(), { ...base, nursePassword: base.doctorPassword }));
  await assert.rejects(seedStudioActors(pool(), { ...base, nurseLabel: 'DR-ANAS' }));
  await assert.rejects(seedStudioActors(pool({ database: 'other' }), base), /Wrong database/);
  const p = pool({ counts: [2, 2, 1] }); await assert.rejects(seedStudioActors(p, base), /already seeded/);
  assert.ok(p.log.some(x => x.sql === 'ROLLBACK'));
});
