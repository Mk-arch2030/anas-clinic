'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { registerClinicDayRoutes } = require('./clinic-day-routes');
const { authorize } = require('../auth/authorization');
function harness(role, rows = {}) {
  const routes = {}; const scope = { get: (u, ...a) => routes['GET ' + u] = a.at(-1), post: (u, ...a) => routes['POST ' + u] = a.at(-1) };
  const queries = []; const client = { query: async (sql, p) => { queries.push(sql); if (/^SELECT/.test(sql.trim())) return { rows: rows.current ? [rows.current] : [] };
    if (/^INSERT/.test(sql.trim())) return { rows: [{ clinic_day_id: p[0], working_date: p[1], status: 'OPEN', lifecycle: 'WORKING', counter: 0, opened_at: new Date(0) }] };
    return { rows: rows.close === null ? [] : [{ clinic_day_id: p[0], working_date: '2026-11-25', status: 'CLOSED', lifecycle: 'CONCLUDED', counter: 0, opened_at: new Date(0), closed_at: new Date(1), closed_by: 'Doctor' }] }; } };
  const actor = { role, lifecycle: 'ACTIVE', actorIdentityReference: 'a1' };
  const auth = { withAuthorized: async (_t, op, _c, work) => { authorize(actor, op, { mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'a1', doctor_id: 'd', mode: 'LIMITED', capabilities: [] }, grantor: { actor_role: 'DOCTOR', actor_id: 'd', lifecycle_state: 'ACTIVE' } }); return work({ actor, client }); } };
  registerClinicDayRoutes(scope, { auth, cookieToken: () => 't' });
  return { routes, queries, call: (k, body) => routes[k]({ headers: {}, body }) };
}
const status = p => p.then(() => 200, e => e.statusCode ?? 500);
test('Doctor opens, reads and closes a day', async () => {
  const h = harness('Doctor');
  assert.deepEqual(await h.call('GET /clinic-days/current'), { status: 'NONE' });
  const day = await h.call('POST /clinic-days/open', { workingDate: '2026-11-25' });
  assert.equal(day.status, 'OPEN');
  const closed = await h.call('POST /clinic-days/close', { clinicDayId: day.id });
  assert.equal(closed.status, 'CLOSED'); assert.equal(closed.closedBy, 'Doctor');
});
test('opening while a day is open is a conflict', async () => {
  const h = harness('Doctor', { current: { clinic_day_id: 'CD-2026-11-24-abcd', working_date: '2026-11-24', status: 'OPEN', lifecycle: 'WORKING', counter: 0, opened_at: new Date(0) } });
  assert.equal(await status(h.call('POST /clinic-days/open', { workingDate: '2026-11-25' })), 409);
});
test('closing a missing or already closed day is a conflict; bad input is 400', async () => {
  const h = harness('Doctor', { close: null });
  assert.equal(await status(h.call('POST /clinic-days/close', { clinicDayId: 'CD-2026-11-25-abcd' })), 409);
  assert.equal(await status(h.call('POST /clinic-days/close', { clinicDayId: 'x' })), 400);
  assert.equal(await status(h.call('POST /clinic-days/open', { workingDate: '2026-02-31' })), 400);
  assert.equal(await status(h.call('POST /clinic-days/open', { workingDate: '2026-11-25', extra: 1 })), 400);
});
test('Nurse is denied read, open and close and nothing reaches the database', async () => {
  const h = harness('Nurse');
  assert.equal(await status(h.call('GET /clinic-days/current')), 403);
  assert.equal(await status(h.call('POST /clinic-days/open', { workingDate: '2026-11-25' })), 403);
  assert.equal(await status(h.call('POST /clinic-days/close', { clinicDayId: 'CD-2026-11-25-abcd' })), 403);
  assert.equal(h.queries.length, 0);
});
