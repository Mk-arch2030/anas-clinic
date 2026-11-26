# INCREMENT-01-DOCTOR-CONFIRMATION-CONTRACT-V1

**Factory:** RobY_BoT_FactorY
**Product:** ViP Clinic
**Owner and final authority:** MOHAMED.K_ROBY
**Increment:** STAGE 9 / INCREMENT 01
**Document type:** Bounded Architecture Contract Proposal
**Status:** FOUNDER REVIEW REQUIRED — NOT FINAL APPROVAL
**Implementation authorization:** NONE
**Migration authorization:** NONE
**Database execution:** NOT AUTHORIZED

**Source branch:** main
**Source HEAD:** 355142f12b16a0cc75e1dbf3d9fe744bdd8b5855

---

# 1. PURPOSE

Define the authority, identity, scope, binding, lifecycle,
revocation, and consumption requirements for Doctor Confirmation
Evidence associated with the clinical Visit recording process.

This document establishes a bounded conceptual contract.

It does not authorize implementation, database changes,
schema migrations, API creation, or clinical release.

The objective is to establish verifiable Doctor authority
without allowing a Nurse to impersonate a Doctor or manufacture
clinical confirmation evidence.

# 2. AUTHORITY AND SOURCE HIERARCHY

The following sources must be preserved and reconciled:

1. Clinical Manuscript and explicit Founder decisions.
2. Existing approved contractual amendments.
3. CJ-01 authorization amendment.
4. CJ-02 Founder-approved policy decisions, only within their explicitly defined scope. CJ-02 D07-D09 described in Section 11 concern FirstRegistrationIntent and do not automatically govern the independent Doctor Confirmation scope.
5. Existing technical contracts and physical schema.
6. Engineering proposals and historical design checkpoints.

The consolidated CJ-02 document is a design reference.
Its proposed fields, locking protocol, transaction structure,
and API shapes are not automatically implementation authority.

No historical contract or approved decision may be silently
rewritten by this document.

# 3. CRITICAL AUTHORITY DISTINCTIONS

Three separate concepts must not be conflated.

## 3.1 Doctor Confirmation Evidence

A verifiable clinical decision or confirmation attributable
to an authenticated Doctor.

Its precise meaning and required scope are subject to
Founder determination.

A client-supplied Doctor UUID is never sufficient evidence
of Doctor authority.

## 3.2 FirstRegistrationIntent

A durable Doctor authorization decision for the creation
of a new clinical Case and its first Visit under the
CJ-02 Mode B workflow.

It is not automatically a per-Visit approval.

It must not silently authorize unrelated clinical actions.

Its approved lifecycle decisions D06-D09 remain preserved.

## 3.3 VISIT_START Authorization

Operational permission to execute Visit recording.

An active Doctor in an authorized clinic mode may perform
VISIT_START.

An active Nurse requires:

- DOCTOR_NURSE mode.
- Active Doctor grantor.
- Valid delegation.
- Explicit VISIT_START capability.
- Valid actor and current authenticated session.
- Current authority at the effective commit boundary.

VISIT_START does not independently establish clinical
confirmation or CASE_CREATE authority.

# 4. EXISTING POLICY AND UNRESOLVED CONFLICT

## 4.1 CJ-01 requirement

The CJ-01 controlled amendment states:

- Visit-type confirmation remains Doctor Only.
- Nurse recording additionally requires previously durable,
  validated Doctor confirmation.
- Authorization of VISIT_START does not establish that
  clinical prerequisite.
- The missing confirmation-evidence mechanism requires
  separate Founder review.

## 4.2 CJ-02 approved policy

CJ-02 D01 states:

A Nurse with active explicit VISIT_START delegation may
start a Visit after actual arrival, with no per-Visit
Doctor approval.

CJ-02 D06 separately requires a verifiable Doctor
Case-creation decision for a new Case.

## 4.3 Required reconciliation

The exact relationship between the CJ-01 confirmation
requirement and CJ-02 D01 must be explicitly resolved.

The following interpretations must not be assumed equivalent:

A. Doctor confirmation of Visit Type.

B. Doctor authorization to create a new clinical Case.

C. Doctor authorization for a Nurse to record an existing
   eligible Case Visit.

D. Operational VISIT_START delegation.

Founder decision is required to determine whether the
CJ-02 D01 policy supersedes the CJ-01 pre-Visit confirmation
requirement, and exactly which confirmation remains required.

Until resolved, no implementation may invent a new
per-Visit Doctor approval requirement or silently remove
an existing mandatory prerequisite.

# 5. EXISTING PHYSICAL SCHEMA

Migration 002 currently defines:

- visits.visit_id
- visits.case_id
- visits.clinic_day_id
- visits.recorded_by
- visits.recorded_at
- visits.arrival_confirmed
- visits.arrival_condition
- visits.current_complaint
- visits.visit_type
- visits.type_confirmed_by
- visits.encounter_status
- visits.protection_state
- visits.operation_id

The current Visit Type CHECK permits:

'Visit & Consultation'

The current type_confirmed_by column is a non-null
reference to public.actors(actor_id).

This physical reference does not independently prove
that a separate authenticated Doctor confirmation existed
before Visit creation.

Its exact semantics remain an explicit G05 decision.

No existing column meaning may be changed by assumption.

# 6. PROPOSED CONFIRMATION IDENTITY

If Founder approves an independent durable confirmation
record, the following are candidate identity elements:

- confirmation_id: unique durable confirmation identity.
- doctor_id: authenticated Doctor identity established
  by the server.
- case_id: target Case identity, if the confirmation
  concerns an existing Case.
- patient_id: patient identity where necessary for
  independent binding.
- visit_type: confirmed clinical Visit Type.
- intended_visit_ordinal: intended Visit sequence,
  if ordinal binding is approved.
- clinic_day_id: operational Day binding, if approved.
- created_at: server-generated timestamp.
- operation_id: stable creation operation identity.
- meaning_fingerprint: canonical representation of
  the authorized meaning.
- lifecycle: proposed state subject to Founder approval.

These are conceptual candidates, not approved columns.

No schema is authorized by listing them here.

# 7. BINDING SCOPE — FOUNDER DECISION REQUIRED

The confirmation must not be usable outside its approved
meaning and target.

The following binding dimensions require explicit decisions:

7.1 Patient binding
- Is confirmation bound to one Patient?
- Can it be reused for another Case belonging to that Patient?
- Cross-patient reuse must never be inferred.

7.2 Case binding
- Is confirmation bound to one existing Case?
- Is a Case reference mandatory?
- How does this interact with a new Case authorization?

7.3 Visit ordinal
- Is confirmation bound to the next intended Visit ordinal?
- Does continuation of an existing Case/Day Visit consume
  or require a new confirmation?

7.4 Clinic Day
- Is confirmation bound to a specific operational Day?
- Midnight must not independently expire or reassign
  an operational Clinic Day.

7.5 Visit Type
- Is confirmation a confirmation of the Visit Type itself?
- Can the same confirmation authorize more than one Visit?
- What happens if the requested type differs?

No broad or unlimited binding is authorized by default.

# 8. LIFETIME AND EXPIRY

No arbitrary time-based expiration is introduced.

The CJ-01 amendment explicitly states that no time-based
delegation expiry policy was introduced.

That delegation policy must not be confused with the
lifetime of Doctor confirmation evidence.

Founder must determine:

- Whether confirmation remains valid until consumed.
- Whether it is limited to a particular operational Day.
- Whether an explicit expiration policy is required.
- Whether a new Doctor decision is required after a
  material change in meaning or scope.

Server timestamps must be authoritative.

Client clocks must never determine clinical validity.

# 9. LIFECYCLE AND SINGLE CONSUMPTION

The following is a proposed lifecycle vocabulary:

PENDING
CONSUMED
REVOKED

These states are proposals, not final authorization.

Candidate invariants:

1. Confirmation evidence must not be fabricated by Nurse.
2. Confirmation must originate from authenticated Doctor
   authority.
3. An immutable confirmation must not be silently edited.
4. A consumed confirmation must not be consumed again.
5. A revoked confirmation cannot authorize a new operation.
6. Failed transactions must not create a false consumed fact.
7. A committed Visit and its applicable evidence must
   have a consistent durable relationship.
8. Repeated requests must not create duplicate clinical facts.

The exact relationship between confirmation consumption
and FirstRegistrationIntent consumption remains subject
to explicit reconciliation.

# 10. REVOCATION

Revocation must be an authenticated and attributable
operation.

Candidate rules:

- Only an appropriately authorized Doctor may revoke
  the Doctor confirmation they own, subject to the
  final ownership policy.
- Revocation must be durable.
- Historical evidence must remain preserved.
- Revocation must not erase an already committed Visit.
- A revoked confirmation must not authorize future
  consumption.
- Concurrent revocation and consumption must have
  one provable serialized outcome.

No browser-side revocation flag is authoritative.

The exact revocation ownership and transaction protocol
remain open for Founder approval and engineering proof.

# 11. DOCTOR TAKEOVER AND NURSE AUTHORITY

The existing CJ-02 approved decisions remain:

D07:
Nurse delegation revoked before effective registration
commit means Nurse registration is denied.

D08:
Doctor may complete registration using original authority
after Nurse delegation revocation, subject to the applicable
unrevoked Doctor intent and fresh prerequisites.

D09:
A revoked FirstRegistrationIntent cannot authorize Nurse
or Doctor completion.

These decisions apply to FirstRegistrationIntent.

They must not be automatically copied to an independent
Doctor Confirmation entity without resolving the relationship.

A Nurse must never gain CASE_CREATE through VISIT_START.

A Nurse must never supply a Doctor UUID as a substitute
for authenticated Doctor evidence.

# 12. ATOMICITY, IDEMPOTENCY AND RECOVERY

No implementation protocol is authorized here.

Any future implementation must preserve:

- One authoritative transaction owner.
- No nested independent commits.
- Durable evidence only for committed outcomes.
- Stable operation identity.
- Same operation and same meaning returns the original
  committed result.
- Same operation and changed meaning returns conflict.
- A consumed confirmation cannot authorize a duplicate.
- Receipt absence does not prove rollback.
- Unknown commit outcomes require recovery.
- Historical CASE_CREATE receipt semantics remain unchanged.

The CJ-02 proposed FIRST_REGISTRATION_COMMIT receipt
and recovery operation require their own compatible
contract and implementation authorization.

# 13. CONCURRENCY AND SECURITY

A future implementation must prove:

- Confirmation creation uses authenticated Doctor authority.
- Confirmation consumption revalidates its current state.
- Revocation and consumption coordinate through authoritative
  database records.
- Nurse delegation is rechecked at the effective commit
  boundary.
- Stale unlocked authorization reads cannot authorize writes.
- Concurrent consumption cannot produce duplicate Visits.
- Concurrent revocation and consumption have deterministic
  outcomes.
- Idempotency and receipt identities remain consistent.

Candidate locking and transaction isolation decisions
must be proven against actual repository code and disposable
PostgreSQL.

No specific lock mode or isolation level is approved
by this document.

# 14. EXPLICIT EXCLUSIONS

This Increment does not authorize:

- Visit endpoint implementation.
- FirstRegistrationIntent implementation.
- Case creation implementation.
- Visit persistence implementation.
- New PostgreSQL migration.
- Existing migration modification.
- Database writes.
- Automatic migration execution.
- Modification of type_confirmed_by.
- Nurse CASE_CREATE.
- Nurse unrestricted clinical history access.
- Nurse clinical-content amendment.
- Clinic Day lifecycle changes.
- Case lifecycle changes.
- Case completion expansion.
- Receipt schema modification.
- Browser UI implementation.
- Deployment or clinical release.

Other CJ-02 gates remain independent.

# 15. FOUNDER DECISION REGISTER

The following decisions must be resolved before a final
contract and narrow execution authorization.

D01 — Meaning:
Is Doctor Confirmation evidence specifically Visit Type
confirmation, or another independently defined clinical
decision?

D02 — CJ-01 / CJ-02 reconciliation:
Does CJ-02 D01 supersede the CJ-01 requirement for
previously durable Doctor confirmation for Nurse Visit
recording? If so, what exactly remains Doctor Only?

D03 — Entity separation:
Should Doctor Confirmation be independent of
FirstRegistrationIntent, or should the relevant evidence
be part of that intent?

D04 — Patient and Case binding:
Which identities must be bound?

D05 — Visit ordinal:
Is confirmation restricted to one intended Visit ordinal?

D06 — Clinic Day:
Is confirmation bound to one operational Clinic Day?

D07 — Lifetime:
Does it remain valid until consumed, or is an explicit
validity boundary required?

D08 — Revocation:
Who may revoke it, and at what lifecycle stages?

D09 — Consumption:
Which operation consumes it, and can an existing Case
Visit start proceed without it?

D10 — type_confirmed_by:
What precisely does this existing column represent?
Is it the actual authenticated Doctor confirmer, or a
historical actor reference with a different meaning?

No answer is presumed approved by this proposal.

# 16. ACCEPTANCE CRITERIA FOR CONTRACT CLOSURE

The contract cannot be finalized until:

1. All applicable Founder decisions are explicit.
2. CJ-01 and CJ-02 authority conflicts are reconciled.
3. Doctor Confirmation and FirstRegistrationIntent
   responsibilities are unambiguous.
4. Binding, lifetime and revocation are defined.
5. Consumption and duplicate protection are defined.
6. type_confirmed_by semantics are resolved.
7. Existing clinical history and authorization boundaries
   remain preserved.
8. All excluded CJ-02 gates remain explicitly separate.
9. A final contract review confirms no hidden
   implementation authority.

# 17. FUTURE PROOF REQUIREMENTS

After a separate execution authorization, applicable tests
must prove:

- Unauthorized actor cannot create Doctor confirmation.
- Nurse cannot manufacture Doctor confirmation.
- Invalid or mismatched binding is rejected.
- Revoked evidence cannot authorize a new operation.
- Single consumption is enforced.
- Concurrent consumption cannot duplicate a Visit.
- Revocation/consumption serialization is correct.
- Failed transactions do not leave false consumption.
- Replays return the original result.
- Changed meaning conflicts.
- Existing history remains immutable.
- Existing CASE_CREATE behavior remains preserved.
- Existing Nurse delegation boundaries remain preserved.

Full regression and repository integrity evidence
are mandatory after every authorized implementation
increment.

# 18. DOCUMENT STATUS

FOUNDER_POLICY_CJ02_D01_D09 = PRESERVED
CJ01_CONFIRMATION_REQUIREMENT = PRESERVED
CJ01_CJ02_RECONCILIATION = OPEN
DOCTOR_CONFIRMATION_CONTRACT = PROPOSED
FIRST_REGISTRATION_INTENT = SEPARATE EXISTING DESIGN CONCEPT
TYPE_CONFIRMED_BY_SEMANTICS = OPEN
BINDING_DECISIONS = OPEN
LIFETIME_DECISIONS = OPEN
REVOCATION_DECISIONS = OPEN
CONSUMPTION_DECISIONS = OPEN

IMPLEMENTATION_AUTHORIZATION = NONE
MIGRATION_AUTHORIZATION = NONE
DATABASE_EXECUTION = NOT AUTHORIZED
SOURCE_CODE_CHANGES = NOT AUTHORIZED
TEST_EXECUTION = NOT AUTHORIZED BY THIS DOCUMENT
MAIN_MERGE = NONE
DEPLOYMENT = NONE
CLINICAL_RELEASE = NONE

**MANUSCRIPT IS AUTHORITY.**
**CONTRACTS AUTHORIZE.**
**PROOF VALIDATES.**
**GIT PRESERVES.**
**MOHAMED.K_ROBY DECIDES.**

**ROBY_BOT FACTORY — 0 FAIL**


---

## FOUNDER DECISION RECONCILIATION ADDENDUM — 2026-11-22

**Reference:** FOUNDER_RECONCILIATION_2026_11_22

This addendum updates the decision-status interpretation of
this contract in light of subsequent explicit Founder approvals.
Historical proposal text is preserved; it is not silently
rewritten.

### 1. Binding and lifetime decisions

The following approved decisions must govern interpretation
of the corresponding proposed questions in Sections 7–9:

- D02-A1 and D02-A2: Doctor-originated VisitIntent and one
  distinct Confirmation per VisitIntent.
- D02-A7: exact Visit Type match; mismatch is rejected.
- D02-A8: strict Case identity match; Confirmation, intent,
  and Visit must belong to the same Case.
- D02-A5: no automatic time-based expiration.
- D02-A9: durable prior authorization remains valid after
  the issuing Doctor session ends, provided it remains
  unrevoked and unconsumed and issuance authority is proven.

No cross-Case or cross-Patient reuse is authorized.

**Clinic Day binding remains unresolved by this addendum.**
No operational Day binding or Day lifecycle rule is inferred
from the decisions listed above.

### 2. Revocation — D08 APPROVED & CLOSED

Revocation authority belongs exclusively to the authenticated
issuing Doctor.

Revocation:
- is allowed only before successful consumption;
- permanently invalidates the Confirmation;
- cannot be reversed or reactivated;
- preserves historical evidence.

The issuing Doctor's exclusive authority must not be confused
with revocation rules for FirstRegistrationIntent.

### 3. Consumption — D09 APPROVED & CLOSED

Consumption occurs only within the authorized Visit-recording
operation performed by a delegated Nurse.

Confirmation consumption and Visit creation must be one atomic
transaction. A successful Confirmation consumption cannot be
repeated. A failed Visit creation must roll back consumption.

D02-A6 remains preserved.

This is a binding architectural rule, not implementation
authorization or proof of a particular SQL, locking,
isolation, or recovery protocol.

### 4. Historical actor attribution — D10 APPROVED & CLOSED

`recorded_by` identifies the Actor who performed Visit
registration.

`type_confirmed_by` is a historical Actor-attribution
reference associated with confirmation/recording of the
Visit Type under the authority applicable at that time.

The column alone is not proof of medical authority,
authenticated Doctor confirmation, or independent
Doctor Confirmation evidence.

No retroactive change to historical meaning or records
is authorized.

### 5. FirstRegistrationIntent separation

CJ-02 decisions D07, D08, and D09 described in Section 11
belong to FirstRegistrationIntent.

They must not be automatically transferred to an independent
Doctor Confirmation entity. Similar decision numbers do not
establish identical scope or authority.

### 6. G05 and independent gates

G05 — Visit Type / Nurse VISIT_START reconciliation:
OPEN.

D10 resolves historical actor attribution only. It does not
resolve the remaining Visit Type authority conflict between
the applicable Visit Type contract and delegated VISIT_START.

Other CJ-02 gates remain independent and are not closed
by this addendum.

### 7. Updated status overlay

FOUNDER_POLICY_CJ01_CJ02_RECONCILIATION = PRESERVED
D08_REVOCATION = APPROVED & CLOSED
D09_CONSUMPTION = APPROVED & CLOSED
D10_ACTOR_ATTRIBUTION = APPROVED & CLOSED

G05 = OPEN
DOCTOR_CONFIRMATION_CONTRACT = NOT YET DECLARED FINAL
IMPLEMENTATION_AUTHORIZATION = NONE
MIGRATION_AUTHORIZATION = NONE
DATABASE_EXECUTION = NOT AUTHORIZED
SOURCE_CODE_CHANGES = NOT AUTHORIZED
TEST_EXECUTION = NOT AUTHORIZED BY THIS ADDENDUM
MAIN_MERGE = NONE
DEPLOYMENT = NONE
CLINICAL_RELEASE = NONE

This addendum does not authorize implementation, migration,
database writes, tests, merge, deployment, or clinical release.
