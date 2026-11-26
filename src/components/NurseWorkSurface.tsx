import React, { useEffect, useRef, useState } from 'react';
import { NursePersonalEdit } from './PatientPersonalEdit';
import { ApiFailure } from '../integration/web-api-client';
import type { SessionView } from '../integration/session-coordinator';
import { ARRIVAL_GRADES, createWorkflowApi, type ArrivalGrade, type OpCase, type OpPatient, type OpPending, type OpExitable } from '../integration/workflow-api';
const GRADE_AR: Record<ArrivalGrade, string> = { 'Normal': 'عادي', 'Moderately Unwell': 'تعبان بدرجة متوسطة', 'Severely Unwell': 'تعبان بشدة' };
const MSG: Record<string, [string, string]> = {
  forbidden: ['هذه العملية غير مفوّضة لك من الطبيب.', 'The Doctor has not delegated this action to you.'],
  conflict: ['لا يوجد يوم عيادة مفتوح، أو الوصول استُخدم، أو لهذه الحالة زيارة بالفعل اليوم (تُكمَّل نفس الزيارة عند الطبيب).', 'No open clinic day, the arrival is already used, or this case already has a visit today (the Doctor continues that visit).'],
  'outcome-unknown': ['لم نتأكد من النتيجة. أعد نفس الطلب، فلن يتكرر.', 'The outcome is not confirmed. Retry the same request; it will not duplicate.'],
};
// Nurse working surface. Operational only: registers arrivals and starts visits under explicit Doctor delegations.
// It shows patient name/CPN, case title/date and today's pending arrivals; it never shows or writes anything clinical. Personal-data edit appears only with the explicit PATIENT_PERSONAL_EDIT grant.
export function NurseWorkSurface({ view, onSignOut, language, onToggleLanguage }: { view: SessionView; onSignOut: () => void; language: 'ar' | 'en'; onToggleLanguage?: () => void }) {
  const ar = language === 'ar'; const api = useRef(createWorkflowApi(window.location.origin)).current; const csrf = view.session?.csrf ?? '';
  const [q, setQ] = useState(''); const [found, setFound] = useState<OpPatient[] | null>(null); const [patient, setPatient] = useState<OpPatient | null>(null);
  const [cases, setCases] = useState<OpCase[]>([]); const [pending, setPending] = useState<OpPending[] | null>(null); const [picked, setPicked] = useState('');
  const [grade, setGrade] = useState<ArrivalGrade>('Normal'); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const [done, setDone] = useState('');
  const [exitable, setExitable] = useState<OpExitable[] | null>(null); const exitOp = useRef<{ key: string; id: string } | null>(null);
  const reloadExit = async () => { try { setExitable(await api.opExitable()); } catch { setExitable(null); } };
  useEffect(() => { void reloadExit(); }, []);
  async function exitPatient(v: OpExitable) {
    if (busy) return; setBusy(true); setNotice(''); setDone('');
    if (exitOp.current?.key !== v.visitId) exitOp.current = { key: v.visitId, id: crypto.randomUUID() };
    try { await api.exitVisit({ operationId: exitOp.current.id, visitId: v.visitId }, csrf); exitOp.current = null;
      setDone(ar ? 'تم تسجيل خروج المريض. اسمك مسجّل كمن سجّله.' : 'Patient exit recorded. You are recorded as who recorded it.'); await reloadExit(); }
    catch (e) { fail(e); await reloadExit(); } finally { setBusy(false); }
  }
  const arrivalOp = useRef<string | null>(null); const startOp = useRef<{ key: string; id: string } | null>(null);
  const fail = (e: unknown) => setNotice(e instanceof ApiFailure ? e.kind : 'unavailable');
  const reload = async () => { try { setPending(await api.opPending()); } catch (e) { setPending(null); fail(e); } };
  useEffect(() => { void reload(); }, []);
  useEffect(() => { setCases([]); setPicked(''); if (patient) api.opCases(patient.patientId).then(c => { setCases(c); setPicked(c.length === 1 ? c[0].caseId : ''); }).catch(fail); }, [patient?.patientId]);
  async function search() { setNotice(''); setDone(''); try { setFound((await api.opSearch(q)).patients); } catch (e) { setFound(null); fail(e); } }
  async function record() {
    if (busy || !patient || !words.trim()) return; setBusy(true); setNotice(''); setDone(''); arrivalOp.current ??= crypto.randomUUID();
    try { await api.recordArrival({ operationId: arrivalOp.current, patientId: patient.patientId, arrivalCondition: grade, patientWords: words }, csrf);
      arrivalOp.current = null; setWords(''); setDone(ar ? 'تم تسجيل الوصول. لم تبدأ زيارة بعد.' : 'Arrival recorded. No visit has started yet.'); await reload(); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function start(a: OpPending) {
    if (busy || !picked) return; setBusy(true); setNotice(''); setDone('');
    const key = a.arrivalId + ':' + picked; if (startOp.current?.key !== key) startOp.current = { key, id: crypto.randomUUID() };
    try { await api.startVisit({ operationId: startOp.current.id, caseId: picked, arrivalId: a.arrivalId }, csrf);
      startOp.current = null; setDone(ar ? 'بدأت الزيارة (بانتظار الطبيب). اسمك مسجّل كمن بدأها.' : 'Visit started (awaiting the Doctor). You are recorded as who started it.'); await reload(); }
    catch (e) { fail(e); } finally { setBusy(false); }
  }
  const t = (a: string, e: string) => ar ? a : e; const mine = pending?.filter(p => patient && p.patientId === patient.patientId) ?? [];
  return <main dir={ar ? 'rtl' : 'ltr'} aria-label={t('شاشة عمل الممرض', 'Nurse work surface')} className="min-h-screen theme-canvas theme-text-primary px-4 py-6 max-w-xl mx-auto">
    <header className="flex justify-between items-center mb-4"><h1 className="text-xl font-bold">{t('عيادة د. انس — الممرض', 'Dr. Anas Clinic — Nurse')}</h1>
      <div className="flex gap-2">{onToggleLanguage && <button type="button" className="px-3 py-1 rounded-lg border text-sm" onClick={onToggleLanguage}>{ar ? 'English' : 'العربية'}</button>}
      <button type="button" className="px-3 py-1 rounded-lg border text-sm" onClick={onSignOut}>{t('خروج', 'Sign out')}</button></div></header>
    <p className="text-sm opacity-80 mb-3">{t('عمل تشغيلي فقط بحسب ما فوّضه الطبيب: وصول المريض وبدء الزيارة وتسجيل خروج المريض (لمن فوّضه الطبيب لها بالعرض التشغيلي والخروج معًا). لا تشخيص ولا علاج ولا سجل مرضي.', 'Operational work only, as delegated by the Doctor: patient arrival, visit start and patient exit (exit needs both the operational view and exit delegations). No diagnosis, treatment or medical history.')}</p>
    <section className="theme-panel rounded-xl p-4 mb-4"><h2 className="font-semibold">{t('ابحث عن المريض', 'Find the patient')}</h2>
      <form className="flex gap-2 mt-2" onSubmit={e => { e.preventDefault(); void search(); }}>
        <input className="flex-1 border rounded p-2" value={q} onChange={e => setQ(e.target.value)} maxLength={80} placeholder={t('الاسم أو رقم CPN', 'Name or CPN')} />
        <button type="submit" className="px-3 py-1 rounded-lg border">{t('بحث', 'Search')}</button></form>
      {found && (found.length === 0 ? <p className="text-sm mt-2">{t('لا يوجد مريض مطابق.', 'No matching patient.')}</p> :
        <ul className="mt-2 space-y-1">{found.map(p => <li key={p.patientId}><button type="button" className="w-full text-start border rounded p-2" onClick={() => { setPatient(p); setDone(''); setNotice(''); }}>{p.name} — {p.patientNumber}</button></li>)}</ul>)}</section>
    {patient && <section className="theme-panel rounded-xl p-4 mb-4"><h2 className="font-semibold">{patient.name} — {patient.patientNumber}</h2>
      <p className="text-sm mt-2">{t('حالة المريض عند الوصول', 'Condition on arrival')}</p>
      <div className="flex flex-wrap gap-2 mt-1">{ARRIVAL_GRADES.map(g => <button key={g} type="button" aria-pressed={grade === g} onClick={() => setGrade(g)} className={'px-3 py-1 rounded-lg border ' + (grade === g ? 'font-bold' : '')}>{ar ? GRADE_AR[g] : g}</button>)}</div>
      <label className="block mt-3 text-sm">{t('شكوى المريض بكلامه', "The patient's own words")}<textarea className="block w-full border rounded p-2 mt-1" rows={3} maxLength={4000} value={words} onChange={e => setWords(e.target.value)} /></label>
      <button type="button" disabled={busy || !words.trim()} onClick={() => void record()} className="mt-2 px-3 py-1 rounded-lg border">{t('سجّل الوصول فقط', 'Record arrival only')}</button>
      <h3 className="font-semibold mt-4">{t('وصول بانتظار بدء الزيارة', 'Arrivals waiting for a visit')}</h3>
      {mine.length === 0 ? <p className="text-sm">{t('لا وصول معلّق لهذا المريض.', 'No pending arrival for this patient.')}</p> : <>
        <label className="block text-sm mt-1">{t('الحالة التي تبدأ فيها الزيارة', 'Case for the visit')}
          <select value={picked} onChange={e => setPicked(e.target.value)} className="block border rounded p-1 mt-1"><option value="">{t('— اختر حالة —', '— choose a case —')}</option>
            {cases.map(c => <option key={c.caseId} value={c.caseId}>{c.title.slice(0, 60)} · {c.openedAt.slice(0, 10)}</option>)}</select></label>
        <ul className="mt-2 space-y-2">{mine.map(a => <li key={a.arrivalId} className="border rounded p-2 text-sm"><strong>{ar ? GRADE_AR[a.arrivalCondition] : a.arrivalCondition}</strong> — {a.patientWords}
          <button type="button" disabled={busy || !picked} onClick={() => void start(a)} className="block mt-1 px-3 py-1 rounded-lg border">{t('ابدأ الزيارة', 'Start visit')}</button></li>)}</ul></>}
    </section>}
    {patient && <div className="mb-4"><NursePersonalEdit patientId={patient.patientId} csrf={csrf} language={language} /></div>}
    {exitable && <section aria-label={t('خروج المرضى', 'Patient exit')} className="theme-panel rounded-xl p-4 mb-4"><h2 className="font-semibold">{t('جاهزون للخروج', 'Ready to exit')}</h2>
      <p className="text-sm opacity-80">{t('زيارات حفظ الطبيب كشفها. لا تُعرض تفاصيل الكشف.', 'Visits whose consultation the Doctor has saved. No consultation details are shown.')}</p>
      {exitable.length === 0 ? <p className="text-sm mt-2">{t('لا توجد زيارة جاهزة للخروج.', 'No visit is ready to exit.')}</p> :
        <ul className="mt-2 space-y-2">{exitable.map(v => <li key={v.visitId} className="border rounded p-2 text-sm"><strong>{v.patientName}</strong> — {v.patientNumber}
          <button type="button" disabled={busy} onClick={() => void exitPatient(v)} className="block mt-1 px-3 py-1 rounded-lg border">{t('سجّل خروج المريض', 'Record patient exit')}</button></li>)}</ul>}</section>}
    {done && <p role="status" className="mb-2">{done}</p>}
    {notice && <p role="alert" className="theme-status-danger">{MSG[notice]?.[ar ? 0 : 1] ?? t('تعذر إتمام الطلب.', 'Request did not complete.')}</p>}
  </main>;
}
