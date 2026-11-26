'use strict';
// Cloud Run entry for the isolated Studio copy. Explicit run: `node backend/studio-server.cjs`.
// Order is fixed and fail-closed: config -> pool -> database verification -> listen.
// It never bootstraps, migrates or seeds. Those are separate owner-run steps.
const { randomBytes } = require('node:crypto');
const { createPostgresPool } = require('./config/postgres');
const { AuthRepository } = require('./persistence/auth-repository');
const { createAuthService } = require('./auth/auth-service');
const { createVerifier } = require('./auth/password-verifier');
const { loadStudioConfig, buildStudioRuntime, listenStudioRuntime } = require('./api/studio-runtime.cjs');

async function main(env = process.env) {
  const config = loadStudioConfig(env);
  const pool = createPostgresPool();
  try {
    const dummyVerifier = await createVerifier(randomBytes(32).toString('base64url'));
    const auth = createAuthService({ store: new AuthRepository(pool), dummyVerifier });
    const app = await buildStudioRuntime({ pool, auth, config });
    await listenStudioRuntime(app, config, 'VIP_STUDIO_LISTEN');
    return app;
  } catch (error) {
    await pool.end().catch(() => {});
    throw error;
  }
}

if (require.main === module) {
  // Log only a fixed message: errors can carry connection strings.
  main().catch(() => { process.stderr.write('Studio runtime failed closed.\n'); process.exit(1); });
}
module.exports = { main };
