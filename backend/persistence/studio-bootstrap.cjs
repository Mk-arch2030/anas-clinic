'use strict';
// Studio isolated-copy addition. Importing this file opens no pool and applies nothing.
// Explicit, opt-in, ordered bootstrap. Never runs at server start.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const TOKEN = 'VIP_STUDIO_BOOTSTRAP_APPLY';
const LOCK_ID = 7410230001;
const FILES = ['schema.sql', 'auth-schema.sql', 'migrations/001-patient-intake.sql',
  'migrations/002-case-visit-foundation.sql', 'migrations/003-explicit-visit-start-grant.sql', 'migrations/004-arrival-record.sql', 'migrations/005-visit-start-arrival-link.sql', 'migrations/006-one-visit-per-case-day.sql', 'migrations/007-operational-view-capability.sql', 'migrations/008-encounter-start-receipt-kind.sql', 'migrations/009-visit-consultation.sql', 'migrations/010-consultation-revisions.sql', 'migrations/011-consultation-exception.sql', 'migrations/012-visit-exit.sql', 'migrations/013-visit-cancel.sql', 'migrations/014-replacement-after-cancel.sql', 'migrations/015-patient-personal-edit.sql', 'migrations/016-nurse-personal-edit-and-edit-day.sql', 'migrations/017-prescription-skeleton.sql', 'migrations/018-prescription-versions.sql', 'migrations/019-prescription-correction-exception.sql', 'migrations/020-prescription-continue-exception.sql', 'migrations/021-prescription-complete-before-authorization.sql'];
const sha = text => createHash('sha256').update(text).digest('hex');

function readPlan(dir = __dirname, read = f => fs.readFileSync(f, 'utf8')) {
  return FILES.map(name => { const sql = read(path.join(dir, name)); return { name, sql, sha: sha(sql) }; });
}

async function bootstrapStudioDatabase(client, { token, expectedDatabase, plan = readPlan() } = {}) {
  assert.equal(token, TOKEN, 'Explicit bootstrap token required');
  assert.ok(typeof expectedDatabase === 'string' && /^[a-z][a-z0-9_]{2,62}$/.test(expectedDatabase));
  assert.deepEqual(plan.map(p => p.name), FILES, 'Bootstrap plan order is fixed');
  const db = (await client.query('SELECT current_database() AS d, current_setting(\'server_version_num\')::int AS v')).rows[0];
  assert.equal(db.d, expectedDatabase, 'Wrong database: refusing to bootstrap');
  assert.ok(db.v >= 180000, 'PostgreSQL 18+ required (schema uses uuidv7)');
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
  const applied = [];
  try {
    await client.query('CREATE SCHEMA IF NOT EXISTS vip_bootstrap');
    await client.query('CREATE TABLE IF NOT EXISTS vip_bootstrap.ledger (name TEXT PRIMARY KEY, sha256 TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const done = new Map((await client.query('SELECT name, sha256 FROM vip_bootstrap.ledger')).rows.map(r => [r.name, r.sha256]));
    for (const name of done.keys()) assert.ok(FILES.includes(name), 'Unknown ledger entry: ' + name);
    let gap = false;
    for (const step of plan) {
      if (done.has(step.name)) {
        assert.equal(done.get(step.name), step.sha, 'Applied file changed: ' + step.name);
        assert.ok(!gap, 'Ledger has a gap before ' + step.name);
        continue;
      }
      gap = true;
      const ownTx = /^\s*BEGIN;/m.test(step.sql);
      try {
        if (!ownTx) await client.query('BEGIN');
        await client.query(step.sql);
        if (ownTx) await client.query('BEGIN');
        await client.query('INSERT INTO vip_bootstrap.ledger(name, sha256) VALUES ($1,$2)', [step.name, step.sha]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      }
      applied.push(step.name);
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
  }
  return { applied };
}

// Fail-closed runtime check: right database, PG18, every step recorded with its pinned hash.
async function verifyStudioDatabase(pool, { expectedDatabase, plan = readPlan() } = {}) {
  assert.ok(pool && typeof pool.connect === 'function');
  const client = await pool.connect();
  try {
    const db = (await client.query('SELECT current_database() AS d, current_setting(\'server_version_num\')::int AS v')).rows[0];
    assert.equal(db.d, expectedDatabase, 'Wrong database');
    assert.ok(db.v >= 180000, 'PostgreSQL 18+ required');
    const rows = (await client.query('SELECT name, sha256 FROM vip_bootstrap.ledger')).rows;
    assert.equal(rows.length, plan.length, 'Database not fully bootstrapped');
    const have = new Map(rows.map(r => [r.name, r.sha256]));
    for (const p of plan) assert.equal(have.get(p.name), p.sha, 'Ledger mismatch: ' + p.name);
    return true;
  } finally { client.release(); }
}

module.exports = { TOKEN, FILES, readPlan, bootstrapStudioDatabase, verifyStudioDatabase };
