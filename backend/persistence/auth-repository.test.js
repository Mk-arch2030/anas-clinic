const test = require('node:test');
const assert = require('node:assert/strict');
const { AuthRepository } = require('./auth-repository');
const { AuthError } = require('../auth/errors');

function pool({ failCommit = false, failLock = false } = {}) {
  const queries = [];
  let released = 0;
  const client = { async query(sql, values) {
    queries.push({ sql, values });
    if ((failCommit && sql === 'COMMIT') || (failLock && sql.includes('pg_advisory'))) throw new Error('private postgres failure');
    return { rows: [] };
  }, release() { released++; } };
  return { pool: { connect: async () => client }, queries, released: () => released };
}

test('SQL transaction installs bounded timeouts and the cross-process lock only when serialized', async () => {
  const p = pool();
  const repository = new AuthRepository(p.pool);
  await repository.transaction(async tx => {
    assert.equal(p.queries.at(-1).sql, 'SELECT pg_advisory_xact_lock($1)');
    await tx.actor('synthetic-actor');
  }, { serialized: true });
  assert.equal(p.queries[0].sql, 'BEGIN');
  assert.equal(p.queries.at(-1).sql, 'COMMIT');
  assert.match(p.queries.find(q => q.sql.includes('FROM public.actors')).sql, /FOR SHARE/);
  assert.equal(p.released(), 1);
  assert.equal(repository.pending, 0);
});

test('a plain work transaction takes no process-wide lock, so screens do not queue behind each other', async () => {
  const p = pool();
  await new AuthRepository(p.pool).transaction(async tx => tx.actor('synthetic-actor'));
  assert.equal(p.queries.some(q => q.sql.includes('pg_advisory')), false);
  assert.equal(p.queries.at(-1).sql, 'COMMIT');
});

test('work, lock and commit failures roll back and release exactly once', async () => {
  for (const options of [{}, { failCommit: true }, { failLock: true }]) {
    const p = pool(options);
    const repository = new AuthRepository(p.pool);
    await assert.rejects(repository.transaction(async () => { if (!options.failCommit && !options.failLock) throw new Error('secret work failure'); }, { serialized: true }),
      error => error.statusCode === 503 && !error.message.includes('secret'));
    assert.equal(p.queries.at(-1).sql, 'ROLLBACK');
    assert.equal(p.released(), 1);
    assert.equal(repository.pending, 0);
  }
});

test('a connection killed while idle in its transaction fails the request instead of exiting the process', async () => {
  const queries = [];
  const released = [];
  let onError = null;
  const client = {
    on(event, handler) { if (event === 'error') onError = handler; },
    removeListener() {},
    async query(sql) {
      queries.push(sql);
      if (sql.includes('FROM public.actors')) {
        // Postgres: FATAL 25P03, terminating connection due to idle-in-transaction timeout.
        onError(Object.assign(new Error('terminating connection due to idle-in-transaction timeout'), { code: '25P03' }));
        throw Object.assign(new Error('Connection terminated unexpectedly'), { code: '57P01' });
      }
      return { rows: [] };
    },
    release(error) { released.push(error); }
  };
  const repository = new AuthRepository({ connect: async () => client });
  await assert.rejects(repository.transaction(tx => tx.actor('synthetic-actor')), error => error.statusCode === 503);
  assert.equal(queries.includes('COMMIT'), false);
  assert.equal(queries.includes('ROLLBACK'), false);
  assert.equal(released.length, 1);
  assert.ok(released[0] instanceof Error, 'a dead client is destroyed, never returned to the pool');
  assert.equal(repository.pending, 0);
});

test('explicit auth denial retains its generic boundary and rolls back', async () => {
  const p = pool();
  await assert.rejects(new AuthRepository(p.pool).transaction(async () => { throw new AuthError(401); }), error => error.statusCode === 401);
  assert.equal(p.queries.at(-1).sql, 'ROLLBACK');
});

test('transaction capacity rejects before acquiring another pool client', async () => {
  const p = pool();
  const repository = new AuthRepository(p.pool);
  repository.pending = 64;
  await assert.rejects(repository.transaction(async () => assert.fail()), error => error.statusCode === 503);
  assert.equal(p.queries.length, 0);
});
