// Stage C3b (owner, 2026-12-05): the counter is a Clinic Day instrument. A Nurse registers a new patient only inside the open
// Clinic Day, refused on the server when there is none; the Doctor's own registration stays free at any time.
const test = require('node:test');
const assert = require('node:assert/strict');
const Fastify = require('fastify');
const { composeSecuredPatients } = require('./secured-patient-composition');
const { makeHarness } = require('../auth/test-harness.cjs');
const { login, DOCTOR } = require('../auth/test-service-contract.cjs');
const origin = 'https://vip.synthetic.invalid';
const baseHeaders = { origin, 'content-type': 'application/json' };
const cookie = token => '__Host-vip_session=' + token;
const payload = { name: 'Real Patient', dateOfBirth: '1985-04-12', profession: 'Teacher', phone: '01000000000', gender: 'Male' };

async function setup() {
  const h = makeHarness();
  const calls = [];
  const day = { open: false };
  h.store.client = { async query(sql, values) {
    calls.push({ sql, values });
    if (/FROM public\.clinic_days/.test(sql)) return { rows: day.open ? [{ clinic_day_id: 'D1' }] : [] };
    if (/nextval/.test(sql)) return { rows: [{ clinic_patient_number: 'CPN-9002' }] };
    if (/FROM patients/.test(sql)) return { rows: [] };
    if (/INSERT INTO patients/.test(sql)) return { rows: [{ patient_id: values[0], clinic_patient_number: values[1],
      name: values[2], date_of_birth: values[3], profession: values[4], phone: values[5], gender: values[6] }] };
    return { rows: [] };
  } };
  const app = Fastify({ logger: false, trustProxy: false });
  await composeSecuredPatients(app, { auth: h.auth, trustedOrigin: origin });
  await app.ready();
  return { ...h, app, calls, day };
}

async function nurseSession(h) {
  await h.delegation({ mode: 'LIMITED', capabilities: ['PATIENT_REGISTER'] });
  const { token } = await login(h, 'SYN/NURSE');
  return { cookie: cookie(token), 'x-csrf-token': (await h.auth.current(token)).csrf };
}
async function doctorSession(h) {
  const { token } = await login(h);
  return { cookie: cookie(token), 'x-csrf-token': (await h.auth.current(token)).csrf };
}

test('a Nurse cannot register a patient with no open clinic day, and nothing is written', async () => {
  const h = await setup();
  try {
    const session = await nurseSession(h);
    const result = await h.app.inject({ method: 'POST', url: '/patients', headers: { ...baseHeaders, ...session }, payload });
    assert.equal(result.statusCode, 409);
    assert.equal(h.calls.some(c => /INSERT INTO patients/.test(c.sql)), false);
    assert.equal(h.calls.some(c => /nextval/.test(c.sql)), false);
  } finally { await h.app.close(); }
});

test('a Nurse with the grant registers inside the open clinic day', async () => {
  const h = await setup();
  try {
    h.day.open = true;
    const session = await nurseSession(h);
    const result = await h.app.inject({ method: 'POST', url: '/patients', headers: { ...baseHeaders, ...session }, payload });
    assert.equal(result.statusCode, 201);
    assert.equal(result.json().clinic_patient_number, 'CPN-9002');
    assert.equal(h.calls.filter(c => /INSERT INTO patients/.test(c.sql)).length, 1);
    assert.equal(h.calls.some(c => /FROM public\.clinic_days/.test(c.sql)), true);
  } finally { await h.app.close(); }
});

test('the Doctor registers any time, with or without an open day, and no day query runs for him', async () => {
  for (const open of [false, true]) {
    const h = await setup();
    try {
      h.day.open = open;
      const session = await doctorSession(h);
      const result = await h.app.inject({ method: 'POST', url: '/patients', headers: { ...baseHeaders, ...session }, payload });
      assert.equal(result.statusCode, 201);
      assert.equal(h.calls.some(c => /FROM public\.clinic_days/.test(c.sql)), false);
      assert.equal(h.calls.filter(c => /INSERT INTO patients/.test(c.sql)).length, 1);
    } finally { await h.app.close(); }
  }
});
