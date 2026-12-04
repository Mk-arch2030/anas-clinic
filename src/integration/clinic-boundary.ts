import type { ClinicDayRecord, PatientRecord, CaseRecord, VisitRecord, ActorRole, OperatingMode, PastHistory } from '../domain/types';
import type { Registration, BasicPatient } from './basic-patient';
import type { CreatedNurse, NurseDelegation, NurseCapability, StaffNurse, StaffNurses } from './web-api-client';
import type { ConnectedPatientSession } from './connected-patient-session';
export type ClinicPatient = Omit<PatientRecord, 'dateOfBirth' | 'pastHistory' | 'registeredAt'> & {
  dateOfBirth: string | null; pastHistory: PastHistory | null; registeredAt: string | null;
};
export interface ClinicData {
  retrievedPatientId?: string | null;
  patients: ClinicPatient[]; cases: CaseRecord[]; visits: VisitRecord[];
  actorRole: ActorRole; operatingMode: OperatingMode;
}
export interface ClinicBoundary {
  readonly protectedMode: boolean;
  getState(): ClinicData;
  getCurrentClinicDay(): ClinicDayRecord | null;
  subscribe?(listener: () => void): () => void;
  blocked(): boolean;
  failure(): string | null;
  hasMore(): boolean;
  search?(query: string): Promise<void>;
  retrieve?(id: string): Promise<ClinicPatient | null>;
  registerPatient(input: Registration): ClinicPatient | null | Promise<ClinicPatient | null>;
  setActorRole(role: ActorRole): void;
  setOperatingMode(mode: OperatingMode): void;
  closeClinicDay(role: ActorRole): void | Promise<void>;
  openNewClinicDay(role: ActorRole): void | Promise<void>;
  recordArrivalAndVisit(input: unknown): VisitRecord;
  recordVisitExit(id: string, role: ActorRole): void;
  updateEncounter(id: string, updates: unknown, role: ActorRole): void;
  authorizePrescription(id: string, role: ActorRole): void;
  completeCase(id: string, role: ActorRole): void;
  resetToSeed(): void;
  // Optional: only the protected (server-backed) boundary has Doctor-defined Nurse grants.
  staff?: { loadNurse(): Promise<StaffNurse>; loadNurses(): Promise<StaffNurses>; setNurseSignIn(enabled: boolean): Promise<StaffNurse>;
    createNurse?(loginLabel: string): Promise<CreatedNurse>;
    setNurseSignInFor?(nurseId: string, enabled: boolean): Promise<StaffNurse>; loadGrantsFor?(nurseId: string): Promise<NurseDelegation>; changeGrantFor?(nurseId: string, action: 'grant' | 'revoke', capability: NurseCapability, expectedVersion: number): Promise<NurseDelegation> };
  nurseGrants?: { get(): NurseDelegation | null; failure?(): string | null; note?(): string | null; load(): Promise<void>; change(action: 'grant' | 'revoke', capability: NurseCapability): Promise<void> };
}
export function toClinicPatient(patient: BasicPatient): ClinicPatient {
  return { patientId: patient.patientId, clinicPatientNumber: patient.clinicPatientNumber,
    name: patient.name, dateOfBirth: patient.dateOfBirth, profession: patient.profession,
    phone: patient.phone, gender: patient.gender, pastHistory: patient.pastHistory ?? null, registeredAt: null };
}
export function searchInput(query: string): ['cpn' | 'name', string] {
  const value = query.normalize('NFC').trim();
  return [/^(?:CPN-)?[1-9][0-9]{0,18}$/i.test(value) ? 'cpn' : 'name', value];
}
// Clinic calendar: Africa/Cairo (the repository's Policy B calendar). The device clock and device timezone never choose the working date.
export function clinicWorkingDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function createProtectedClinicBoundary(model: ConnectedPatientSession): ClinicBoundary {
  const unsupported = (): never => { throw new Error('This clinical operation is not connected to the server yet.'); };
  const authorized = () => {
    const view = model.getSnapshot().session;
    return view.state === 'authenticated' && view.session?.role === 'Doctor' && !view.logoutUnconfirmed && !view.registrationUnconfirmed;
  };
  return {
    protectedMode: true,
    subscribe: model.subscribe,
    getState() {
      const view = model.getSnapshot().session;
      const patients = authorized() ? [...view.searchResults] : [];
      if (authorized() && view.patient) {
        const index = patients.findIndex(p => p.patientId === view.patient!.patientId);
        if (index < 0) patients.push(view.patient); else patients[index] = view.patient;
      }
      return { retrievedPatientId: authorized() ? view.patient?.patientId ?? null : null, patients: patients.map(toClinicPatient), cases: [], visits: [], actorRole: view.session?.role ?? 'Nurse', operatingMode: 'DOCTOR_ONLY' };
    },
    getCurrentClinicDay: () => { const d = authorized() ? model.getClinicDay() : null; return d ? { ...d, closedBy: d.status === 'CLOSED' ? 'Doctor' as const : undefined } : null; },
    blocked: () => !authorized() || model.getSnapshot().session.busy || model.getSnapshot().session.mutationsBlocked,
    failure: () => model.getSnapshot().session.failure,
    hasMore: () => model.getSnapshot().session.searchHasMore,
    async search(query) { if (!authorized()) return; await model.search(...searchInput(query)); },
    async retrieve(id) {
      if (!authorized() || model.getSnapshot().session.busy) return null;
      await model.retrieve(id, true);
      const view = model.getSnapshot().session;
      return authorized() && !view.failure && view.patient?.patientId === id ? toClinicPatient(view.patient) : null;
    },
    async registerPatient(input) {
      if (!authorized() || !input.pastHistory) return null;
      const result = await model.register(input);
      return authorized() && result?.pastHistory ? toClinicPatient(result) : null;
    },
    staff: { loadNurse: async () => { if (!authorized()) unsupported(); return model.loadStaffNurse(); }, loadNurses: async () => { if (!authorized()) unsupported(); return model.loadStaffNurses(); }, setNurseSignIn: async enabled => { if (!authorized()) unsupported(); return model.setNurseSignIn(enabled); },
      createNurse: async label => { if (!authorized()) unsupported(); return model.createNurse(label); },
      setNurseSignInFor: async (id, enabled) => { if (!authorized()) unsupported(); return model.setNurseSignInFor(id, enabled); },
      loadGrantsFor: async id => { if (!authorized()) unsupported(); return model.loadGrantsFor(id); },
      changeGrantFor: async (id, action, capability, version) => { if (!authorized()) unsupported(); return model.changeGrantFor(id, action, capability, version); } },
    nurseGrants: {
      get: () => authorized() ? model.getNurseGrants() : null,
      failure: () => authorized() ? model.getNurseGrantFailure() : null,
      note: () => authorized() ? model.getNurseGrantNote() : null,
      load: async () => { if (!authorized()) unsupported(); await model.loadNurseGrants(); },
      change: async (action, capability) => { if (!authorized()) unsupported(); await model.changeGrant(action, capability); },
    },
    setActorRole: unsupported, setOperatingMode: unsupported,
    closeClinicDay: () => { if (!authorized()) unsupported(); return model.closeDay(); },
    openNewClinicDay: () => {
      if (!authorized()) unsupported();
      return model.openDay(clinicWorkingDate());
    },
    recordArrivalAndVisit: unsupported, recordVisitExit: unsupported,
    updateEncounter: unsupported, authorizePrescription: unsupported,
    completeCase: unsupported, resetToSeed: unsupported,
  };
}
