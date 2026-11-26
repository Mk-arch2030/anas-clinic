'use strict';
// OWNER-RUN ONLY. Creates the initial Doctor and Nurse sign-ins in a bootstrapped database.
// Passwords are typed or provided by the owner in their own session. They never go through
// the assistant, the repository, the frontend or logs. Only scrypt verifiers reach the database.
const assert = require('node:assert/strict');
const { createVerifier } = require('../auth/password-verifier');
const { verifyStudioDatabase } = require('./studio-bootstrap.cjs');
const TOKEN = 'VIP_STUDIO_SEED_OWNER_RUN';
const LABEL = /^[A-Za-z0-9/_-]{3,64}$/;

async function seedStudioActors(pool, { token, expectedDatabase, doctorLabel, nurseLabel, doctorPassword, nursePassword, plan, verifier = createVerifier } = {}) {
  assert.equal(token, TOKEN, 'Owner-run seed token required');
  assert.ok(LABEL.test(doctorLabel) && LABEL.test(nurseLabel) && doctorLabel.toUpperCase() !== nurseLabel.toUpperCase(), 'Distinct valid labels required');
  assert.ok(typeof doctorPassword === 'string' && typeof nursePassword === 'string' && doctorPassword !== nursePassword, 'Distinct passwords required');
  await verifyStudioDatabase(pool, { expectedDatabase, ...(plan ? { plan } : {}) });
  const dv = await verifier(doctorPassword), nv = await verifier(nursePassword);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = (await client.query('SELECT (SELECT count(*) FROM public.actors)::int AS a, (SELECT count(*) FROM vip_auth.credentials)::int AS c, (SELECT count(*) FROM vip_auth.operating_mode)::int AS m')).rows[0];
    assert.deepEqual([existing.a, existing.c, existing.m], [0, 0, 0], 'Database already seeded: refusing');
    const doc = (await client.query("INSERT INTO public.actors(actor_role,lifecycle_state) VALUES ('DOCTOR','ACTIVE') RETURNING actor_id")).rows[0].actor_id;
    const nur = (await client.query("INSERT INTO public.actors(actor_role,lifecycle_state) VALUES ('NURSE','ACTIVE') RETURNING actor_id")).rows[0].actor_id;
    await client.query('INSERT INTO vip_auth.credentials(actor_id,login_label,verifier,version,enabled) VALUES ($1,$2,$3,1,true)', [doc, doctorLabel.toUpperCase(), dv]);
    await client.query('INSERT INTO vip_auth.credentials(actor_id,login_label,verifier,version,enabled) VALUES ($1,$2,$3,1,true)', [nur, nurseLabel.toUpperCase(), nv]);
    await client.query("INSERT INTO vip_auth.operating_mode VALUES (true,'DOCTOR_NURSE')");
    await client.query("INSERT INTO vip_auth.delegations VALUES ($1,$2,'LIMITED',ARRAY[]::text[],1)", [nur, doc]);
    await client.query('COMMIT');
    return { seeded: true };
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}
module.exports = { TOKEN, seedStudioActors };
