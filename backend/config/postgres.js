const { Pool } = require('pg');

function createPostgresPool() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // Do not wait forever for a free connection: fail the request instead of hanging it.
    connectionTimeoutMillis: 5000,
  });

  // One dead connection must never take the clinic server down.
  // Postgres kills any session that sits idle inside a transaction past
  // idle_in_transaction_session_timeout, and a killed idle client emits 'error' on the pool.
  // With no listener that is an unhandled 'error' event and Node exits, taking every screen with it.
  // Log a fixed line (never the connection string) and let the pool drop the client.
  pool.on('error', error => {
    process.stderr.write('Postgres connection error: ' + (error && error.code ? error.code : 'unknown') + '\n');
  });

  return pool;
}

module.exports = { createPostgresPool };
