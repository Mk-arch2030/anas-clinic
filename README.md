# عيادة د. انس (Anas Clinic) - ViP-Clinic copy

Built on the ViP-Clinic baseline written by Hamo (MOHAMED.K_ROBY) and Shaqo.
The Manuscript and contracts in this repo stay the authority. The original
baseline README is kept as `README.VIP-BASELINE.md`.

## What this is, honestly

- The app runs in **demo mode**: the clinic UI with demo data kept in the browser. It is not connected to a database.
- A small adapter in `server.ts` can read Cloud SQL style `SQL_*` settings, but it only acts when `VIP_EXPECTED_DATABASE` and `VIP_TRUSTED_ORIGIN` are both set. If only some are set, the server refuses to start. Neither is set here.
- **No database is provisioned or connected.** Clinical routes stay inactive until the guards are grounded.
- Doctor and Nurse authority stay separate and fail closed on the server. The mapping from real accounts to Doctor/Nurse is not decided yet.
- Demo identity and demo credentials only. Not for real patients.
- `src/db/*`, `src/lib/firebase*`, `src/middleware/auth.ts` are files AI Studio generated. They are parked and unused. `firebase-applet-config.json` holds placeholders only.

## Tested

- Full suite `npm run test:all`: **473 pass / 0 fail** (Node 24.11.1, run in Instinct's cloud sandbox on 2026-11-29; static and unit tests only, no Cloud Run run). The historical test `src/services/clinic-authority-p37a.test.ts` is excluded by design (it has its own command, `npm run test:historical`).
- **Run by Hamo on his Infinix in Termux on 2026-11-26 at 11:32** (Node 24.22.3, git 2.56.1). That run was 468/468, before the later security commits (the Infinix has not run the 473 yet).
- `npm test` (the base set) runs 31 tests only, and they pass. It is not the full suite. Use `npm run test:all` for the full count.
- `npm run dev` served the demo at `http://localhost:3000` in Chrome on the same phone.
- On Node 22 one test (patient registration) fails because Node 22 has no `navigator.locks`. Use Node 24.5 or newer.
- Not tested: a real database. No database is provisioned or connected.

## Lineage of the test counts

| Count | Meaning |
| --- | --- |
| 360 | ViP-Clinic Stage 8 foundation (test-only login-session-recovery proof, production code unchanged). |
| 462 | Inherited ViP baseline, copied into this repo. |
| 468 | Anas Clinic: the 462 inherited tests plus the 6 new tests for the guarded SQL transport. |
| 471 | Security commit d1cfcb7: headers, per-client rate limit, emergency lockdown switch (off by default). |
| 473 | Rate-limit client source no longer trusts forged X-Forwarded-For entries (`VIP_PROXY_HOPS`, default 1), and the limiter no longer clears all counters when full. |

This repo continues the ViP line. It is a derivation, not a restart and not a replacement.
The count 468 was the Anas Clinic baseline: inherited tests stay, new ones are added.

## Run on Termux (demo mode)

See `TERMUX.md`.
