'use strict';
// Stage C3: PATIENT_REGISTER is the eighth Nurse capability. It opens the basic POST /patients route only.
// The full intake route (basic data plus past history) keeps its own Doctor-only operation, so no delegation reaches it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { authorize, CAPABILITIES } = require('./authorization');
const nurse = { role: 'Nurse', lifecycle: 'ACTIVE', actorIdentityReference: 'n1' };
const doctor = { role: 'Doctor', lifecycle: 'ACTIVE', actorIdentityReference: 'd1' };
const ctx = (mode, capabilities) => ({ mode: 'DOCTOR_NURSE', delegation: { nurse_id: 'n1', doctor_id: 'd1', mode, capabilities },
  grantor: { actor_role: 'DOCTOR', actor_id: 'd1', lifecycle_state: 'ACTIVE' } });
const denied = (a, op, c) => assert.throws(() => authorize(a, op, c), e => e.statusCode === 403);

test('PATIENT_REGISTER is a capability and the only new one', () => {
  assert.ok(CAPABILITIES.includes('PATIENT_REGISTER'));
  assert.equal(CAPABILITIES.length, 8);
});

test('a Nurse without the grant cannot register a patient', () => {
  denied(nurse, 'PATIENT_REGISTER', ctx('LIMITED', ['ARRIVAL', 'PATIENT_DATA_RECORDING', 'OPERATIONAL_VIEW']));
  denied(nurse, 'PATIENT_REGISTER', ctx('LIMITED', []));
});

test('a Doctor grant of PATIENT_REGISTER opens registration and nothing else', () => {
  authorize(nurse, 'PATIENT_REGISTER', ctx('LIMITED', ['PATIENT_REGISTER']));
  denied(nurse, 'PATIENT_INTAKE_REGISTER', ctx('LIMITED', ['PATIENT_REGISTER']));
  denied(nurse, 'PATIENT_RETRIEVE', ctx('LIMITED', ['PATIENT_REGISTER']));
  denied(nurse, 'ARRIVAL', ctx('LIMITED', ['PATIENT_REGISTER']));
});

test('the past history stays Doctor-only: no delegation, not even every capability, reaches the intake route', () => {
  denied(nurse, 'PATIENT_INTAKE_REGISTER', ctx('LIMITED', [...CAPABILITIES]));
  denied(nurse, 'PATIENT_INTAKE_REGISTER', ctx('FULL', [...CAPABILITIES]));
  authorize(doctor, 'PATIENT_INTAKE_REGISTER', { mode: 'DOCTOR_NURSE' });
  authorize(doctor, 'PATIENT_REGISTER', { mode: 'DOCTOR_NURSE' });
});

test('FULL mode still implies nothing: the named capability is required', () => {
  denied(nurse, 'PATIENT_REGISTER', ctx('FULL', ['ARRIVAL', 'VISIT_START']));
  authorize(nurse, 'PATIENT_REGISTER', ctx('FULL', ['PATIENT_REGISTER']));
});
