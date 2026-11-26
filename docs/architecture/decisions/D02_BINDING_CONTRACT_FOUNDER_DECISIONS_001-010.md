# D02 — Binding Contract
## Founder Decision Record: 001–010

Project: ViP-Clinic
Authority: Founder Decisions
Status: APPROVED — 10/10
Scope: Doctor Confirmation / VisitIntent / Visit Binding

### D02-A — PER-VISIT DOCTOR CONFIRMATION SCOPE
Every Visit requires its own distinct, durable Doctor Confirmation
issued by an authenticated Doctor.
No Case-wide reusable confirmation.
Nurse cannot create or reuse another Visit's confirmation.
Confirmation may be issued and stored before Visit registration.

### D02-A1 — DOCTOR-ORIGINATED VISIT INTENT
The authenticated authorized Doctor creates the VisitIntent.
The system generates an independent intent_id.
The Confirmation is linked to that intended Visit identity.

### D02-A2 — ONE CONFIRMATION PER VISIT INTENT
One Confirmation only per VisitIntent.
No replacement or second Confirmation for the same Intent.
Corrections require a new VisitIntent.
Previous evidence remains historical.

### D02-A3 — PRE-CONFIRMATION EDITABILITY
Doctor may edit VisitIntent before Confirmation.
After Confirmation, Intent data becomes immutable.
Any correction requires a new Intent.

### D02-A4 — PRE-CONSUMPTION REVOCATION
Doctor may revoke a confirmed Intent before consumption.
Revocation permanently invalidates its Confirmation.
No reactivation or reuse.
Historical evidence must be retained.

### D02-A5 — NO AUTOMATIC EXPIRATION
Confirmation has no automatic time-based expiration.
It remains valid until consumption or explicit revocation.

### D02-A6 — ATOMIC SINGLE CONSUMPTION
Visit registration and Confirmation consumption occur
within one atomic transaction.
Only one successful consumption is permitted.
Failure rolls back both operations.
Concurrent attempts cannot consume the same Confirmation twice.

### D02-A7 — EXACT VISIT TYPE MATCH
Registered Visit Type must exactly match the Doctor-confirmed
Visit Type.
Mismatch is rejected.
No automatic mapping or Nurse override.

### D02-A8 — STRICT CASE IDENTITY MATCH
Confirmation, VisitIntent, and Visit must belong to
the exact same Case.
No cross-Case transfer.
Any identity mismatch is rejected.

### D02-A9 — DURABLE PRIOR AUTHORIZATION
No active Doctor session is required at Visit registration.
Doctor identity and authority must be established at issuance.
Durable evidence must remain verifiable.
Confirmation must remain unrevoked and unconsumed.

---

## GOVERNANCE AND IMPLEMENTATION BOUNDARY

These ten decisions establish the approved Founder-level
architecture for the D02 Binding Contract.

They do NOT authorize implementation, database migration,
schema changes, or runtime modifications by themselves.

Remaining contract questions must be decided separately
and appended in subsequent numbered decision records.

No approved decision may be silently rewritten.
Corrections require an explicit Founder-approved amendment.

Method:
Understand -> Design -> Define -> Contract -> Build -> Prove -> Extend

Quality Principle:
0 FAIL.
