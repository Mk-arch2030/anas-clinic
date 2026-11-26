'use strict';
// OWNER-RUN ONLY, in the owner's own terminal. The assistant never runs this and never sees what is typed.
// Usage (owner's session):  DATABASE_URL=... VIP_EXPECTED_DATABASE=... node backend/persistence/studio-seed-cli.cjs
// Prompts: Doctor login label, Nurse login label, then each password twice with no echo.
// Output is one fixed line. Passwords and the connection string are never printed or logged.
const { TOKEN, seedStudioActors } = require('./studio-seed.cjs');

async function run({ env = process.env, ask, askSecret, isTTY, createPool, seed = seedStudioActors, out = s => process.stdout.write(s + '\n') } = {}) {
  if (!isTTY) { out('Refusing: run this from an interactive terminal.'); return 1; }
  if (!env.DATABASE_URL || !env.VIP_EXPECTED_DATABASE) { out('Refusing: DATABASE_URL and VIP_EXPECTED_DATABASE must be set in this terminal.'); return 1; }
  let pool;
  try {
    const doctorLabel = (await ask('Doctor login label: ')).trim();
    const nurseLabel = (await ask('Nurse login label: ')).trim();
    const dp = await askSecret('Doctor password: '), dp2 = await askSecret('Repeat Doctor password: ');
    const np = await askSecret('Nurse password: '), np2 = await askSecret('Repeat Nurse password: ');
    if (dp !== dp2 || np !== np2) { out('Refusing: a repeat did not match.'); return 1; }
    pool = await createPool(env.DATABASE_URL);
    await seed(pool, { token: TOKEN, expectedDatabase: env.VIP_EXPECTED_DATABASE, doctorLabel, nurseLabel, doctorPassword: dp, nursePassword: np });
    out('Seeded Doctor and Nurse sign-ins.');
    return 0;
  } catch { out('Seed refused or failed. Nothing printed about why on purpose; check the database name, bootstrap state and labels.'); return 1; }
  finally { if (pool && pool.end) await pool.end().catch(() => {}); }
}

function readline(question, secret) {
  const rl = require('node:readline');
  return new Promise(resolve => {
    const i = rl.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (secret) { i._writeToOutput = () => {}; process.stdout.write(question); }
    i.question(secret ? '' : question, answer => { i.close(); if (secret) process.stdout.write('\n'); resolve(answer); });
  });
}

if (require.main === module) {
  const { Pool } = require('pg');
  run({ ask: q => readline(q, false), askSecret: q => readline(q, true), isTTY: !!process.stdin.isTTY,
    createPool: url => new Pool({ connectionString: url, ssl: process.env.VIP_DB_SSL === 'off' ? false : { rejectUnauthorized: true }, max: 2 }) }).then(c => process.exit(c));
}
module.exports = { run };
