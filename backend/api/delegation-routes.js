'use strict';
// Doctor-only control of the Nurse's delegated capabilities. Explicit per capability, no defaults.
// Only an authenticated Doctor session can reach these operations (they are not Nurse capabilities),
// so a Nurse cannot grant anything to itself. No grant is ever made by the system or the assistant.
// Effect is immediate: authorization re-reads the delegation row (FOR SHARE) on every request, and
// revoking does not end the Nurse's session. Mode must be LIMITED; a FULL delegation is never edited here.
const { AuthError } = require('../auth/errors');
const { CAPABILITIES } = require('../auth/authorization');
const { randomInt } = require('node:crypto');
const { createVerifier } = require('../auth/password-verifier');

// Stage B: how many Nurse accounts this clinic may have. One constant; the 'add nurse' step (B3) will enforce it too.
const MAX_NURSES = 2;
function shape(body, keys) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== keys.length || keys.some(k => !(k in body))) throw new AuthError(400);
  if (!CAPABILITIES.includes(body.capability) || !Number.isInteger(body.expectedVersion) || body.expectedVersion < 1) throw new AuthError(400);
}
async function ownDelegation(client, doctorId, lock) {
  const rows = (await client.query(`SELECT nurse_id, mode, capabilities, version FROM vip_auth.delegations WHERE doctor_id = $1${lock ? ' FOR UPDATE' : ''}`, [doctorId])).rows;
  if (rows.length !== 1) throw new AuthError(409);
  return rows[0];
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function nurseParam(request) { const id = request.params && request.params.nurseId; if (typeof id !== 'string' || !UUID.test(id)) throw new AuthError(400); return id; }
// Stage B2: the same delegation row, but for one named Nurse of this Doctor (doctor_id AND nurse_id must both match).
async function delegationOf(client, doctorId, nurseId, lock) {
  const rows = (await client.query(`SELECT nurse_id, mode, capabilities, version FROM vip_auth.delegations WHERE doctor_id = $1 AND nurse_id = $2${lock ? ' FOR UPDATE' : ''}`, [doctorId, nurseId])).rows;
  if (rows.length !== 1) throw new AuthError(404);
  return rows[0];
}
const view = r => ({ mode: r.mode, capabilities: [...r.capabilities].sort(), version: r.version });
// Stage B3: password the server generates for a new Nurse. No look-alike characters (0/O, 1/l/I), 14 characters. Shown to the Doctor once; only the scrypt verifier is stored.
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
function generatePassword() { let out = ''; for (let i = 0; i < 14; i++) out += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]; return out; }
function registerDelegationRoutes(scope, { auth, cookieToken, verifier = createVerifier, makePassword = generatePassword }) {
  const token = r => cookieToken(r.headers.cookie), csrf = r => r.headers['x-csrf-token'];
  scope.get('/delegations/nurse', async request => auth.withAuthorized(token(request), 'DELEGATION_READ', undefined,
    async ({ actor, client }) => view(await ownDelegation(client, actor.actorIdentityReference, false))));
  // Stage A1, read only: the one Nurse this Doctor delegates to (login label and state). No password data is ever selected.
  scope.get('/staff/nurse', async request => auth.withAuthorized(token(request), 'STAFF_READ', undefined, async ({ actor, client }) => {
    const rows = (await client.query(`SELECT c.login_label, a.lifecycle_state, c.enabled FROM vip_auth.delegations d JOIN public.actors a ON a.actor_id = d.nurse_id JOIN vip_auth.credentials c ON c.actor_id = d.nurse_id WHERE d.doctor_id = $1`, [actor.actorIdentityReference])).rows;
    if (rows.length !== 1) throw new AuthError(409);
    return { loginLabel: String(rows[0].login_label), lifecycle: rows[0].lifecycle_state, signInEnabled: rows[0].enabled === true };
  }));
  // Stage B1, read only: every Nurse this Doctor delegates to. No password data is ever selected.
  scope.get('/staff/nurses', async request => auth.withAuthorized(token(request), 'STAFF_READ', undefined, async ({ actor, client }) => {
    const rows = (await client.query(`SELECT d.nurse_id, c.login_label, a.lifecycle_state, c.enabled FROM vip_auth.delegations d JOIN public.actors a ON a.actor_id = d.nurse_id JOIN vip_auth.credentials c ON c.actor_id = d.nurse_id WHERE d.doctor_id = $1 ORDER BY c.login_label`, [actor.actorIdentityReference])).rows;
    return { nurses: rows.map(r => ({ nurseId: String(r.nurse_id), loginLabel: String(r.login_label), lifecycle: r.lifecycle_state, signInEnabled: r.enabled === true })), limit: MAX_NURSES };
  }));
  // Stage B3: the Doctor adds a Nurse. The only route that writes to actors, credentials and delegations together, in the one auth transaction (all or nothing).
  // The server generates the password and returns it once in this reply; nothing but the scrypt verifier is stored or logged. New delegation: LIMITED, no capabilities.
  scope.post('/staff/nurses', { bodyLimit: 256 }, async request => {
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.loginLabel !== 'string' || !/^[A-Za-z0-9/_-]{3,64}$/.test(body.loginLabel)) throw new AuthError(400);
    const loginLabel = body.loginLabel.toUpperCase();
    const password = makePassword(); const verifierText = await verifier(password);
    return auth.withAuthorized(token(request), 'STAFF_NURSE_CREATE', csrf(request), async ({ actor, client }) => {
      const doctorId = actor.actorIdentityReference;
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['staff-nurses:' + doctorId]);
      const count = (await client.query('SELECT count(*)::int AS n FROM vip_auth.delegations WHERE doctor_id = $1', [doctorId])).rows[0].n;
      if (count >= MAX_NURSES) throw new AuthError(409);
      const taken = (await client.query('SELECT 1 FROM vip_auth.credentials WHERE login_label = $1', [loginLabel])).rows;
      if (taken.length) throw new AuthError(409);
      const nurseId = (await client.query("INSERT INTO public.actors(actor_role, lifecycle_state) VALUES ('NURSE','ACTIVE') RETURNING actor_id")).rows[0].actor_id;
      await client.query('INSERT INTO vip_auth.credentials(actor_id, login_label, verifier, version, enabled) VALUES ($1,$2,$3,1,true)', [nurseId, loginLabel, verifierText]);
      await client.query("INSERT INTO vip_auth.delegations(nurse_id, doctor_id, mode, capabilities, version) VALUES ($1,$2,'LIMITED',ARRAY[]::text[],1)", [nurseId, doctorId]);
      return { nurseId: String(nurseId), loginLabel, lifecycle: 'ACTIVE', signInEnabled: true, password };
    });
  });
  // Stage A2: the Doctor turns the Nurse's sign-in on or off. Only credentials.enabled changes (nothing else, no password data, no actor state).
  // While off, every Nurse request fails 401 at session validation, including sessions already open; turning it back on restores them.
  scope.post('/staff/nurse/sign-in', { bodyLimit: 128 }, async request => {
    const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.enabled !== 'boolean') throw new AuthError(400);
    return auth.withAuthorized(token(request), 'STAFF_NURSE_SIGNIN', csrf(request), async ({ actor, client }) => {
      const rows = (await client.query(`SELECT c.actor_id, c.login_label, a.lifecycle_state, c.enabled FROM vip_auth.delegations d JOIN public.actors a ON a.actor_id = d.nurse_id JOIN vip_auth.credentials c ON c.actor_id = d.nurse_id WHERE d.doctor_id = $1 FOR UPDATE OF c`, [actor.actorIdentityReference])).rows;
      if (rows.length !== 1) throw new AuthError(409);
      let enabled = rows[0].enabled === true;
      if (enabled !== body.enabled) {
        const up = (await client.query('UPDATE vip_auth.credentials SET enabled = $1, updated_at = CURRENT_TIMESTAMP WHERE actor_id = $2 RETURNING enabled', [body.enabled, rows[0].actor_id])).rows;
        if (up.length !== 1) throw new AuthError(409);
        enabled = up[0].enabled === true;
      }
      return { loginLabel: String(rows[0].login_label), lifecycle: rows[0].lifecycle_state, signInEnabled: enabled };
    });
  });
  // Stage B2: per-Nurse reads and changes. The Nurse is named in the path and must belong to this Doctor; nothing is created or deleted.
  scope.get('/delegations/nurses/:nurseId', async request => { const nurseId = nurseParam(request); return auth.withAuthorized(token(request), 'DELEGATION_READ', undefined,
    async ({ actor, client }) => view(await delegationOf(client, actor.actorIdentityReference, nurseId, false))); });
  scope.post('/staff/nurses/:nurseId/sign-in', { bodyLimit: 128 }, async request => {
    const nurseId = nurseParam(request); const body = request.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || typeof body.enabled !== 'boolean') throw new AuthError(400);
    return auth.withAuthorized(token(request), 'STAFF_NURSE_SIGNIN', csrf(request), async ({ actor, client }) => {
      const rows = (await client.query(`SELECT c.actor_id, c.login_label, a.lifecycle_state, c.enabled FROM vip_auth.delegations d JOIN public.actors a ON a.actor_id = d.nurse_id JOIN vip_auth.credentials c ON c.actor_id = d.nurse_id WHERE d.doctor_id = $1 AND d.nurse_id = $2 FOR UPDATE OF c`, [actor.actorIdentityReference, nurseId])).rows;
      if (rows.length !== 1) throw new AuthError(404);
      let enabled = rows[0].enabled === true;
      if (enabled !== body.enabled) {
        const up = (await client.query('UPDATE vip_auth.credentials SET enabled = $1, updated_at = CURRENT_TIMESTAMP WHERE actor_id = $2 RETURNING enabled', [body.enabled, rows[0].actor_id])).rows;
        if (up.length !== 1) throw new AuthError(409);
        enabled = up[0].enabled === true;
      }
      return { loginLabel: String(rows[0].login_label), lifecycle: rows[0].lifecycle_state, signInEnabled: enabled };
    });
  });
  for (const [path, operation, grant] of [['grant', 'DELEGATION_GRANT', true], ['revoke', 'DELEGATION_REVOKE', false]]) {
    scope.post('/delegations/nurses/:nurseId/' + path, { bodyLimit: 512 }, async request => {
      const nurseId = nurseParam(request);
      shape(request.body, ['capability', 'expectedVersion']);
      const { capability, expectedVersion } = request.body;
      return auth.withAuthorized(token(request), operation, csrf(request), async ({ actor, client }) => {
        const row = await delegationOf(client, actor.actorIdentityReference, nurseId, true);
        if (row.mode !== 'LIMITED' || row.version !== expectedVersion) throw new AuthError(409);
        const has = row.capabilities.includes(capability);
        if (has === grant) return view(row);
        const next = grant ? [...row.capabilities, capability] : row.capabilities.filter(c => c !== capability);
        const updated = (await client.query('UPDATE vip_auth.delegations SET capabilities = $1, version = version + 1 WHERE nurse_id = $2 AND doctor_id = $3 AND version = $4 RETURNING mode, capabilities, version',
          [next, row.nurse_id, actor.actorIdentityReference, expectedVersion])).rows[0];
        if (!updated) throw new AuthError(409);
        return view(updated);
      });
    });
  }
  for (const [path, operation, grant] of [['grant', 'DELEGATION_GRANT', true], ['revoke', 'DELEGATION_REVOKE', false]]) {
    scope.post('/delegations/nurse/' + path, { bodyLimit: 512 }, async request => {
      shape(request.body, ['capability', 'expectedVersion']);
      const { capability, expectedVersion } = request.body;
      return auth.withAuthorized(token(request), operation, csrf(request), async ({ actor, client }) => {
        const row = await ownDelegation(client, actor.actorIdentityReference, true);
        if (row.mode !== 'LIMITED' || row.version !== expectedVersion) throw new AuthError(409);
        const has = row.capabilities.includes(capability);
        if (has === grant) return view(row); // already in the requested state: no change, no version bump
        const next = grant ? [...row.capabilities, capability] : row.capabilities.filter(c => c !== capability);
        const updated = (await client.query('UPDATE vip_auth.delegations SET capabilities = $1, version = version + 1 WHERE nurse_id = $2 AND doctor_id = $3 AND version = $4 RETURNING mode, capabilities, version',
          [next, row.nurse_id, actor.actorIdentityReference, expectedVersion])).rows[0];
        if (!updated) throw new AuthError(409);
        return view(updated);
      });
    });
  }
}
module.exports = { registerDelegationRoutes, MAX_NURSES };
