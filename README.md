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

- Full suite `npm run test:all`: **462 pass / 0 fail**, run on **Node 24.22.3** (also `tsc --noEmit` and `npm run build` clean).
- On Node 22 one test (patient registration) fails because Node 22 has no `navigator.locks`. Use Node 24.5 or newer.
- Not tested: Termux on the Infinix, Android browser, Web Locks over plain HTTP, a real database.

## Run on Termux (demo mode)

See `TERMUX.md`.
