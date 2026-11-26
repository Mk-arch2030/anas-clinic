# INCREMENT-01 — FOUNDER DECISION REGISTER V1

**Factory:** RobY_BoT_FactorY
**Product:** ViP Clinic
**Owner and final authority:** MOHAMED.K_ROBY
**Stage:** STAGE 9 / INCREMENT 01
**Status:** PARTIALLY DECIDED — FOUNDER AUTHORITY
**Implementation authorization:** NONE

---

## D02 — CJ-01 / CJ-02 AUTHORITY RECONCILIATION

**Decision:** APPROVED BY FOUNDER

CJ-02 D01 DOES NOT CANCEL OR SUPERSEDE THE CJ-01
requirement for previously durable and validated Doctor
confirmation before a delegated Nurse records a Visit.

The Doctor's clinical decision and authority are foundational.

The Nurse's authority is delegated by the Doctor, remains
subordinate to that authority, and cannot nullify or remove
the applicable Doctor confirmation prerequisite.

The CJ-02 statement allowing a delegated Nurse to start
a Visit without a new per-Visit Doctor approval must be
interpreted consistently with the preserved CJ-01 requirement.

Therefore:

1. No new contemporaneous Doctor approval is automatically
   required for every Visit solely by this decision.
2. The applicable previously durable and validated Doctor
   confirmation remains a prerequisite for Nurse Visit
   recording under CJ-01.
3. VISIT_START delegation is operational authority; it does
   not replace Doctor confirmation.
4. Nurse delegation does not grant CASE_CREATE.
5. No confirmation meaning, entity structure, binding scope,
   lifetime, revocation, or consumption mechanism is approved
   by this decision.

**Authority result:**
DOCTOR DECISION = FOUNDATIONAL
NURSE DELEGATION = SUBORDINATE
CJ-01 CONFIRMATION PREREQUISITE = PRESERVED
CJ-02 D01 = INTERPRETED WITHOUT CANCELLING CJ-01

---

## Remaining Founder Decisions

The following remain OPEN:

- D01 — Exact meaning of Doctor Confirmation Evidence.
- D03 — Independent confirmation entity or relationship
  with FirstRegistrationIntent.
- D04 — Patient and Case binding.
- D05 — Visit ordinal binding.
- D06 — Clinic Day binding.
- D07 — Lifetime and validity boundary.
- D08 — Revocation authority and lifecycle.
- D09 — Consumption operation and existing Case Visit rules.
- D10 — Exact semantics of visits.type_confirmed_by.

No unanswered decision is presumed approved.

---

## Authorization Boundary

This Founder decision does NOT authorize:

- Source code changes.
- Database writes or schema changes.
- PostgreSQL migrations or migration execution.
- API or endpoint implementation.
- FirstRegistrationIntent implementation.
- Test changes or execution.
- Merge, deployment, or clinical release.

A separate narrow execution authorization is required
after the applicable contract decisions are completed.

**MANUSCRIPT IS AUTHORITY.**
**CONTRACTS AUTHORIZE.**
**PROOF VALIDATES.**
**GIT PRESERVES.**
**MOHAMED.K_ROBY DECIDES.**

**ROBY_BOT FACTORY — 0 FAIL**

---

## D01-A — RECEPTION / MEDICAL CONFIRMATION SEPARATION

**Decision:** APPROVED BY FOUNDER

The clinic operates with two distinct user authorities:

1. DOCTOR — highest medical authority while authenticated
   and logged in.
2. NURSE / DOCTOR ASSISTANT — operates under explicit
   Doctor delegation and remains subordinate to Doctor authority.

The Nurse's role is patient reception and preparation:

- Receive the patient.
- Record patient arrival/check-in.
- Enter preliminary information according to system
  instructions and authorized scope.
- Prepare the case for the examination room.
- Transfer the prepared case to the Doctor.

Nurse reception and preparation are NOT medical decisions.

The Nurse does not confirm Visit Type or issue medical
confirmation on behalf of the Doctor.

Medical confirmation remains a separate event issued
by the authenticated Doctor.

**Architectural consequences:**

- VISIT_START does not constitute medical confirmation.
- Nurse reception does not constitute Doctor confirmation.
- Doctor confirmation must retain authenticated Doctor
  attribution.
- CJ-01 Doctor confirmation requirement remains preserved.
- The Nurse cannot manufacture or substitute Doctor evidence.

**Still OPEN:**

- Whether reception is represented by a separate durable
  record or an initial state within the existing Visit.
- Exact relationship between reception and formal Visit.
- Exact clinical meaning and payload of Doctor confirmation.
- Binding, lifetime, revocation, and consumption rules.
- Physical schema and transaction design.

No implementation or migration is authorized by this decision.


---



---

## FOUNDER RECONCILIATION ADDENDUM — 2026-11-22

**Reference:** FOUNDER_RECONCILIATION_2026_11_22

This addendum records later explicit Founder decisions.
The preceding OPEN list is preserved as a historical decision
snapshot and must not be interpreted as the current status of
decisions subsequently approved below.

### Later Founder decisions

**D08 — EXCLUSIVE REVOCATION AUTHORITY**
- Only the authenticated issuing Doctor may revoke their
  Doctor Confirmation.
- Revocation is permitted only before successful consumption.
- Revocation is permanent; reactivation and reuse are prohibited.
- Historical evidence must remain preserved.

**D09 — EXCLUSIVE & ATOMIC CONSUMPTION AUTHORITY**
- Consumption occurs exclusively as part of an authorized
  Nurse Visit-recording operation.
- Confirmation consumption and Visit creation belong to one
  atomic transaction.
- A confirmation may be successfully consumed only once.
- Failure to create the Visit must roll back consumption.
- This does not grant the Nurse medical decision authority.

**D10 — HISTORICAL ACTOR ATTRIBUTION**
- `recorded_by` identifies the Actor who performed Visit
  registration.
- `type_confirmed_by` is a historical Actor-attribution
  reference associated with confirmation/recording of
  `visit_type` under the authority applicable at that time.
- This column alone does not prove medical authority,
  authenticated Doctor confirmation, or independent
  Doctor Confirmation evidence.
- No Doctor identity may be inferred from this column alone.
- Historical meaning and records must not be rewritten.
- G05 remains OPEN pending contractual reconciliation.

### Preserved D02 binding decisions

D02-A through D02-A9 remain preserved as previously approved.
In particular:
- D02-A2: one Confirmation per VisitIntent.
- D02-A4: pre-consumption revocation.
- D02-A5: no automatic time-based expiration.
- D02-A6: atomic single consumption.
- D02-A7: exact Visit Type match.
- D02-A8: strict Case identity match.
- D02-A9: durable prior authorization.

### Current decision-status overlay

D08 = APPROVED & CLOSED
D09 = APPROVED & CLOSED
D10 = APPROVED & CLOSED

G05 = OPEN
IMPLEMENTATION_AUTHORIZATION = NONE
MIGRATION_AUTHORIZATION = NONE
DATABASE_EXECUTION = NOT AUTHORIZED
SOURCE_CODE_CHANGES = NOT AUTHORIZED
TEST_EXECUTION = NOT AUTHORIZED BY THIS ADDENDUM
MERGE = NONE
DEPLOYMENT = NONE
CLINICAL_RELEASE = NONE

This addendum does not silently renumber or supersede
CJ-02 decisions concerning FirstRegistrationIntent.
