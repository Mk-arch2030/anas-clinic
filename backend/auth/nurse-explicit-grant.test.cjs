'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { authorize, CAPABILITIES } = require('./authorization');
const nurse = { role: 'Nurse', lifecycle: 'ACTIVE', actorIdentityReference: 'n1' };
const doctor = { role: 'Doctor', lifecycle: 'ACTIVE', actorIdentityReference: 'd1' };
const ctx = (mode, capabilities) => ({ mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'n1', doctor_id: 'd1', mode, capabilities },
  grantor: { actor_role: 'DOCTOR', actor_id: 'd1', lifecycle_state: 'ACTIVE' } });
const denied = (a, op, c) => assert.throws(() => authorize(a, op, c), e => e.statusCode === 403);
test('seeded Nurse (LIMITED, no capabilities) is denied every capability', () => {
  for (const op of CAPABILITIES) denied(nurse, op, ctx('LIMITED', []));
});
test('a Doctor grant of one capability allows only that capability', () => {
  for (const op of CAPABILITIES) { authorize(nurse, 'ARRIVAL', ctx('LIMITED', ['ARRIVAL']));
    if (op !== 'ARRIVAL') denied(nurse, op, ctx('LIMITED', ['ARRIVAL'])); }
});
test('Nurse never reaches Doctor-only operations, even with every capability granted', () => {
  // Stage C3 moved PATIENT_REGISTER out of this list: it is now the eighth capability. The full intake route (with the past history) keeps its own name.
  for (const op of ['CLINIC_DAY_READ', 'CLINIC_DAY_OPEN', 'CLINIC_DAY_CLOSE', 'PATIENT_INTAKE_REGISTER', 'PATIENT_RETRIEVE', 'CASE_CREATE', 'CASE_RECEIPT_READ'])
    denied(nurse, op, ctx('LIMITED', [...CAPABILITIES]));
});
test('Doctor may use clinic day operations', () => {
  for (const op of ['CLINIC_DAY_READ', 'CLINIC_DAY_OPEN', 'CLINIC_DAY_CLOSE']) authorize(doctor, op, { mode: 'DOCTOR_NURSE' });
});
test('OPERATIONAL_VIEW is explicit only: FULL delegation without the named capability is refused; the explicit grant opens it; Doctor needs none', () => {
  const { authorize } = require('./authorization');
  const mk = (mode, capabilities) => ({ mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'n1', doctor_id: 'd1', mode, capabilities }, grantor: { actor_role: 'DOCTOR', actor_id: 'd1', lifecycle_state: 'ACTIVE' } });
  const nurse = { role: 'Nurse', lifecycle: 'ACTIVE', actorIdentityReference: 'n1' };
  assert.throws(() => authorize(nurse, 'OPERATIONAL_VIEW', mk('FULL', ['ARRIVAL', 'VISIT_START'])), e => e.statusCode === 403);
  assert.throws(() => authorize(nurse, 'OPERATIONAL_VIEW', mk('LIMITED', ['ARRIVAL'])), e => e.statusCode === 403);
  assert.doesNotThrow(() => authorize(nurse, 'OPERATIONAL_VIEW', mk('LIMITED', ['OPERATIONAL_VIEW'])));
  assert.doesNotThrow(() => authorize(nurse, 'OPERATIONAL_VIEW', mk('FULL', ['OPERATIONAL_VIEW'])));
  assert.doesNotThrow(() => authorize({ role: 'Doctor', lifecycle: 'ACTIVE', actorIdentityReference: 'd1' }, 'OPERATIONAL_VIEW', { mode: 'DOCTOR_NURSE' }));
});
