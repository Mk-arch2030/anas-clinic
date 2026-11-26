'use strict';
// Doctor-only Clinic Day routes (user decision: only the Doctor opens or closes a day).
// Nurse sessions are rejected by authorization (these operations are not Nurse capabilities).
// Closing a day never completes cases or erases patients/visits (repo domain boundary).
const { AuthError } = require('../auth/errors');
const { ClinicDayRepository } = require('../persistence/clinic-day-repository');
const { openClinicDayService, closeClinicDayService, getCurrentClinicDayService } = require('../../application/services/manage-clinic-day');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^CD-\d{4}-\d{2}-\d{2}-[0-9a-f]{4}$/;
function exact(body, keys) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== keys.length || keys.some(k => typeof body[k] !== 'string')) throw new AuthError(400);
}
function registerClinicDayRoutes(scope, { auth, cookieToken }) {
  const token = r => cookieToken(r.headers.cookie), csrf = r => r.headers['x-csrf-token'];
  scope.get('/clinic-days/current', async request => auth.withAuthorized(token(request), 'CLINIC_DAY_READ', undefined, async ({ client }) =>
    (await getCurrentClinicDayService({ clinicDayRepository: new ClinicDayRepository(client), client })) ?? { status: 'NONE' }));
  scope.post('/clinic-days/open', { bodyLimit: 512 }, async request => {
    exact(request.body, ['workingDate']);
    const { workingDate } = request.body;
    if (!DATE.test(workingDate) || new Date(workingDate).toISOString().slice(0, 10) !== workingDate) throw new AuthError(400);
    return auth.withAuthorized(token(request), 'CLINIC_DAY_OPEN', csrf(request), async ({ actor, client }) => {
      const repo = new ClinicDayRepository(client);
      const current = await repo.getCurrentClinicDay(client);
      if (current && current.status === 'OPEN') throw new AuthError(409);
      try { return await openClinicDayService({ clinicDayRepository: repo, workingDate, actorRole: actor.role, client }); }
      catch (e) { throw e && e.code === '23505' ? new AuthError(409) : e; }
    });
  });
  scope.post('/clinic-days/close', { bodyLimit: 512 }, async request => {
    exact(request.body, ['clinicDayId']);
    if (!ID.test(request.body.clinicDayId)) throw new AuthError(400);
    return auth.withAuthorized(token(request), 'CLINIC_DAY_CLOSE', csrf(request), async ({ actor, client }) => {
      // Owner rule (Hamo, WhatsApp 6:23 PM): every Visit must end (Exit, or Doctor cancellation) before the Doctor closes the day. Blocking, not a warning.
      // The day row is locked FOR UPDATE, which waits for in-flight arrival/visit-start/exit/encounter-start transactions (they hold it FOR SHARE) in the same transaction as the close.
      const open = (await client.query(`SELECT clinic_day_id FROM public.clinic_days WHERE clinic_day_id=$1 AND status='OPEN' FOR UPDATE`, [request.body.clinicDayId])).rows[0];
      if (open) {
        const n = (await client.query(`SELECT count(*)::int AS n FROM vip_clinical.visits WHERE clinic_day_id=$1 AND encounter_status NOT IN ('EXITED','CANCELLED')`, [request.body.clinicDayId])).rows[0].n;
        if (n > 0) { const e = new AuthError(409); e.message = 'Visits not ended: ' + n; throw e; }
      }
      try { return await closeClinicDayService({ clinicDayRepository: new ClinicDayRepository(client), clinicDayId: request.body.clinicDayId, actorRole: actor.role, client }); }
      catch (e) { throw e && /not found or already closed/.test(e.message) ? new AuthError(409) : e; }
    });
  });
}
module.exports = { registerClinicDayRoutes };
