const test = require('node:test');
const assert = require('node:assert/strict');
const { createPostgresPool } = require('./postgres');

test('the pool logs a dead connection instead of letting it exit the process', async () => {
  const prior = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://test@127.0.0.1:5432/never_connected';
  try {
    const pool = createPostgresPool();
    assert.equal(pool.listenerCount('error'), 1, 'an unhandled pool error would end the process');
    // Postgres killing an idle client arrives as a pool 'error'; it must be logged, not thrown.
    assert.doesNotThrow(() => pool.emit('error', Object.assign(new Error('terminating connection'), { code: '25P03' })));
    await pool.end();
  } finally {
    if (prior === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prior;
  }
});

test('the pool refuses to be created without a database URL', () => {
  const prior = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try { assert.throws(() => createPostgresPool(), /DATABASE_URL is required/); }
  finally { if (prior !== undefined) process.env.DATABASE_URL = prior; }
});
