import React, { useEffect, useRef, useState } from 'react';
import type { ClinicPatient } from '../integration/clinic-boundary';
import type { ConnectedPatientSession } from '../integration/connected-patient-session';
import { ApiFailure } from '../integration/web-api-client';
import { ConsultationPanel } from './ConsultationPanel';
import { PrescriptionPanel } from './PrescriptionPanel';
import { ARRIVAL_GRADES, createWorkflowApi, type ArrivalGrade, type CancellationRecord, type CancelledVisitRow, type PastVisitRow, type OpenCase, type PendingArrival } from '../integration/workflow-api';
import { PRIMARY, SECONDARY } from './actionStyles';
const GRADE_AR: Record<ArrivalGrade, string> = { 'Normal': 'عادي', 'Moderately Unwell': 'تعبان بدرجة متوسطة', 'Severely Unwell': 'تعبان بشدة' };
const MSG: Record<string, [string, string]> = {
  'has-consultation': ['لا يمكن إلغاء زيارة لها كشف محفوظ. صحّح الكشف بمسار التصحيح المعتمد.', 'A visit with a saved consultation cannot be cancelled. Correct it through the approved correction flow.'],
  'no-consultation': ['لا يمكن تسجيل الخروج قبل حفظ الكشف. احفظ محتوى الكشف أولًا.', 'Patient exit cannot be recorded before the consultation is saved. Save the consultation first.'],
  conflict: ['العملية متعارضة مع الحالة الحالية (لا يوجد يوم مفتوح، أو الوصول استُخدم، أو الحالة لا تخص المريض، أو للحالة زيارة بالفعل في يوم العيادة هذا فتُكمَّل نفس الزيارة).', 'This conflicts with the current state (no open day, arrival already used, the case belongs to another patient, or the case already has a visit today so continue that visit).'],
  forbidden: ['غير مسموح بهذه العملية.', 'This action is not allowed.'],
  'outcome-unknown': ['لم نتأكد من النتيجة. أعد نفس الطلب، فلن يتكرر.', 'The outcome is not confirmed. Retry the same request; it will not duplicate.'],
};
// Doctor surface for the protected clinic. Records an arrival (grade + the patient's own words), lists pending arrivals,
// and starts a Visit from one. It records no diagnosis, treatment or clinical decision.
function CancellationHistory({ api, visitId, ar }: { api: { cancellationRecord(id: string): Promise<CancellationRecord> }; visitId: string; ar: boolean }) {
  const [rec, setRec] = useState<CancellationRecord | null>(null); const [err, setErr] = useState(false);
  useEffect(() => { setRec(null); setErr(false); api.cancellationRecord(visitId).then(setRec).catch(() => setErr(true)); }, [visitId]);
  if (err) return <div className="text-sm mt-1">{ar ? 'تعذّر تحميل سجل الإلغاء.' : 'The cancellation record could not be loaded.'}</div>;
  if (!rec) return null;
  return <div className="text-sm mt-1" aria-label={ar ? 'سجل الإلغاء (للطبيب فقط)' : 'Cancellation record (Doctor only)'}><strong>{ar ? 'سجل الإلغاء (للطبيب فقط)' : 'Cancellation record (Doctor only)'}</strong>
    <div>{ar ? 'السبب: ' : 'Reason: '}{rec.reason}</div><div>{ar ? 'ألغاها: ' : 'Cancelled by: '}{rec.cancelledBy}</div><div>{ar ? 'الوقت: ' : 'At: '}{clinicTime(rec.cancelledAt, ar)}</div></div>;
}
const clinicTime = (iso: string, ar: boolean) => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso; return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(d) + ' (Africa/Cairo)'; };
function PastVisitsList({ api, patientId, csrf, language, refresh, ar }: { api: { pastVisits(id: string): Promise<PastVisitRow[]> }; patientId: string; csrf: string; language: 'ar' | 'en'; refresh: string; ar: boolean }) {
  const [rows, setRows] = useState<PastVisitRow[] | null>(null); const [err, setErr] = useState(false); const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { setErr(false); setOpen(null); api.pastVisits(patientId).then(setRows).catch(() => { setRows(null); setErr(true); }); }, [patientId, refresh]);
  const title = ar ? 'زيارات الأيام المقفولة (للطبيب فقط)' : 'Visits of closed days (Doctor only)';
  if (err) return <section className="mt-3 text-sm" aria-label={title}><strong>{title}</strong><div>{ar ? 'تعذّر تحميل الزيارات.' : 'The visits could not be loaded.'}</div></section>;
  if (!rows) return null;
  return <section className="mt-3 text-sm" aria-label={title}><strong>{title}</strong>
    {rows.length === 0 ? <div>{ar ? 'لا توجد زيارات منتهية في أيام مقفولة لهذا المريض.' : 'No ended visits on closed days for this patient.'}</div>
      : <ul className="space-y-2">{rows.map(r => <li key={r.visitId} style={{ overflowWrap: 'anywhere' }}><div>{r.workingDate} · {r.caseSummary.slice(0, 60)} · {r.editPeriod === 'WITHIN_72H' ? (ar ? 'داخل مهلة التعديل (٧٢ ساعة)' : 'inside the 72-hour edit period') : (ar ? 'انتهت المهلة: تصحيح استثنائي فقط' : 'period over: exceptional correction only')}</div>
        <button type="button" className="mt-1 px-3 py-1 rounded-lg border" aria-expanded={open === r.visitId} onClick={() => setOpen(open === r.visitId ? null : r.visitId)}>{open === r.visitId ? (ar ? 'إخفاء' : 'Hide') : (ar ? 'فتح للمراجعة والتصحيح' : 'Open to review and correct')}</button>
        {open === r.visitId && <div>{r.hasConsultation && <ConsultationPanel key={'pc' + r.visitId} visitId={r.visitId} csrf={csrf} language={language} onSaved={() => undefined} />}<PrescriptionPanel key={'pr' + r.visitId} visitId={r.visitId} csrf={csrf} language={language} visitStatus="EXITED" /></div>}</li>)}</ul>}</section>;
}
function CancelledVisitsList({ api, patientId, refresh, ar }: { api: { cancelledVisits(id: string): Promise<CancelledVisitRow[]> }; patientId: string; refresh: string; ar: boolean }) {
  const [rows, setRows] = useState<CancelledVisitRow[] | null>(null); const [err, setErr] = useState(false);
  useEffect(() => { setErr(false); api.cancelledVisits(patientId).then(setRows).catch(() => { setRows(null); setErr(true); }); }, [patientId, refresh]);
  const title = ar ? 'الزيارات الملغاة (للطبيب فقط)' : 'Cancelled visits (Doctor only)';
  if (err) return <section className="mt-3 text-sm" aria-label={title}><strong>{title}</strong><div>{ar ? 'تعذّر تحميل الزيارات الملغاة.' : 'The cancelled visits could not be loaded.'}</div></section>;
  if (!rows) return null;
  return <section className="mt-3 text-sm" aria-label={title}><strong>{title}</strong>
    {rows.length === 0 ? <div>{ar ? 'لا توجد زيارات ملغاة لهذا المريض.' : 'No cancelled visits for this patient.'}</div>
      : <ul className="space-y-1 mt-1">{rows.map(r => <li key={r.visitId}><details className="border rounded p-2"><summary><bdi dir="ltr">{r.workingDate}</bdi> — <bdi>{r.caseSummary.slice(0, 40)}</bdi> — <bdi dir="ltr">{clinicTime(r.cancelledAt, ar)}</bdi></summary>
        <div>{ar ? 'السبب: ' : 'Reason: '}{r.reason}</div>
        <div>{ar ? 'ألغاها: ' : 'Cancelled by: '}{r.cancelledByRole === 'Doctor' ? (ar ? 'الطبيب' : 'Doctor') : r.cancelledByRole === 'Nurse' ? (ar ? 'الممرض' : 'Nurse') : (ar ? 'غير معروف' : 'Unknown')} <span className="opacity-70">({ar ? 'مرجع التدقيق: ' : 'audit reference: '}<bdi dir="ltr">{r.cancelledBy}</bdi>)</span></div>
        <div>{ar ? 'الوقت: ' : 'At: '}<bdi dir="ltr">{clinicTime(r.cancelledAt, ar)}</bdi></div>
        <div>{ar ? 'حالتها قبل الإلغاء: ' : 'Status before cancelling: '}{r.statusBefore === 'WITH_DOCTOR' ? (ar ? 'مع الطبيب' : 'With the Doctor') : (ar ? 'بانتظار الطبيب' : 'Awaiting the Doctor')}</div></details></li>)}</ul>}</section>;
}
// A Case's day slot is held while its Visit today is live, or ended by Exit WITH an authorized prescription.
// A cancelled Visit, or an Exit with no authorized prescription, leaves the slot free (migration 023).
const slotHeld = (c?: OpenCase | null) => !!c?.visitToday && c.visitToday.encounterStatus !== 'CANCELLED' && c.visitToday.blocksReplacement !== false;
export function ArrivalVisitPanel({ patient, model, language, refresh = 0 }: { patient: ClinicPatient | null; model: ConnectedPatientSession; language: 'ar' | 'en'; refresh?: number }) {
  const ar = language === 'ar'; const api = useRef(createWorkflowApi(window.location.origin)).current;
  const [grade, setGrade] = useState<ArrivalGrade>('Normal'); const [words, setWords] = useState('');
  const [pending, setPending] = useState<PendingArrival[] | null>(null); const [cases, setCases] = useState<OpenCase[]>([]);
  const [picked, setPicked] = useState<string>(''); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const [done, setDone] = useState('');
  const arrivalOp = useRef<string | null>(null); const encounterOp = useRef<{ key: string; id: string } | null>(null); const startOp = useRef<{ key: string; id: string } | null>(null);
  const session = model.getSnapshot().session; const csrf = session.session?.csrf ?? ''; const isDoctor = session.state === 'authenticated' && session.session?.role === 'Doctor';
  const fail = (e: unknown) => setNotice(e instanceof ApiFailure ? e.kind : 'unavailable');
  const reload = async () => { try { setPending(await api.pending()); } catch (e) { setPending(null); fail(e); } };
  useEffect(() => { if (isDoctor) void reload(); }, [isDoctor]);
  // `refresh` changes when a Case was just created in the panel above, so the list here never keeps saying "no open case".
  useEffect(() => { setCases([]); setPicked(''); if (isDoctor && patient) api.openCases(patient.patientId).then(c => { setCases(c); setPicked(c.length === 1 ? c[0].caseId : ''); }).catch(fail); }, [patient?.patientId, isDoctor, refresh]);
  if (!isDoctor) return null;
  const mine = pending?.filter(p => patient && p.patientId === patient.patientId) ?? [];
  async function record() {
    if (busy || !patient || !words.trim()) return; setBusy(true); setNotice(''); setDone('');
    arrivalOp.current ??= crypto.randomUUID();
    try { await api.recordArrival({ operationId: arrivalOp.current, patientId: patient.patientId, arrivalCondition: grade, patientWords: words }, csrf);
      arrivalOp.current = null; setWords(''); setDone(ar ? 'تم تسجيل الوصول. لم تبدأ زيارة بعد.' : 'Arrival recorded. No visit has started yet.'); await reload(); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function beginEncounter(visitId: string) {
    if (busy) return; setBusy(true); setNotice(''); setDone('');
    encounterOp.current ??= { key: visitId, id: crypto.randomUUID() }; if (encounterOp.current.key !== visitId) encounterOp.current = { key: visitId, id: crypto.randomUUID() };
    try { await api.startEncounter({ operationId: encounterOp.current.id, visitId }, csrf); encounterOp.current = null;
      setDone(ar ? 'بدأ الكشف. الحالة الآن مع الطبيب. لم يُسجَّل أي محتوى طبي.' : 'Encounter started. Status is now With the Doctor. No clinical content was recorded.'); if (patient) setCases(await api.openCases(patient.patientId)); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  const exitOp = useRef<{ key: string; id: string } | null>(null);
  async function exitVisit(visitId: string) {
    if (busy) return; setBusy(true); setNotice(''); setDone('');
    try {
      if (!(await api.getConsultation(visitId))) { setNotice('no-consultation'); return; }
      if (exitOp.current?.key !== visitId) exitOp.current = { key: visitId, id: crypto.randomUUID() };
      await api.exitVisit({ operationId: exitOp.current.id, visitId }, csrf); exitOp.current = null;
      setDone(ar ? 'تم تسجيل خروج المريض. انتهت الزيارة. تصحيح الكشف يظل متاحًا للطبيب بحسب المهلة.' : 'Patient exit recorded. The visit has ended. The Doctor can still correct the consultation within the correction rules.');
      if (patient) setCases(await api.openCases(patient.patientId));
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  const cancelOp = useRef<{ key: string; id: string } | null>(null); const [cancelFor, setCancelFor] = useState<string | null>(null); const [reason, setReason] = useState('');
  async function cancelVisit(visitId: string) {
    if (busy || !reason.trim()) return; setBusy(true); setNotice(''); setDone('');
    try {
      if (await api.getConsultation(visitId)) { setNotice('has-consultation'); return; }
      const key = visitId + '\u0000' + reason; if (cancelOp.current?.key !== key) cancelOp.current = { key, id: crypto.randomUUID() };
      await api.cancelVisit({ operationId: cancelOp.current.id, visitId, reason }, csrf); cancelOp.current = null; setCancelFor(null); setReason('');
      setDone(ar ? 'أُلغيت الزيارة. السبب واسمك ووقت الإلغاء محفوظة، ولم يُحذف شيء.' : 'Visit cancelled. The reason, who cancelled and when are kept; nothing was deleted.');
      if (patient) setCases(await api.openCases(patient.patientId));
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function start(a: PendingArrival) {
    if (busy || !picked) return; setBusy(true); setNotice(''); setDone('');
    const key = a.arrivalId + ':' + picked; if (startOp.current?.key !== key) startOp.current = { key, id: crypto.randomUUID() };
    try { await api.startVisit({ operationId: startOp.current.id, caseId: picked, arrivalId: a.arrivalId }, csrf);
      startOp.current = null; setDone(ar ? 'بدأت الزيارة (بانتظار الطبيب). المنفّذ مسجّل.' : 'Visit started (awaiting the Doctor). The person who started it is recorded.'); await reload(); if (patient) setCases(await api.openCases(patient.patientId)); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  return <section dir={ar ? 'rtl' : 'ltr'} className="theme-panel rounded-xl p-4 mb-4" aria-label={ar ? 'الوصول وبدء الزيارة' : 'Arrival and visit start'}>
    <h2 className="font-bold">{ar ? 'تسجيل الوصول وبدء الزيارة' : 'Record arrival and start a visit'}</h2>
    <p className="text-sm opacity-80 mb-2">{ar ? 'الوصول خطوة منفصلة عن بدء الزيارة. هنا بيانات الاستقبال فقط، بكلام المريض، بدون تشخيص أو علاج.' : 'Arrival is separate from starting the visit. Intake only, in the patient\'s own words: no diagnosis or treatment.'}</p>
    <p className="text-sm">{patient ? `${patient.name} — ${patient.clinicPatientNumber}` : ar ? 'اختر مريضًا من الدليل أولًا.' : 'Select a patient from the directory first.'}</p>
    <fieldset disabled={busy || !patient} className="my-2"><legend className="text-sm">{ar ? 'حالة المريض عند الوصول' : 'Condition on arrival'}</legend>
      <div className="flex flex-wrap gap-2">{ARRIVAL_GRADES.map(g => <button type="button" key={g} aria-pressed={grade === g} onClick={() => setGrade(g)} className="px-3 py-1 rounded-lg border text-sm">{ar ? GRADE_AR[g] : g}</button>)}</div></fieldset>
    <label className="block text-sm">{ar ? 'شكوى المريض بكلامه' : 'Patient\'s own words'}
      <textarea value={words} maxLength={4000} disabled={busy || !patient} onChange={e => { setWords(e.target.value); arrivalOp.current = null; }} className="block w-full border rounded p-2 mt-1" rows={2} /></label>
    <button type="button" disabled={busy || !patient || !words.trim()} onClick={() => void record()} className={PRIMARY}>{ar ? 'سجّل الوصول فقط' : 'Record arrival only'}</button>
    <h3 className="font-semibold mt-4">{ar ? 'وصول بانتظار بدء الزيارة' : 'Arrivals waiting for a visit'}</h3>
    {pending === null ? <p className="text-sm">{ar ? 'تعذر تحميل القائمة.' : 'The list could not be loaded.'}</p>
      : mine.length === 0 ? <p className="text-sm opacity-70">{patient ? (ar ? 'لا وصول معلّق لهذا المريض.' : 'No pending arrival for this patient.') : (ar ? 'اختر مريضًا.' : 'Select a patient.')}</p>
      : <>
        <label className="block text-sm">{ar ? 'الحالة التي تبدأ فيها الزيارة' : 'Case for the visit'}
          <select value={picked} onChange={e => setPicked(e.target.value)} className="block border rounded p-1 mt-1"><option value="">{ar ? '— اختر حالة —' : '— choose a case —'}</option>
            {cases.map(c => <option key={c.caseId} value={c.caseId}>{c.problemSummary.slice(0, 60)}{c.visitToday ? (c.visitToday.encounterStatus === 'CANCELLED' ? (ar ? ' — زيارة ملغاة اليوم' : ' — cancelled visit today') : !c.visitToday.blocksReplacement ? (ar ? ' — خرجت من غير روشتة معتمدة' : ' — exited without an authorized prescription') : (ar ? ' — لها زيارة اليوم' : ' — visit today')) : ''}</option>)}</select></label>

        {cases.length === 0 && <p className="text-sm">{ar ? 'لا توجد حالة مفتوحة. أنشئ الحالة أولًا.' : 'No open case. Create the case first.'}</p>}
        <ul className="space-y-2 mt-2">{mine.map(a => <li key={a.arrivalId} className="border rounded p-2 text-sm">
          <div><b>{ar ? GRADE_AR[a.arrivalCondition] : a.arrivalCondition}</b> — {a.patientWords}</div>
          <button type="button" disabled={busy || !picked || slotHeld(cases.find(c => c.caseId === picked))} onClick={() => void start(a)} className={PRIMARY}>{ar ? 'ابدأ الزيارة' : 'Start visit'}</button></li>)}</ul></>}
    {cases.filter(c => c.visitToday).map(c => { const v = c.visitToday!; return <div key={c.caseId} role="status" className="border rounded p-2 mt-3 text-sm"><strong>{ar ? 'لهذه الحالة زيارة بدأت اليوم' : 'This case has a visit today'}: {c.problemSummary.slice(0, 40)}</strong>
      <div>{ar ? 'الحالة: ' : 'Status: '}{v.encounterStatus === 'AWAITING_DOCTOR' ? (ar ? 'بانتظار الطبيب' : 'Awaiting the Doctor') : v.encounterStatus === 'WITH_DOCTOR' ? (ar ? 'مع الطبيب' : 'With the Doctor') : v.encounterStatus === 'EXITED' ? (ar ? 'خرج المريض' : 'Exited') : v.encounterStatus === 'CANCELLED' ? (ar ? 'ملغاة' : 'Cancelled') : v.encounterStatus} · {ar ? GRADE_AR[v.arrivalCondition] : v.arrivalCondition}</div><div>{v.patientWords}</div>{v.encounterStatus === 'CANCELLED' && <CancellationHistory api={api} visitId={v.visitId} ar={ar} />}
      {(v.encounterStatus === 'AWAITING_DOCTOR' || v.encounterStatus === 'WITH_DOCTOR') && (cancelFor === v.visitId
        ? <div className="mt-2 border rounded p-2"><label className="block text-sm">{ar ? 'سبب الإلغاء (مطلوب)' : 'Reason for cancelling (required)'}<textarea value={reason} maxLength={1000} disabled={busy} onChange={e => setReason(e.target.value)} className="block w-full border rounded p-2 mt-1" rows={2} /></label>
            <button type="button" disabled={busy || !reason.trim()} onClick={() => void cancelVisit(v.visitId)} className="mt-1 px-3 py-1 rounded-lg border">{ar ? 'أكّد إلغاء الزيارة' : 'Confirm cancel visit'}</button>
            <button type="button" disabled={busy} onClick={() => { setCancelFor(null); setReason(''); }} className="mt-1 mx-2 px-3 py-1 rounded-lg border">{ar ? 'تراجع' : 'Back'}</button></div>
        : <button type="button" disabled={busy} onClick={() => { setCancelFor(v.visitId); setReason(''); setNotice(''); }} className="mt-2 px-3 py-1 rounded-lg border block">{ar ? 'إلغاء الزيارة (الطبيب)' : 'Cancel visit (Doctor)'}</button>)}
      {v.encounterStatus === 'AWAITING_DOCTOR' && <button type="button" disabled={busy} onClick={() => void beginEncounter(v.visitId)} className={PRIMARY}>{ar ? 'ابدأ الكشف (الطبيب)' : 'Start encounter (Doctor)'}</button>}{(v.encounterStatus === 'WITH_DOCTOR' || v.encounterStatus === 'EXITED') && <ConsultationPanel key={v.visitId} visitId={v.visitId} csrf={csrf} language={language} onSaved={() => { setDone(''); setNotice(''); }} />}{(v.encounterStatus === 'WITH_DOCTOR' || v.encounterStatus === 'EXITED') && <PrescriptionPanel key={'rx' + v.visitId} visitId={v.visitId} csrf={csrf} language={language} visitStatus={v.encounterStatus === 'EXITED' ? 'EXITED' : 'WITH_DOCTOR'} />}{v.encounterStatus === 'WITH_DOCTOR' && <div className="mt-2"><button type="button" disabled={busy} onClick={() => void exitVisit(v.visitId)} className={PRIMARY}>{ar ? 'سجّل خروج المريض' : 'Record patient exit'}</button><p className="text-xs opacity-70">{ar ? 'ينهي الزيارة فقط. يتطلب كشفًا محفوظًا ويومًا مفتوحًا. لا يلغي حق تصحيح الكشف.' : 'Ends the visit only. Needs a saved consultation and an open day. It does not remove the right to correct the consultation.'}</p></div>}</div>; })}
    {isDoctor && patient && <PastVisitsList api={api} patientId={patient.patientId} csrf={csrf} language={language} refresh={done} ar={ar} />}
    {isDoctor && patient && <CancelledVisitsList api={api} patientId={patient.patientId} refresh={done} ar={ar} />}
    {done && <p role="status" className="text-sm mt-2">{done}</p>}
    {notice && <p role="alert" className="text-sm mt-2">{MSG[notice]?.[ar ? 0 : 1] ?? (ar ? 'تعذر تنفيذ العملية.' : 'The action could not be completed.')}</p>}
  </section>;
}
