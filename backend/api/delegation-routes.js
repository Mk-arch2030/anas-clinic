'use strict';
// Doctor-only control of the Nurse's delegated capabilities. Explicit per capability, no defaults.
// Only an authenticated Doctor session can reach these operations (they are not Nurse capabilities),
// so a Nurse cannot grant anything to itself. No grant is ever made by the system or the assistant.
// Effect is immediate: authorization re-reads the delegation row (FOR SHARE) on every request, and
// revoking does not end the Nurse's session. Mode must be LIMITED; a FULL delegation is never edited here.
const { AuthError } = require('../auth/errors');
const { CAPABILITIES } = require('../auth/authorization');

function shape(body, keys) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== keys.length || keys.some(k => !(k in body))) throw new AuthError(400);
  if (!CAPABILITIES.includes(body.capability) || !Number.isInteger(body.expectedVersion) || body.expectedVersion < 1) throw new AuthError(400);
}
async function ownDelegation(client, doctorId, lock) {
  const rows = (await client.query(`SELECT nurse_id, mode, capabilities, version FROM vip_auth.delegations WHERE doctor_id = $1${lock ? ' FOR UPDATE' : ''}`, [doctorId])).rows;
  if (rows.length !== 1) throw new AuthError(409);
  return rows[0];
}
const view = r => ({ mode: r.mode, capabilities: [...r.capabilities].sort(), version: r.version });
function registerDelegationRoutes(scope, { auth, cookieToken }) {
  const token = r => cookieToken(r.headers.cookie), csrf = r => r.headers['x-csrf-token'];
  scope.get('/delegations/nurse', async request => auth.withAuthorized(token(request), 'DELEGATION_READ', undefined,
    async ({ actor, client }) => view(await ownDelegation(client, actor.actorIdentityReference, false))));
  // Stage A1, read only: the one Nurse this Doctor delegates to (login label and state). No password data is ever selected.
  scope.get('/staff/nurse', async request => auth.withAuthorized(token(request), 'STAFF_READ', undefined, async ({ actor, client }) => {
    const rows = (await client.query(`SELECT c.login_label, a.lifecycle_state, c.enabled FROM vip_auth.delegations d JOIN public.actors a ON a.actor_id = d.nurse_id JOIN vip_auth.credentials c ON c.actor_id = d.nurse_id WHERE d.doctor_id = $1`, [actor.actorIdentityReference])).rows;
    if (rows.length !== 1) throw new AuthError(409);
    return { loginLabel: String(rows[0].login_label), lifecycle: rows[0].lifecycle_state, signInEnabled: rows[0].enabled === true };
  }));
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
module.exports = { registerDelegationRoutes };
