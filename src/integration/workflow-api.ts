import { ApiFailure, isProtectedOrigin } from './web-api-client';
import { UUID, record, parsePatient, parseRegistration, type BasicPatient, type Registration } from './basic-patient';
export const ARRIVAL_GRADES = ['Normal', 'Moderately Unwell', 'Severely Unwell'] as const;
export type ArrivalGrade = typeof ARRIVAL_GRADES[number];
export interface ArrivalRecord { arrivalId: string; patientId: string; clinicDayId: string; arrivalCondition: ArrivalGrade; patientWords: string; recordedAt: string }
export interface PendingArrival { arrivalId: string; patientId: string; patientName: string; patientNumber: string; arrivalCondition: ArrivalGrade; patientWords: string; recordedAt: string }
export interface VisitToday { visitId: string; encounterStatus: string; blocksReplacement: boolean; startedBy: string; arrivalCondition: ArrivalGrade; patientWords: string; startedAt: string }
export interface OpenCase { caseId: string; problemSummary: string; createdAt: string; visitToday: VisitToday | null }
export interface StartedVisit { visitId: string; caseId: string; arrivalId: string; clinicDayId: string; arrivalCondition: ArrivalGrade; currentComplaint: string; encounterStatus: 'AWAITING_DOCTOR'; protectionState: 'OPEN'; startedBy: string; startedAt: string }
const grade = (v: unknown): ArrivalGrade => { if (!(ARRIVAL_GRADES as readonly unknown[]).includes(v)) throw new Error('Invalid response'); return v as ArrivalGrade; };
const str = (v: unknown) => { if (typeof v !== 'string' || !v) throw new Error('Invalid response'); return v; };
const uuid = (v: unknown) => { if (typeof v !== 'string' || !UUID.test(v)) throw new Error('Invalid response'); return v; };
export function parseArrival(value: unknown): ArrivalRecord {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || Object.keys(r).length !== 6) throw new Error('Invalid response');
  return { arrivalId: uuid(r.arrivalId), patientId: uuid(r.patientId), clinicDayId: str(r.clinicDayId), arrivalCondition: grade(r.arrivalCondition), patientWords: str(r.patientWords), recordedAt: str(r.recordedAt) };
}
export function parsePending(value: unknown): PendingArrival[] {
  const o = record(value);
  if (Object.keys(o).length !== 1 || !Array.isArray(o.arrivals) || o.arrivals.length > 500) throw new Error('Invalid response');
  return o.arrivals.map(x => { const r = record(x); if (Object.keys(r).length !== 7) throw new Error('Invalid response');
    return { arrivalId: uuid(r.arrivalId), patientId: uuid(r.patientId), patientName: str(r.patientName), patientNumber: str(r.patientNumber), arrivalCondition: grade(r.arrivalCondition), patientWords: str(r.patientWords), recordedAt: str(r.recordedAt) }; });
}
export function parseOpenCases(value: unknown): OpenCase[] {
  const o = record(value);
  if (Object.keys(o).length !== 1 || !Array.isArray(o.cases) || o.cases.length > 500) throw new Error('Invalid response');
  return o.cases.map(x => { const r = record(x); if (Object.keys(r).length !== 4) throw new Error('Invalid response');
    let visitToday: VisitToday | null = null;
    if (r.visitToday !== null) { const v = record(r.visitToday); if (Object.keys(v).length !== 7 || !['AWAITING_DOCTOR', 'WITH_DOCTOR', 'EXITED', 'CANCELLED'].includes(v.encounterStatus as string)) throw new Error('Invalid response');
      visitToday = { visitId: uuid(v.visitId), encounterStatus: v.encounterStatus as string, blocksReplacement: v.blocksReplacement === true, startedBy: uuid(v.startedBy), arrivalCondition: grade(v.arrivalCondition), patientWords: str(v.patientWords), startedAt: str(v.startedAt) }; }
    return { caseId: uuid(r.caseId), problemSummary: str(r.problemSummary), createdAt: str(r.createdAt), visitToday }; });
}
export interface OpPatient { patientId: string; name: string; patientNumber: string }
export interface OpCase { caseId: string; title: string; openedAt: string }
export interface OpPending { arrivalId: string; patientId: string; patientName: string; patientNumber: string; arrivalCondition: ArrivalGrade; patientWords: string; recordedAt: string }
export interface MyCapabilities { role: 'Doctor' | 'Nurse'; capabilities: readonly string[] }
export function parseMyCapabilities(value: unknown): MyCapabilities {
  const o = record(value);
  if (Object.keys(o).length !== 2 || (o.role !== 'Doctor' && o.role !== 'Nurse') || !Array.isArray(o.capabilities) || o.capabilities.length > 20 || o.capabilities.some(c => typeof c !== 'string')) throw new Error('Invalid response');
  return { role: o.role, capabilities: o.capabilities as string[] };
}
export function parseOpPatients(value: unknown): { patients: OpPatient[]; hasMore: boolean } {
  const o = record(value);
  if (Object.keys(o).length !== 2 || !Array.isArray(o.patients) || o.patients.length > 25 || typeof o.hasMore !== 'boolean') throw new Error('Invalid response');
  return { hasMore: o.hasMore, patients: o.patients.map(x => { const r = record(x); if (Object.keys(r).length !== 3) throw new Error('Invalid response');
    return { patientId: uuid(r.patientId), name: str(r.name), patientNumber: str(r.patientNumber) }; }) };
}
export function parseOpCases(value: unknown): OpCase[] {
  const o = record(value);
  if (Object.keys(o).length !== 1 || !Array.isArray(o.cases) || o.cases.length > 500) throw new Error('Invalid response');
  return o.cases.map(x => { const r = record(x); if (Object.keys(r).length !== 3) throw new Error('Invalid response'); return { caseId: uuid(r.caseId), title: str(r.title), openedAt: str(r.openedAt) }; });
}
export interface OpExitable { visitId: string; patientName: string; patientNumber: string }
export function parseOpExitable(value: unknown): OpExitable[] {
  const o = record(value);
  if (Object.keys(o).length !== 1 || !Array.isArray(o.visits) || o.visits.length > 200) throw new Error('Invalid response');
  return o.visits.map(x => { const r = record(x); if (Object.keys(r).length !== 3) throw new Error('Invalid response'); return { visitId: uuid(r.visitId), patientName: str(r.patientName), patientNumber: str(r.patientNumber) }; });
}
export interface OpCounter { inExam: { visitId: string; patientName: string; patientNumber: string; status: 'AWAITING_DOCTOR' | 'WITH_DOCTOR' }[]; doneToday: number }
export function parseOpCounter(value: unknown): OpCounter {
  const o = record(value);
  if (Object.keys(o).length !== 3 || o.dayOpen !== true || !Array.isArray(o.inExam) || o.inExam.length > 200 || typeof o.doneToday !== 'number' || !Number.isInteger(o.doneToday) || o.doneToday < 0) throw new Error('Invalid response');
  return { doneToday: o.doneToday, inExam: o.inExam.map(x => { const r = record(x); if (Object.keys(r).length !== 4 || (r.status !== 'AWAITING_DOCTOR' && r.status !== 'WITH_DOCTOR')) throw new Error('Invalid response');
    return { visitId: uuid(r.visitId), patientName: str(r.patientName), patientNumber: str(r.patientNumber), status: r.status }; }) };
}
export function parseOpPending(value: unknown): OpPending[] {
  const o = record(value);
  if (Object.keys(o).length !== 1 || !Array.isArray(o.arrivals) || o.arrivals.length > 500) throw new Error('Invalid response');
  return o.arrivals.map(x => { const r = record(x); if (Object.keys(r).length !== 7) throw new Error('Invalid response');
    return { arrivalId: uuid(r.arrivalId), patientId: uuid(r.patientId), patientName: str(r.patientName), patientNumber: str(r.patientNumber), arrivalCondition: grade(r.arrivalCondition), patientWords: str(r.patientWords), recordedAt: str(r.recordedAt) }; });
}
export interface EncounterStarted { visitId: string; caseId: string; clinicDayId: string; encounterStatus: 'WITH_DOCTOR'; startedBy: string; startedAt: string }
export function parseEncounterStarted(value: unknown): EncounterStarted {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || Object.keys(r).length !== 6 || r.encounterStatus !== 'WITH_DOCTOR') throw new Error('Invalid response');
  return { visitId: uuid(r.visitId), caseId: uuid(r.caseId), clinicDayId: str(r.clinicDayId), encounterStatus: 'WITH_DOCTOR', startedBy: uuid(r.startedBy), startedAt: str(r.startedAt) };
}
export interface VisitExited { visitId: string; caseId: string; clinicDayId: string; encounterStatus: 'EXITED'; exitedBy: string; exitedAt: string; authority: 'DOCTOR' | 'NURSE_EXIT_GRANT' }
export function parseVisitExited(value: unknown): VisitExited {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || Object.keys(r).length !== 7 || r.encounterStatus !== 'EXITED' || (r.authority !== 'DOCTOR' && r.authority !== 'NURSE_EXIT_GRANT')) throw new Error('Invalid response');
  return { visitId: uuid(r.visitId), caseId: uuid(r.caseId), clinicDayId: str(r.clinicDayId), encounterStatus: 'EXITED', exitedBy: uuid(r.exitedBy), exitedAt: str(r.exitedAt), authority: r.authority };
}
export interface VisitCancelled { visitId: string; caseId: string; clinicDayId: string; encounterStatus: 'CANCELLED'; cancelledBy: string; cancelledAt: string; reason: string }
export interface CancellationRecord { visitId: string; cancelledBy: string; cancelledAt: string; reason: string; statusBefore: string }
export function parseCancellationRecord(value: unknown): CancellationRecord {
  const o = record(value); if (Object.keys(o).length !== 5 || !['AWAITING_DOCTOR', 'WITH_DOCTOR'].includes(o.statusBefore as string)) throw new Error('Invalid response');
  return { visitId: uuid(o.visitId), cancelledBy: uuid(o.cancelledBy), cancelledAt: str(o.cancelledAt), reason: str(o.reason), statusBefore: o.statusBefore as string };
}
export interface PastVisitRow { visitId: string; caseId: string; caseSummary: string; workingDate: string; editPeriod: 'WITHIN_72H' | 'EXPIRED'; hasConsultation: boolean; hasPrescription: boolean }
export function parsePastVisits(value: unknown): PastVisitRow[] {
  const o = record(value); if (Object.keys(o).length !== 1 || !Array.isArray(o.pastVisits) || o.pastVisits.length > 200) throw new Error('Invalid response');
  return o.pastVisits.map(x => { const r = record(x); if (Object.keys(r).length !== 7 || !['WITHIN_72H', 'EXPIRED'].includes(r.editPeriod as string) || typeof r.hasConsultation !== 'boolean' || typeof r.hasPrescription !== 'boolean') throw new Error('Invalid response');
    return { visitId: uuid(r.visitId), caseId: uuid(r.caseId), caseSummary: str(r.caseSummary), workingDate: str(r.workingDate), editPeriod: r.editPeriod as PastVisitRow['editPeriod'], hasConsultation: r.hasConsultation, hasPrescription: r.hasPrescription }; });
}
export interface PendingCorrectionRow { visitId: string; patientId: string; patientNumber: string; caseSummary: string; workingDate: string; version: number; exceptionStarted: boolean; expiredAt: string }
export interface PendingCorrections { rows: PendingCorrectionRow[]; initialDraftsNotCovered: number }
export function parsePendingCorrections(value: unknown): PendingCorrections {
  const o = record(value); if (Object.keys(o).length !== 2 || !Array.isArray(o.pendingCorrections) || o.pendingCorrections.length > 100 || !Number.isInteger(o.initialDraftsNotCovered) || (o.initialDraftsNotCovered as number) < 0) throw new Error('Invalid response');
  return { initialDraftsNotCovered: o.initialDraftsNotCovered as number, rows: o.pendingCorrections.map(x => { const r = record(x); if (Object.keys(r).length !== 8 || !Number.isInteger(r.version) || (r.version as number) < 2 || typeof r.exceptionStarted !== 'boolean') throw new Error('Invalid response');
    return { visitId: uuid(r.visitId), patientId: uuid(r.patientId), patientNumber: str(r.patientNumber), caseSummary: str(r.caseSummary), workingDate: str(r.workingDate), version: r.version as number, exceptionStarted: r.exceptionStarted, expiredAt: str(r.expiredAt) }; }) };
}
export interface CancelledVisitRow { visitId: string; caseId: string; caseSummary: string; workingDate: string; cancelledBy: string; cancelledByRole: 'Doctor' | 'Nurse' | 'Unknown'; cancelledAt: string; reason: string; statusBefore: string }
export function parseCancelledVisits(value: unknown): CancelledVisitRow[] {
  const o = record(value); if (Object.keys(o).length !== 1 || !Array.isArray(o.cancelledVisits) || o.cancelledVisits.length > 1000) throw new Error('Invalid response');
  return o.cancelledVisits.map(x => { const r = record(x); if (Object.keys(r).length !== 9 || !['Doctor', 'Nurse', 'Unknown'].includes(r.cancelledByRole as string) || !['AWAITING_DOCTOR', 'WITH_DOCTOR'].includes(r.statusBefore as string)) throw new Error('Invalid response');
    return { visitId: uuid(r.visitId), caseId: uuid(r.caseId), caseSummary: str(r.caseSummary), workingDate: str(r.workingDate), cancelledBy: uuid(r.cancelledBy), cancelledByRole: r.cancelledByRole as 'Doctor' | 'Nurse' | 'Unknown', cancelledAt: str(r.cancelledAt), reason: str(r.reason), statusBefore: r.statusBefore as string }; });
}
export function parseVisitCancelled(value: unknown): VisitCancelled {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || Object.keys(r).length !== 7 || r.encounterStatus !== 'CANCELLED') throw new Error('Invalid response');
  return { visitId: uuid(r.visitId), caseId: uuid(r.caseId), clinicDayId: str(r.clinicDayId), encounterStatus: 'CANCELLED', cancelledBy: uuid(r.cancelledBy), cancelledAt: str(r.cancelledAt), reason: str(r.reason) };
}
export type PersonalField = 'name' | 'profession' | 'phone' | 'gender' | 'dateOfBirth';
export interface PatientPersonalEdited { patient: { patientId: string; clinicPatientNumber: string; name: string; dateOfBirth: string; profession: string; phone: string; gender: 'Male' | 'Female' }; changedFields: PersonalField[] }
export interface PersonalEditRow { operationId: string; editedAt: string; editedBy: string; editedByRole: 'Doctor' | 'Nurse' | 'Unknown'; workingDate: string | null; reason: string; changes: { field: PersonalField; oldValue: string; newValue: string }[] }
export function parsePersonalEditHistory(value: unknown): PersonalEditRow[] {
  const o = record(value); if (Object.keys(o).length !== 1 || !Array.isArray(o.edits) || o.edits.length > 1000) throw new Error('Invalid response');
  return o.edits.map(x => { const r = record(x); if (Object.keys(r).length !== 7 || !(r.workingDate === null || typeof r.workingDate === 'string') || !['Doctor', 'Nurse', 'Unknown'].includes(r.editedByRole as string) || !Array.isArray(r.changes) || !r.changes.length || [r.operationId, r.editedAt, r.editedBy, r.reason].some(v => typeof v !== 'string')) throw new Error('Invalid response');
    return { operationId: r.operationId as string, editedAt: r.editedAt as string, editedBy: r.editedBy as string, editedByRole: r.editedByRole as PersonalEditRow['editedByRole'], workingDate: r.workingDate as string | null, reason: r.reason as string, changes: (r.changes as unknown[]).map(c => { const k = record(c); if (Object.keys(k).length !== 3 || !['name', 'profession', 'phone', 'gender', 'dateOfBirth'].includes(k.field as string) || typeof k.oldValue !== 'string' || typeof k.newValue !== 'string') throw new Error('Invalid response'); return { field: k.field as PersonalField, oldValue: k.oldValue, newValue: k.newValue }; }) }; });
}
export type PersonalEditState = 'OPEN' | 'NO_OPEN_DAY' | 'CONSULTATION_IN_PROGRESS';
export type PersonalFields = { patient: PatientPersonalEdited['patient']; editState: PersonalEditState };
export function parsePersonalFields(value: unknown): PersonalFields {
  const o = record(value); if (Object.keys(o).length !== 2 || !['OPEN', 'NO_OPEN_DAY', 'CONSULTATION_IN_PROGRESS'].includes(o.editState as string)) throw new Error('Invalid response');
  const p = record(o.patient); if (Object.keys(p).length !== 7 || ['patientId', 'clinicPatientNumber', 'name', 'dateOfBirth', 'profession', 'phone'].some(k => typeof p[k] !== 'string') || !['Male', 'Female'].includes(p.gender as string)) throw new Error('Invalid response');
  return { patient: p as unknown as PatientPersonalEdited['patient'], editState: o.editState as PersonalEditState };
}
export function parsePatientPersonalEdited(value: unknown): PatientPersonalEdited {
  const o = record(value), r = record(o.result), p = record(r.patient);
  if (o.status !== 'COMMITTED' || Object.keys(p).length !== 7 || !Array.isArray(r.changedFields) || !['Male', 'Female'].includes(p.gender as string)) throw new Error('Invalid response');
  const fields: PersonalField[] = (r.changedFields as unknown[]).map(f => { if (!['name', 'profession', 'phone', 'gender', 'dateOfBirth'].includes(f as string)) throw new Error('Invalid response'); return f as PersonalField; });
  if (typeof p.name !== 'string' || typeof p.profession !== 'string' || typeof p.phone !== 'string') throw new Error('Invalid response');
  return { patient: { patientId: uuid(p.patientId), clinicPatientNumber: str(p.clinicPatientNumber), name: p.name, dateOfBirth: str(p.dateOfBirth), profession: p.profession, phone: p.phone, gender: p.gender as 'Male' | 'Female' }, changedFields: fields };
}
export function parseStarted(value: unknown): StartedVisit {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || Object.keys(r).length !== 10 || r.encounterStatus !== 'AWAITING_DOCTOR' || r.protectionState !== 'OPEN') throw new Error('Invalid response');
  return { visitId: uuid(r.visitId), caseId: uuid(r.caseId), arrivalId: uuid(r.arrivalId), clinicDayId: str(r.clinicDayId), arrivalCondition: grade(r.arrivalCondition), currentComplaint: str(r.currentComplaint),
    encounterStatus: 'AWAITING_DOCTOR', protectionState: 'OPEN', startedBy: uuid(r.startedBy), startedAt: str(r.startedAt) };
}
export interface Consultation { complaint?: string; vitals?: { bpSystolic?: number; bpDiastolic?: number; heartRate?: number; respiratoryRate?: number; temperatureC?: number; spo2?: number };
  examNotes?: string; preliminaryDiagnosis?: string; finalDiagnosis?: string; investigations?: { category?: string; name: string; notes?: string }[];
  treatmentAdvice?: string; patientInstructions?: string; followUp?: { required: boolean; days?: number; instructions?: string } }
export interface ConsultationSaved { consultationId: string; visitId: string; caseId: string; clinicDayId: string; savedBy: string; savedAt: string }
export interface SavedConsultation { consultationId: string; visitId: string; savedBy: string; savedAt: string; content: Consultation; revisionNo: number; editPeriod: 'OPEN' | 'WITHIN_72H' | 'EXPIRED' }
export interface ConsultationRevisionInput { operationId: string; visitId: string; expectedRevision: number; consultation: Consultation; reason: string; confirm: true; strongConfirm?: true; reviewedStrongFields?: string[]; necessity?: string; acknowledgement?: string }
export interface ConsultationRevised { revisionId: string; consultationId: string; visitId: string; revisionNo: number; changedFields: string[]; strongReview: boolean; revisedBy: string; revisedAt: string }
export interface ConsultationHistoryEntry { revisionNo: number; by: string; at: string; reason: string | null; changedFields: string[]; strongReview: boolean; exception: boolean; necessity: string | null; content: Consultation }
export function parseConsultationRevised(value: unknown): ConsultationRevised {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || !Number.isInteger(r.revisionNo) || !Array.isArray(r.changedFields) || typeof r.strongReview !== 'boolean') throw new Error('Invalid response');
  return { revisionId: uuid(r.revisionId), consultationId: uuid(r.consultationId), visitId: uuid(r.visitId), revisionNo: r.revisionNo as number, changedFields: (r.changedFields as unknown[]).map(str), strongReview: r.strongReview, revisedBy: uuid(r.revisedBy), revisedAt: str(r.revisedAt) };
}
export function parseConsultationHistory(value: unknown): ConsultationHistoryEntry[] {
  const o = record(value); if (!Array.isArray(o.revisions)) throw new Error('Invalid response');
  return o.revisions.map(x => { const r = record(x); if (!Number.isInteger(r.revisionNo) || !Array.isArray(r.changedFields)) throw new Error('Invalid response');
    return { revisionNo: r.revisionNo as number, by: uuid(r.by), at: str(r.at), reason: r.reason === null ? null : str(r.reason), changedFields: (r.changedFields as unknown[]).map(str), strongReview: r.strongReview === true, exception: r.exception === true, necessity: typeof r.necessity === 'string' ? r.necessity : null, content: record(r.content) as Consultation }; });
}
export function parseConsultationSaved(value: unknown): ConsultationSaved {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || Object.keys(r).length !== 6) throw new Error('Invalid response');
  return { consultationId: uuid(r.consultationId), visitId: uuid(r.visitId), caseId: uuid(r.caseId), clinicDayId: str(r.clinicDayId), savedBy: uuid(r.savedBy), savedAt: str(r.savedAt) };
}
export function parseSavedConsultation(value: unknown): SavedConsultation {
  const o = record(value);
  if (Object.keys(o).length !== 7 || !Number.isInteger(o.revisionNo) || (o.revisionNo as number) < 0 || !['OPEN', 'WITHIN_72H', 'EXPIRED'].includes(o.editPeriod as string)) throw new Error('Invalid response');
  return { consultationId: uuid(o.consultationId), visitId: uuid(o.visitId), savedBy: uuid(o.savedBy), savedAt: str(o.savedAt), content: record(o.content) as Consultation, revisionNo: o.revisionNo as number, editPeriod: o.editPeriod as 'OPEN' | 'WITHIN_72H' | 'EXPIRED' };
}
export interface RxItem { medication: string; dose?: string; frequency?: string; duration?: string; route?: string; notes?: string }
export interface RxContent { items?: RxItem[]; counseling?: string; patientInstructions?: string; redFlags?: string }
export interface RxIssuancePatient { patientId: string; clinicPatientNumber: string; name: string; dateOfBirth: string | null; profession: string | null; phone: string | null; gender: string | null }
export interface RxAuthorized { exception: boolean; prescriptionId: string; version: number; revision: number; content: RxContent; authorizedBy: string; authorizedAt: string; contentFingerprint: string; issuance: { patient: RxIssuancePatient; ageYears: number | null } }
export interface RxView { prescriptionId: string; visitId: string; version: number; status: 'DRAFT' | 'AUTHORIZED'; revision: number; history: RxAuthorized[]; content: RxContent; editPeriod: 'OPEN' | 'WITHIN_72H' | 'EXPIRED'; exception: boolean; updatedAt?: string; authorizedBy?: string; authorizedAt?: string; contentFingerprint?: string; issuance?: { patient: RxIssuancePatient; ageYears: number | null } }
export interface RxCommitted { prescriptionId: string; visitId: string; version: number; revision: number; status: 'DRAFT' | 'AUTHORIZED' }
export function parseRxCommitted(value: unknown): RxCommitted {
  const o = record(value), r = record(o.result);
  if (o.status !== 'COMMITTED' || Object.keys(o).length !== 2 || !Number.isInteger(r.revision) || (r.revision as number) < 1 || !Number.isInteger(r.version) || (r.version as number) < 1 || !['DRAFT', 'AUTHORIZED'].includes(r.status as string)) throw new Error('Invalid response');
  return { prescriptionId: uuid(r.prescriptionId), visitId: uuid(r.visitId), version: r.version as number, revision: r.revision as number, status: r.status as 'DRAFT' | 'AUTHORIZED' };
}
function parseRxAuthorized(value: unknown): RxAuthorized {
  const o = record(value), iss = record(o.issuance), pt = record(iss.patient);
  if (!Number.isInteger(o.revision) || (o.revision as number) < 1 || !Number.isInteger(o.version) || (o.version as number) < 1) throw new Error('Invalid response');
  const opt = (x: unknown) => (x === null || x === undefined ? null : str(x));
  return { exception: o.exception === true, prescriptionId: uuid(o.prescriptionId), version: o.version as number, revision: o.revision as number, content: record(o.content) as RxContent, authorizedBy: uuid(o.authorizedBy), authorizedAt: str(o.authorizedAt), contentFingerprint: str(o.contentFingerprint),
    issuance: { patient: { patientId: uuid(pt.patientId), clinicPatientNumber: str(pt.clinicPatientNumber), name: str(pt.name), dateOfBirth: opt(pt.dateOfBirth), profession: opt(pt.profession), phone: opt(pt.phone), gender: opt(pt.gender) }, ageYears: Number.isInteger(iss.ageYears) ? (iss.ageYears as number) : null } };
}
export function parseRxView(value: unknown): RxView {
  const o = record(value);
  if (!Number.isInteger(o.revision) || (o.revision as number) < 1 || !Number.isInteger(o.version) || (o.version as number) < 1 || !['DRAFT', 'AUTHORIZED'].includes(o.status as string) || !Array.isArray(o.history)) throw new Error('Invalid response');
  const v: RxView = { prescriptionId: uuid(o.prescriptionId), visitId: uuid(o.visitId), version: o.version as number, status: o.status as 'DRAFT' | 'AUTHORIZED', revision: o.revision as number, content: record(o.content) as RxContent, history: o.history.map(parseRxAuthorized), editPeriod: (['OPEN', 'WITHIN_72H', 'EXPIRED'].includes(o.editPeriod as string) ? o.editPeriod : 'EXPIRED') as RxView['editPeriod'], exception: o.exception === true };
  if (v.status === 'DRAFT') return { ...v, updatedAt: str(o.updatedAt) };
  const l = v.history[v.history.length - 1]; if (!l || l.version !== v.version) throw new Error('Invalid response');
  return { ...v, authorizedBy: l.authorizedBy, authorizedAt: l.authorizedAt, contentFingerprint: l.contentFingerprint, issuance: l.issuance };
}
export interface WorkflowApi {
  recordArrival(input: { operationId: string; patientId: string; arrivalCondition: ArrivalGrade; patientWords: string }, csrf: string): Promise<ArrivalRecord>;
  pending(): Promise<PendingArrival[]>;
  openCases(patientId: string): Promise<OpenCase[]>;
  startVisit(input: { operationId: string; caseId: string; arrivalId: string }, csrf: string): Promise<StartedVisit>;
  startEncounter(input: { operationId: string; visitId: string }, csrf: string): Promise<EncounterStarted>;
  exitVisit(input: { operationId: string; visitId: string }, csrf: string): Promise<VisitExited>;
  cancelVisit(input: { operationId: string; visitId: string; reason: string }, csrf: string): Promise<VisitCancelled>;
  cancellationRecord(visitId: string): Promise<CancellationRecord>;
  editPatientPersonal(input: { operationId: string; patientId: string; reason: string; changes: Partial<Record<PersonalField, string>>; expected: Partial<Record<PersonalField, string>> }, csrf: string): Promise<PatientPersonalEdited>;
  cancelledVisits(patientId: string): Promise<CancelledVisitRow[]>;
  pastVisits(patientId: string): Promise<PastVisitRow[]>;
  personalEditHistory(patientId: string): Promise<PersonalEditRow[]>;
  personalFields(patientId: string): Promise<PersonalFields>;
  opSearch(query: string): Promise<{ patients: OpPatient[]; hasMore: boolean }>;
  opCases(patientId: string): Promise<OpCase[]>;
  opPending(): Promise<OpPending[]>;
  opCounter(): Promise<OpCounter>;
  myCapabilities(): Promise<MyCapabilities>;
  opExitable(): Promise<OpExitable[]>;
  // Stage C3: the Nurse counter registers a new patient with basic data only, under the explicit PATIENT_REGISTER grant.
  registerPatient(input: Registration, csrf: string): Promise<BasicPatient>;
  saveConsultation(input: { operationId: string; visitId: string; consultation: Consultation }, csrf: string): Promise<ConsultationSaved>;
  getConsultation(visitId: string): Promise<SavedConsultation | null>;
  getPrescription(visitId: string): Promise<RxView | null>;
  saveRxDraft(input: { operationId: string; visitId: string; expectedVersion?: number; expectedRevision?: number; prescription: RxContent }, csrf: string): Promise<RxCommitted>;
  continueRxException(input: { operationId: string; visitId: string; expectedVersion: number; expectedRevision: number; reason: string; necessity: string; acknowledgement: string }, csrf: string): Promise<RxCommitted>;
  pendingCorrections(): Promise<PendingCorrections>;
  newRxVersion(input: { operationId: string; visitId: string; expectedVersion: number; prescription: RxContent; reason?: string; necessity?: string; acknowledgement?: string }, csrf: string): Promise<RxCommitted>;
  authorizeRx(input: { operationId: string; visitId: string; expectedVersion: number; expectedRevision: number; confirm: true }, csrf: string): Promise<RxCommitted>;
  reviseConsultation(input: ConsultationRevisionInput, csrf: string): Promise<ConsultationRevised>;
  getConsultationHistory(visitId: string): Promise<ConsultationHistoryEntry[]>;
}
export function createWorkflowApi(origin: string, fetcher: typeof fetch = globalThis.fetch): WorkflowApi {
  async function call<T>(method: 'GET' | 'POST', path: string, parse: (v: unknown) => T, body?: unknown, csrf?: string, expect = 200): Promise<T> {
    if (!isProtectedOrigin(origin) || (method === 'POST' && !/^[A-Za-z0-9_-]{43}$/.test(csrf ?? ''))) throw new ApiFailure(403, 'forbidden');
    let response: Response;
    try {
      response = await fetcher(path, { method, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        headers: method === 'POST' ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf as string } : {}, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) });
    } catch { throw new ApiFailure(0, method === 'POST' ? 'outcome-unknown' : 'unavailable'); }
    if (response.status !== expect) { const s = response.status;
      throw new ApiFailure(s, s === 401 ? 'unauthorized' : s === 403 ? 'forbidden' : s === 409 ? 'conflict' : s === 404 ? 'not-found' : [400, 413, 415].includes(s) ? 'invalid' : 'unavailable'); }
    try { if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')) throw Error(); return parse(await response.json()); }
    catch { throw new ApiFailure(503, method === 'POST' ? 'outcome-unknown' : 'unavailable'); }
  }
  return {
    recordArrival(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.patientId) || !(ARRIVAL_GRADES as readonly string[]).includes(input.arrivalCondition) ||
          !input.patientWords.trim() || input.patientWords.length > 4000 || input.patientWords.includes('\0')) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/arrivals', parseArrival, input, csrf);
    },
    pending: () => call('GET', '/arrivals/pending', parsePending),
    openCases(patientId) {
      if (!UUID.test(patientId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('GET', '/clinical/patients/' + encodeURIComponent(patientId) + '/open-cases', parseOpenCases);
    },
    startEncounter(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/encounter-start', parseEncounterStarted, input, csrf);
    },
    exitVisit(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/exit', parseVisitExited, input, csrf);
    },
    personalFields(patientId) { return call('GET', '/patients/' + patientId + '/personal-fields', parsePersonalFields); },
    personalEditHistory(patientId) { return call('GET', '/patients/' + patientId + '/personal-edits', parsePersonalEditHistory); },
    pendingCorrections() { return call('GET', '/visits/prescription/pending-corrections', parsePendingCorrections); },
    pastVisits(patientId) { return call('GET', '/clinical/patients/' + patientId + '/past-visits', parsePastVisits); },
    cancelledVisits(patientId) { return call('GET', '/clinical/patients/' + patientId + '/cancelled-visits', parseCancelledVisits); },
    cancellationRecord(visitId) { return call('GET', '/visits/' + visitId + '/cancellation', parseCancellationRecord); },
    cancelVisit(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId) || !input.reason.trim() || input.reason.length > 1000) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/cancel', parseVisitCancelled, input, csrf);
    },
    editPatientPersonal(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.patientId) || !input.reason.trim() || input.reason.length > 1000 || !Object.keys(input.changes).length) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/patients/personal-edit', parsePatientPersonalEdited, input, csrf);
    },
    opSearch(query) {
      const q = query.normalize('NFC').trim(); const cpn = /^(?:CPN-)?[1-9][0-9]{0,18}$/i.test(q);
      if (!cpn && (q.length < 2 || q.length > 80)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('GET', '/operational/patients?mode=' + (cpn ? 'cpn' : 'name') + '&value=' + encodeURIComponent(q), parseOpPatients);
    },
    opCases(patientId) {
      if (!UUID.test(patientId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('GET', '/operational/patients/' + encodeURIComponent(patientId) + '/cases', parseOpCases);
    },
    opExitable: () => call('GET', '/visits/exitable', parseOpExitable),
    registerPatient(input, csrf) {
      let body: Registration;
      // Same shape the server's registrationBody accepts: five fields, no history, no extra key.
      try { body = parseRegistration(input); } catch { return Promise.reject(new ApiFailure(400, 'invalid')); }
      return call('POST', '/patients', parsePatient, body, csrf, 201);
    },
    myCapabilities: () => call('GET', '/me/capabilities', parseMyCapabilities),
    opCounter: () => call('GET', '/operational/counter', parseOpCounter),
    opPending: () => call('GET', '/operational/arrivals/pending', parseOpPending),
    saveConsultation(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/consultation', parseConsultationSaved, input, csrf);
    },
    reviseConsultation(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', input.necessity !== undefined ? '/visits/consultation/revise-exception' : '/visits/consultation/revise', parseConsultationRevised, input, csrf);
    },
    getConsultationHistory(visitId) {
      if (!UUID.test(visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('GET', '/visits/' + encodeURIComponent(visitId) + '/consultation/history', parseConsultationHistory);
    },
    async getConsultation(visitId) {
      if (!UUID.test(visitId)) throw new ApiFailure(400, 'invalid');
      try { return await call('GET', '/visits/' + encodeURIComponent(visitId) + '/consultation', parseSavedConsultation); }
      catch (e) { if (e instanceof ApiFailure && e.kind === 'not-found') return null; throw e; }
    },
    async getPrescription(visitId) {
      if (!UUID.test(visitId)) throw new ApiFailure(400, 'invalid');
      try { return await call('GET', '/visits/' + encodeURIComponent(visitId) + '/prescription', parseRxView); }
      catch (e) { if (e instanceof ApiFailure && e.kind === 'not-found') return null; throw e; }
    },
    saveRxDraft(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/prescription/draft', parseRxCommitted, input, csrf);
    },
    continueRxException(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/prescription/continue-exception', parseRxCommitted, input, csrf);
    },
    newRxVersion(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', input.necessity !== undefined ? '/visits/prescription/new-version-exception' : '/visits/prescription/new-version', parseRxCommitted, input, csrf);
    },
    authorizeRx(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.visitId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/prescription/authorize', parseRxCommitted, input, csrf);
    },
    startVisit(input, csrf) {
      if (!UUID.test(input.operationId) || !UUID.test(input.caseId) || !UUID.test(input.arrivalId)) return Promise.reject(new ApiFailure(400, 'invalid'));
      return call('POST', '/visits/start', parseStarted, input, csrf);
    },
  };
}
