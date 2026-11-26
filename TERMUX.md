# Termux: clone, install, run (demo mode)

Node: the 468-test proof was run on Node 24.22.3 (cloud and on the Infinix). Termux's `nodejs-lts` package
was 24.18.0 when checked (termux-packages master). Use it. Avoid plain `nodejs`
(26.x there) and Node 22: untested, and 22 lacks `navigator.locks`.

```sh
pkg update && pkg upgrade -y
pkg install -y git nodejs-lts
node -v          # expect v24.x (24.5 or newer)

git clone <REPO-URL> anas-clinic     # public repo, no login needed
cd anas-clinic
npm ci           # installs from package-lock.json
npm run lint     # tsc, should print nothing
npm run build
npm run test:all # expect 468 pass / 0 fail (verified on the Infinix, 2026-11-26)
npm run dev      # demo mode, serves on port 3000 (see server.ts)
```

Open `http://localhost:3000` in the phone browser. Registration uses Web Locks,
which browsers only offer in a secure context. `localhost` counts as secure; a
LAN IP over plain http does not. Verified on the Infinix in Chrome on 2026-11-26 (`npm run dev` at localhost:3000).

If `npm ci` fails on a native package, copy the error to us. Do not set any
`SQL_*`, `DATABASE_URL`, `VIP_EXPECTED_DATABASE` or `VIP_TRUSTED_ORIGIN`.
