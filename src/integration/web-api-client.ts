import { parseIntakePatient, parseIntakeRegistration } from './patient-intake';
import { parsePatient, parseRegistration, record, UUID, type BasicPatient, type Registration } from './basic-patient';

export interface ServerSession {
  readonly actorIdentityReference: string; readonly role: 'Doctor' | 'Nurse'; readonly lifecycle: 'ACTIVE'; readonly csrf: string;
}
export type FailureKind = 'unauthorized' | 'forbidden' | 'not-found' | 'invalid' | 'throttled' | 'unavailable' | 'busy' | 'outcome-unknown' | 'conflict';
export class ApiFailure extends Error {
  constructor(public readonly status: number, public readonly kind: FailureKind, public readonly retryAfter?: number, public readonly unendedVisits?: number) {
    super(kind); this.name = 'ApiFailure';
  }
}
export interface ServerClinicDay {
  readonly id: string; readonly workingDate: string; readonly status: 'OPEN' | 'CLOSED';
  readonly lifecycle: 'WORKING' | 'CONCLUDED'; readonly counter: number; readonly openedAt: string; readonly closedAt?: string;
}
const DAY_ID = /^CD-\d{4}-\d{2}-\d{2}-[0-9a-f]{4}$/;
export function parseClinicDay(value: unknown): ServerClinicDay | null {
  const row = record(value);
  if (row.status === 'NONE' && Object.keys(row).length === 1) return null;
  if (typeof row.id !== 'string' || !DAY_ID.test(row.id) || typeof row.workingDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.workingDate) ||
      !['OPEN','CLOSED'].includes(String(row.status)) || !['WORKING','CONCLUDED'].includes(String(row.lifecycle)) ||
      !Number.isInteger(row.counter) || typeof row.openedAt !== 'string' || (row.closedAt !== undefined && typeof row.closedAt !== 'string')) throw new Error('Invalid response');
  return Object.freeze({ id: row.id, workingDate: row.workingDate, status: row.status as 'OPEN' | 'CLOSED', lifecycle: row.lifecycle as 'WORKING' | 'CONCLUDED',
    counter: row.counter as number, openedAt: row.openedAt, ...(row.closedAt ? { closedAt: row.closedAt as string } : {}) });
}
export const NURSE_CAPABILITIES = ['ARRIVAL','PATIENT_DATA_RECORDING','EXIT','DOCTOR_NOTIFICATION','VISIT_START','OPERATIONAL_VIEW','PATIENT_PERSONAL_EDIT','PATIENT_REGISTER'] as const;
export type NurseCapability = typeof NURSE_CAPABILITIES[number];
export interface NurseDelegation { readonly mode: 'LIMITED' | 'FULL'; readonly capabilities: readonly NurseCapability[]; readonly version: number }
export function parseDelegation(value: unknown): NurseDelegation {
  const row = record(value);
  if (Object.keys(row).length !== 3 || !['LIMITED','FULL'].includes(String(row.mode)) || !Array.isArray(row.capabilities) ||
      row.capabilities.some(c => !(NURSE_CAPABILITIES as readonly unknown[]).includes(c)) || new Set(row.capabilities).size !== row.capabilities.length ||
      !Number.isInteger(row.version) || (row.version as number) < 1) throw new Error('Invalid response');
  return Object.freeze({ mode: row.mode as 'LIMITED' | 'FULL', capabilities: Object.freeze([...row.capabilities]) as readonly NurseCapability[], version: row.version as number });
}
export interface StaffNurse { readonly loginLabel: string; readonly lifecycle: 'ACTIVE' | 'DEACTIVATED'; readonly signInEnabled: boolean }
export function parseStaffNurse(value: unknown): StaffNurse {
  const row = record(value);
  if (Object.keys(row).length !== 3 || typeof row.loginLabel !== 'string' || row.loginLabel.length < 1 || row.loginLabel.length > 80 ||
      !['ACTIVE','DEACTIVATED'].includes(String(row.lifecycle)) || typeof row.signInEnabled !== 'boolean') throw new Error('Invalid response');
  return Object.freeze({ loginLabel: row.loginLabel, lifecycle: row.lifecycle as 'ACTIVE' | 'DEACTIVATED', signInEnabled: row.signInEnabled });
}
export interface CreatedNurse extends StaffNurseEntry { readonly password: string }
export function parseCreatedNurse(value: unknown): CreatedNurse {
  const e = record(value);
  if (Object.keys(e).length !== 5 || typeof e.nurseId !== 'string' || !/^[0-9a-f-]{36}$/i.test(e.nurseId) || typeof e.loginLabel !== 'string' || !/^[A-Z0-9/_-]{3,64}$/.test(e.loginLabel) ||
      e.lifecycle !== 'ACTIVE' || typeof e.signInEnabled !== 'boolean' || typeof e.password !== 'string' || e.password.length < 6 || e.password.length > 128) throw new Error('Invalid response');
  return Object.freeze({ nurseId: e.nurseId, loginLabel: e.loginLabel, lifecycle: 'ACTIVE', signInEnabled: e.signInEnabled, password: e.password });
}
const NURSE_ID = /^[0-9a-f-]{36}$/i;
export interface StaffNurseEntry extends StaffNurse { readonly nurseId: string }
export interface StaffNurses { readonly nurses: readonly StaffNurseEntry[]; readonly limit: number }
export function parseStaffNurses(value: unknown): StaffNurses {
  const row = record(value);
  if (Object.keys(row).length !== 2 || !Array.isArray(row.nurses) || row.nurses.length > 20 || !Number.isInteger(row.limit) || (row.limit as number) < 1 || (row.limit as number) > 20) throw new Error('Invalid response');
  const nurses = row.nurses.map(n => {
    const e = record(n);
    if (Object.keys(e).length !== 4 || typeof e.nurseId !== 'string' || !/^[0-9a-f-]{36}$/i.test(e.nurseId) || typeof e.loginLabel !== 'string' || e.loginLabel.length < 1 || e.loginLabel.length > 80 ||
        !['ACTIVE','DEACTIVATED'].includes(String(e.lifecycle)) || typeof e.signInEnabled !== 'boolean') throw new Error('Invalid response');
    return Object.freeze({ nurseId: e.nurseId, loginLabel: e.loginLabel, lifecycle: e.lifecycle as 'ACTIVE' | 'DEACTIVATED', signInEnabled: e.signInEnabled });
  });
  return Object.freeze({ nurses: Object.freeze(nurses), limit: row.limit as number });
}
export interface PatientSearch { readonly patients: readonly BasicPatient[]; readonly hasMore: boolean }
export interface WebApi {
  retrieveIntake?(patientId: string, signal?: AbortSignal): Promise<BasicPatient>;
  search?(mode: 'cpn' | 'name', value: string, signal?: AbortSignal): Promise<PatientSearch>;
  session(signal?: AbortSignal): Promise<ServerSession>;
  login(loginLabel: string, password: string, signal?: AbortSignal): Promise<void>;
  logout(csrf: string, signal?: AbortSignal): Promise<void>;
  retrieve(patientId: string, signal?: AbortSignal): Promise<BasicPatient>;
  nurseDelegation?(signal?: AbortSignal): Promise<NurseDelegation>;
  staffNurse?(signal?: AbortSignal): Promise<StaffNurse>;
  staffNurses?(signal?: AbortSignal): Promise<StaffNurses>;
  setNurseSignIn?(enabled: boolean, csrf: string, signal?: AbortSignal): Promise<StaffNurse>;
  createNurse?(loginLabel: string, csrf: string, signal?: AbortSignal): Promise<CreatedNurse>;
  setNurseSignInFor?(nurseId: string, enabled: boolean, csrf: string, signal?: AbortSignal): Promise<StaffNurse>;
  nurseDelegationFor?(nurseId: string, signal?: AbortSignal): Promise<NurseDelegation>;
  changeNurseGrantFor?(nurseId: string, action: 'grant' | 'revoke', capability: NurseCapability, expectedVersion: number, csrf: string, signal?: AbortSignal): Promise<NurseDelegation>;
  changeNurseGrant?(action: 'grant' | 'revoke', capability: NurseCapability, expectedVersion: number, csrf: string, signal?: AbortSignal): Promise<NurseDelegation>;
  clinicDay?(signal?: AbortSignal): Promise<ServerClinicDay | null>;
  openClinicDay?(workingDate: string, csrf: string, signal?: AbortSignal): Promise<ServerClinicDay | null>;
  closeClinicDay?(clinicDayId: string, csrf: string, signal?: AbortSignal): Promise<ServerClinicDay | null>;
  register(input: Registration, csrf: string, signal?: AbortSignal): Promise<BasicPatient>;
}
export const TEST_ORIGIN = 'https://127.0.0.1:3443';
// Studio/Cloud Run hosting: the server stamps the exact https origin it trusts into index.html.
// Present and equal to the page origin -> protected. Present but different -> explicit failure, never silent demo.
function configuredOrigin(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const value = document.querySelector('meta[name="vip-connected-origin"]')?.getAttribute('content');
  return value ? value : undefined;
}
export type ConnectedMode = 'protected' | 'demo' | 'misconfigured';
export function connectedMode(origin: string): ConnectedMode {
  if (origin === TEST_ORIGIN) return 'protected';
  const configured = configuredOrigin();
  if (configured === undefined) return 'demo';
  return configured === origin && /^https:\/\/[^/]+$/.test(origin) ? 'protected' : 'misconfigured';
}
export function isProtectedOrigin(origin: string): boolean { return connectedMode(origin) === 'protected'; }
function parseSession(value: unknown): ServerSession {
  const row = record(value);
  if (Object.keys(row).length !== 4 || Object.keys(row).some(key => !['actorIdentityReference','role','lifecycle','csrf'].includes(key)) ||
      typeof row.actorIdentityReference !== 'string' || !UUID.test(row.actorIdentityReference) ||
      !['Doctor','Nurse'].includes(String(row.role)) || row.lifecycle !== 'ACTIVE' ||
      typeof row.csrf !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(row.csrf)) throw new Error('Invalid response');
  return Object.freeze(row) as unknown as ServerSession;
}
export function createWebApi({ origin, fetcher = globalThis.fetch }: { origin: string; fetcher?: typeof fetch }): WebApi {
  // Fixed origin and paths: neither a query string nor browser storage configures this boundary.
  function transport() {
    if (!isProtectedOrigin(origin) || typeof fetcher !== 'function') throw new ApiFailure(0, 'unavailable');
  }
  async function request(path: string, method: 'GET' | 'POST', expected: number, body?: unknown, csrf?: string, signal?: AbortSignal): Promise<unknown> {
    transport();
    if (csrf !== undefined && !/^[A-Za-z0-9_-]{43}$/.test(csrf)) throw new ApiFailure(400, 'invalid');
    let response: Response;
    try {
      response = await fetcher(path, { method, credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
        headers: { ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}), ...(csrf !== undefined ? { 'X-CSRF-Token': csrf } : {}) },
        ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) });
    } catch { throw new ApiFailure(0, 'unavailable'); }
    if (response.status !== expected) {
      const status = response.status;
      const kind = status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : status === 404 ? 'not-found' :
        [400,413,415].includes(status) ? 'invalid' : status === 429 ? 'throttled' : 'unavailable';
      const retry = response.headers.get('Retry-After');
      // Only the Clinic Day close refusal count is read from a 409 body, and only if it is exactly the fixed sentence with a number (never any other server text).
      let unended: number | undefined;
      if (status === 409 && path === '/clinic-days/close') { try { const m = /^Visits not ended: (\d{1,6})$/.exec(String(((await response.json()) as { error?: unknown }).error ?? '')); if (m) unended = Number(m[1]); } catch { /* ignore */ } }
      if (unended !== undefined) throw new ApiFailure(409, 'conflict', undefined, unended);
      throw new ApiFailure(status, kind, status === 429 && retry && /^\d{1,4}$/.test(retry) ? Math.min(Number(retry),900) : undefined);
    }
    if (expected === 204) return undefined;
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw new ApiFailure(503, 'unavailable');
    // Never expose the response error body or secret-bearing diagnostics to the UI.
    try { return await response.json(); } catch { throw new ApiFailure(503, 'unavailable'); }
  }
  async function parsed<T>(work: Promise<unknown>, parser: (value: unknown) => T): Promise<T> {
    const value = await work;
    try { return parser(value); } catch { throw new ApiFailure(503, 'unavailable'); }
  }
  return Object.freeze({
    session: signal => parsed(request('/auth/session','GET',200,undefined,undefined,signal),parseSession),
    async login(loginLabel, password, signal) {
      transport();
      if (typeof loginLabel !== 'string' || !/^[A-Za-z0-9/_-]{3,64}$/.test(loginLabel) ||
          typeof password !== 'string' || password.length > 1024) throw new ApiFailure(400,'invalid');
      await parsed(request('/auth/login','POST',200,{ loginLabel,password },undefined,signal), value => {
        const row = record(value);
        if (Object.keys(row).length !== 1 || row.authenticated !== true) throw new Error('Invalid response');
      });
    },
    setNurseSignIn(enabled, csrf, signal) {
      if (typeof enabled !== 'boolean') return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/staff/nurse/sign-in','POST',200,{ enabled },csrf,signal),parseStaffNurse);
    },
    staffNurses: signal => parsed(request('/staff/nurses','GET',200,undefined,undefined,signal),parseStaffNurses),
    staffNurse: signal => parsed(request('/staff/nurse','GET',200,undefined,undefined,signal),parseStaffNurse),
    nurseDelegation: signal => parsed(request('/delegations/nurse','GET',200,undefined,undefined,signal),parseDelegation),
    changeNurseGrant(action, capability, expectedVersion, csrf, signal) {
      if (!['grant','revoke'].includes(action) || !(NURSE_CAPABILITIES as readonly string[]).includes(capability) || !Number.isInteger(expectedVersion) || expectedVersion < 1) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/delegations/nurse/'+action,'POST',200,{ capability, expectedVersion },csrf,signal),parseDelegation);
    },
    createNurse(loginLabel, csrf, signal) {
      if (typeof loginLabel !== 'string' || !/^[A-Za-z0-9/_-]{3,64}$/.test(loginLabel)) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/staff/nurses','POST',200,{ loginLabel },csrf,signal),parseCreatedNurse);
    },
    setNurseSignInFor(nurseId, enabled, csrf, signal) {
      if (!NURSE_ID.test(nurseId) || typeof enabled !== 'boolean') return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/staff/nurses/'+nurseId+'/sign-in','POST',200,{ enabled },csrf,signal),parseStaffNurse);
    },
    nurseDelegationFor(nurseId, signal) {
      if (!NURSE_ID.test(nurseId)) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/delegations/nurses/'+nurseId,'GET',200,undefined,undefined,signal),parseDelegation);
    },
    changeNurseGrantFor(nurseId, action, capability, expectedVersion, csrf, signal) {
      if (!NURSE_ID.test(nurseId) || !['grant','revoke'].includes(action) || !(NURSE_CAPABILITIES as readonly string[]).includes(capability) || !Number.isInteger(expectedVersion) || expectedVersion < 1) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/delegations/nurses/'+nurseId+'/'+action,'POST',200,{ capability, expectedVersion },csrf,signal),parseDelegation);
    },
    clinicDay: signal => parsed(request('/clinic-days/current','GET',200,undefined,undefined,signal),parseClinicDay),
    openClinicDay(workingDate, csrf, signal) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(workingDate)) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/clinic-days/open','POST',200,{ workingDate },csrf,signal),parseClinicDay);
    },
    closeClinicDay(clinicDayId, csrf, signal) {
      if (!DAY_ID.test(clinicDayId)) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/clinic-days/close','POST',200,{ clinicDayId },csrf,signal),parseClinicDay);
    },
    async logout(csrf, signal) { await request('/auth/logout','POST',204,{},csrf,signal); },
    search(mode, value, signal) {
      if (!['cpn','name'].includes(mode) || typeof value !== 'string') return Promise.reject(new ApiFailure(400,'invalid'));
      const canonical = value.normalize('NFC').trim();
      if ((mode === 'cpn' && !/^(?:CPN-)?[1-9][0-9]{0,18}$/i.test(canonical)) ||
          (mode === 'name' && (canonical.length < 2 || canonical.length > 80 || /[\u0000-\u001f\u007f]/.test(canonical)))) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/patients/search?mode='+mode+'&value='+encodeURIComponent(canonical),'GET',200,undefined,undefined,signal), value => {
        const row = record(value);
        if (Object.keys(row).length !== 2 || !Array.isArray(row.patients) || row.patients.length > 25 || typeof row.hasMore !== 'boolean') throw new Error('Invalid response');
        const patients = row.patients.map(parsePatient);
        if (new Set(patients.map(p => p.patientId)).size !== patients.length || (row.hasMore && patients.length !== 25)) throw new Error('Invalid response');
        return Object.freeze({ patients:Object.freeze(patients), hasMore:row.hasMore });
      });
    },
    retrieveIntake(patientId, signal) {
      if (!UUID.test(patientId)) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/patients/'+encodeURIComponent(patientId)+'/intake','GET',200,undefined,undefined,signal),parseIntakePatient);
    },
    retrieve(patientId, signal) {
      if (!UUID.test(patientId)) return Promise.reject(new ApiFailure(400,'invalid'));
      return parsed(request('/patients/'+encodeURIComponent(patientId),'GET',200,undefined,undefined,signal),parsePatient);
    },
    register(input, csrf, signal) {
      let body: Registration;
      const full = Object.hasOwn(input, 'pastHistory');
      try { body = full ? parseIntakeRegistration(input) : parseRegistration(input); } catch { return Promise.reject(new ApiFailure(400,'invalid')); }
      return parsed(request(full ? '/patients/intake' : '/patients','POST',201,body,csrf,signal), value => {
        const patient = full ? parseIntakePatient(value) : parsePatient(value);
        if (full && !patient.pastHistory) throw new Error('History not saved');
        return patient;
      });
    }
  } satisfies WebApi);
}
