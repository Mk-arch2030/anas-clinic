'use strict';

const { Actor } = require('../../domain/actor');
const { AuthError } = require('./errors');
// Stage C3: PATIENT_REGISTER is the eighth Nurse capability (Hamo, WhatsApp 2026-12-05: a new patient is registered from the counter with basic data only,
// the past history stays the Doctor's). It names the same operation as the basic POST /patients route, so a Nurse holding it reaches that route and nothing else:
// the full intake route (history) uses PATIENT_INTAKE_REGISTER, which stays Doctor-only.
const CAPABILITIES = Object.freeze(['ARRIVAL', 'PATIENT_DATA_RECORDING', 'EXIT', 'DOCTOR_NOTIFICATION', 'VISIT_START', 'OPERATIONAL_VIEW', 'PATIENT_PERSONAL_EDIT', 'PATIENT_REGISTER']);
// Never implied by FULL delegation: only an explicit Doctor grant of the named capability opens them.
// Every Nurse capability is explicit-only (Hamo, WhatsApp 2:44 PM: the Nurse's limits are what the Doctor determines, no automatic permissions; 3:47 PM: stays until withdrawn;
// 4:08 PM: arrival and visit start each need their own delegation). FULL mode therefore implies nothing by itself: the Doctor-selected capabilities are the only Nurse authority.
const EXPLICIT_ONLY = Object.freeze([...CAPABILITIES]);
// Read of one's OWN delegation only (any active signed-in actor). Grants nothing; the server still checks every real operation.
const SELF_OPERATIONS = Object.freeze(['SELF_CAPABILITIES_READ']);
const PATIENT_OPERATIONS = Object.freeze(['PATIENT_INTAKE_REGISTER', 'PATIENT_RETRIEVE']);
// Doctor-only by the user's decision: never in CAPABILITIES, so no Nurse delegation can reach them.
const DOCTOR_ONLY_OPERATIONS = Object.freeze(['PATIENT_INTAKE_REGISTER', 'CLINIC_DAY_READ', 'CLINIC_DAY_OPEN', 'CLINIC_DAY_CLOSE', 'VISIT_CANCEL', 'PATIENT_PERSONAL_EDIT_HISTORY_READ', 'DELEGATION_READ', 'STAFF_READ', 'STAFF_NURSE_SIGNIN', 'STAFF_NURSE_CREATE', 'DELEGATION_GRANT', 'DELEGATION_REVOKE', 'CASE_LIST_READ', 'ARRIVAL_PENDING_READ', 'ENCOUNTER_START', 'CONSULTATION_SAVE', 'CONSULTATION_REVISE', 'CONSULTATION_READ', 'PRESCRIPTION_SAVE_DRAFT', 'PRESCRIPTION_AUTHORIZE', 'PRESCRIPTION_NEW_VERSION', 'PRESCRIPTION_READ']);

function resolveActor(row) {
  if (!row || typeof row.actor_id !== 'string' || !row.actor_id || !['DOCTOR', 'NURSE'].includes(row.actor_role) || row.lifecycle_state !== 'ACTIVE') throw new AuthError(401);
  return new Actor({ actorIdentityReference: row.actor_id,
    role: row.actor_role === 'DOCTOR' ? 'Doctor' : 'Nurse', lifecycle: row.lifecycle_state });
}

function authorize(actor, operation, context) {
  if (![...CAPABILITIES, ...PATIENT_OPERATIONS, ...SELF_OPERATIONS, ...DOCTOR_ONLY_OPERATIONS, 'CASE_CREATE', 'CASE_RECEIPT_READ'].includes(operation)) throw new AuthError(403);
  if (actor.lifecycle !== 'ACTIVE') throw new AuthError(401);
  if (!['DOCTOR_ONLY', 'DOCTOR_NURSE'].includes(context?.mode)) throw new AuthError(403);
  if (SELF_OPERATIONS.includes(operation)) return;
  if (actor.role === 'Doctor') return;
  const d = context?.delegation;
  if (actor.role !== 'Nurse' || !CAPABILITIES.includes(operation) || context?.mode !== 'DOCTOR_NURSE' ||
      !d || d.nurse_id !== actor.actorIdentityReference || context.grantor?.actor_role !== 'DOCTOR' ||
      context.grantor?.actor_id !== d.doctor_id || context.grantor?.lifecycle_state !== 'ACTIVE' ||
      !['FULL', 'LIMITED'].includes(d.mode) || !Array.isArray(d.capabilities) ||
      new Set(d.capabilities).size !== d.capabilities.length || d.capabilities.some(c => !CAPABILITIES.includes(c)) ||
      ((d.mode === 'LIMITED' || EXPLICIT_ONLY.includes(operation)) && !d.capabilities.includes(operation))) throw new AuthError(403);
}

module.exports = { CAPABILITIES, resolveActor, authorize };
