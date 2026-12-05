import React, { useEffect, useRef, useState } from 'react';
import { NursePersonalEdit } from './PatientPersonalEdit';
import { ApiFailure } from '../integration/web-api-client';
import type { SessionView } from '../integration/session-coordinator';
import { ARRIVAL_GRADES, createWorkflowApi, type ArrivalGrade, type OpCase, type OpPatient, type OpPending, type OpExitable, type OpCounter } from '../integration/workflow-api';
const GRADE_AR: Record<ArrivalGrade, string> = { 'Normal': 'عادي', 'Moderately Unwell': 'تعبان بدرجة متوسطة', 'Severely Unwell': 'تعبان بشدة' };
const MSG: Record<string, [string, string]> = {
  forbidden: ['هذه العملية غير مفوّضة لك من الطبيب.', 'The Doctor has not delegated this action to you.'],
  conflict: ['لا يوجد يوم عيادة مفتوح، أو الوصول استُخدم، أو لهذه الحالة زيارة بالفعل اليوم (تُكمَّل نفس الزيارة عند الطبيب).', 'No open clinic day, the arrival is already used, or this case already has a visit today (the Doctor continues that visit).'],
  'outcome-unknown': ['لم نتأكد من النتيجة. أعد نفس الطلب، فلن يتكرر.', 'The outcome is not confirmed. Retry the same request; it will not duplicate.'],
  'no-day': ['مفيش يوم عيادة مفتوح، فالتسجيل مرفوض. افتح اليوم من شاشة الطبيب، وكل اللي كتبته هيفضل زي ما هو.', 'No clinic day is open, so the registration was refused. Open the day from the Doctor screen; everything you typed stays here.'],
};
// Nurse counter. Operational only: registers arrivals, starts visits and records exits under explicit Doctor delegations.
// It shows patient name/CPN, case title/date and today's pending arrivals; it never shows or writes anything clinical. Personal-data edit appears only with the explicit PATIENT_PERSONAL_EDIT grant.
// Stage C1: laid out as a counter (top numbers, tabs, patient cards, a bottom sheet for the selected patient, a bottom bar). The screen is drawn for a fully delegated nurse; a part the Doctor has
// not delegated is hidden, or read-only. This is a convenience only: the server checks every request. If the nurse's own grants cannot be read, nothing is hidden and the server decides.
type Cap = 'ARRIVAL' | 'PATIENT_DATA_RECORDING' | 'EXIT' | 'DOCTOR_NOTIFICATION' | 'VISIT_START' | 'OPERATIONAL_VIEW' | 'PATIENT_PERSONAL_EDIT' | 'PATIENT_REGISTER';
const CAP_LABEL: Record<Cap, [string, string]> = {
  OPERATIONAL_VIEW: ['رؤية اليوم', "Today's view"], ARRIVAL: ['تسجيل وصول المريض', 'Record patient arrival'], PATIENT_DATA_RECORDING: ['تسجيل بيانات المريض', 'Record patient data'],
  VISIT_START: ['بدء الزيارة', 'Start a visit'], EXIT: ['تسجيل خروج المريض', 'Record patient exit'], PATIENT_PERSONAL_EDIT: ['تعديل البيانات الشخصية', 'Edit personal data'], DOCTOR_NOTIFICATION: ['إخطار الطبيب', 'Notify the Doctor'],
  PATIENT_REGISTER: ['تسجيل مريض جديد', 'Register a new patient'] };
const GRADE_COLOR: Record<ArrivalGrade, string> = { 'Normal': 'var(--theme-status-success)', 'Moderately Unwell': 'var(--theme-status-warning)', 'Severely Unwell': 'var(--theme-status-danger)' };
type Tab = 'arrived' | 'inexam' | 'exit';
export function NurseWorkSurface({ view, onSignOut, language, onToggleLanguage, theme, onToggleTheme }: { view: SessionView; onSignOut: () => void; language: 'ar' | 'en'; onToggleLanguage?: () => void; theme?: 'light' | 'dark'; onToggleTheme?: () => void }) {
  const ar = language === 'ar'; const api = useRef(createWorkflowApi(window.location.origin)).current; const csrf = view.session?.csrf ?? '';
  const t = (a: string, e: string) => ar ? a : e;
  const [caps, setCaps] = useState<ReadonlySet<string> | null>(null);
  const can = (c: Cap) => caps === null || caps.has(c);
  const loadCaps = () => { api.myCapabilities().then(r => setCaps(new Set(r.capabilities)), () => setCaps(null)); };
  useEffect(() => { loadCaps(); }, []);
  const [now, setNow] = useState(() => Date.now()); useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);
  const [tab, setTab] = useState<Tab>('arrived'); const [me, setMe] = useState(false);
  const [q, setQ] = useState(''); const [found, setFound] = useState<OpPatient[] | null>(null); const [patient, setPatient] = useState<OpPatient | null>(null);
  const [cases, setCases] = useState<OpCase[]>([]); const [pending, setPending] = useState<OpPending[] | null>(null); const [picked, setPicked] = useState('');
  const [grade, setGrade] = useState<ArrivalGrade>('Normal'); const [words, setWords] = useState(''); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const [done, setDone] = useState('');
  const [exitable, setExitable] = useState<OpExitable[] | null>(null); const exitOp = useRef<{ key: string; id: string } | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const reloadExit = async () => { try { setExitable(await api.opExitable()); } catch { setExitable(null); } };
  const [counter, setCounter] = useState<OpCounter | null>(null);
  // Stage C3b: the counter is a Clinic Day instrument. Knowing the day state up front means the refusal never arrives after he has typed.
  const [dayOpen, setDayOpen] = useState<boolean | null>(null);
  const reloadCounter = async () => { try { setCounter(await api.opCounter()); setDayOpen(true); }
    catch (e) { setCounter(null); setDayOpen(e instanceof ApiFailure && e.kind === 'conflict' ? false : null); } };
  useEffect(() => { void reloadExit(); void reloadCounter(); }, []);
  async function exitPatient(v: OpExitable) {
    if (busy) return; setBusy(true); setNotice(''); setDone('');
    if (exitOp.current?.key !== v.visitId) exitOp.current = { key: v.visitId, id: crypto.randomUUID() };
    try { await api.exitVisit({ operationId: exitOp.current.id, visitId: v.visitId }, csrf); exitOp.current = null;
      setDone(ar ? 'تم تسجيل خروج المريض. اسمك مسجّل كمن سجّله.' : 'Patient exit recorded. You are recorded as who recorded it.'); await reloadExit(); await reloadCounter(); }
    catch (e) { fail(e); await reloadExit(); await reloadCounter(); } finally { setBusy(false); }
  }
  const arrivalOp = useRef<string | null>(null); const startOp = useRef<{ key: string; id: string } | null>(null);
  // A "not delegated" answer means the grants may have changed: read them again so the screen follows.
  const fail = (e: unknown) => { setNotice(e instanceof ApiFailure ? e.kind : 'unavailable'); if (e instanceof ApiFailure && e.kind === 'forbidden') loadCaps(); };
  const reload = async () => { try { setPending(await api.opPending()); void reloadCounter(); } catch (e) { setPending(null); fail(e); } };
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
  // Stage C3: a new patient, basic data only, under the explicit PATIENT_REGISTER grant. The past history is the Doctor's and is never sent from here.
  const EMPTY_RF = { name: '', phone: '', dob: '', profession: '', gender: 'Male' as 'Male' | 'Female' };
  const [reg, setReg] = useState(false); const [rf, setRf] = useState(EMPTY_RF);
  const [regBusy, setRegBusy] = useState(false); const [regErr, setRegErr] = useState<string | null>(null);
  const [regDone, setRegDone] = useState<{ patientId: string; name: string; patientNumber: string } | null>(null);
  const regReady = rf.name.trim().length > 0 && rf.phone.trim().length > 0 && rf.profession.trim().length > 0 && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(rf.dob);
  async function submitRegistration() {
    if (regBusy || !regReady) return; setRegBusy(true); setRegErr(null); setNotice(''); setDone('');
    try {
      const saved = await api.registerPatient({ name: rf.name.trim(), phone: rf.phone.trim(), profession: rf.profession.trim(), gender: rf.gender, dateOfBirth: rf.dob }, csrf);
      setRegDone({ patientId: saved.patientId, name: saved.name, patientNumber: saved.clinicPatientNumber }); setRf(EMPTY_RF);
    } catch (e) {
      const kind = e instanceof ApiFailure ? e.kind : 'unavailable';
      // The day can close between opening the sheet and saving. The refusal keeps every field he typed.
      if (kind === 'conflict') { setDayOpen(false); setRegErr('no-day'); } else { setRegErr(kind); if (kind === 'forbidden') loadCaps(); }
    }
    finally { setRegBusy(false); }
  }
  const mine = pending?.filter(p => patient && p.patientId === patient.patientId) ?? [];
  const waitMin = (iso: string) => { const ms = now - Date.parse(iso); return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 60000)) : null; };
  const noView = caps !== null && !caps.has('OPERATIONAL_VIEW');
  const showExit = can('EXIT') && exitable !== null;
  const canArrive = can('ARRIVAL') && can('PATIENT_DATA_RECORDING');
  const tile = (n: number | string, label: string, key: string) => <div key={key} data-testid={'tile-' + key} className="theme-surface rounded-xl border theme-border px-3 py-2 text-center min-w-0">
    <div className="text-2xl font-bold leading-tight">{n}</div><div className="text-xs theme-text-secondary truncate">{label}</div></div>;
  const openPatient = (p: OpPatient) => { setPatient(p); setDone(''); setNotice(''); };
  const tabBtn = (id: Tab, label: string, count: number | null) => <button type="button" role="tab" aria-selected={tab === id} data-testid={'tab-' + id} onClick={() => setTab(id)}
    className={'flex-1 px-3 py-2 rounded-lg text-sm font-semibold ' + (tab === id ? 'theme-action-primary' : 'theme-surface border theme-border')}>{label}{count !== null ? ` · ${count}` : ''}</button>;
  return <main dir={ar ? 'rtl' : 'ltr'} aria-label={t('كونتر التمريض', 'Nursing counter')} className="min-h-screen theme-canvas theme-text-primary px-4 pt-4 pb-28 max-w-xl mx-auto">
    <header className="flex justify-between items-center mb-3 gap-2"><div className="min-w-0"><h1 className="text-xl font-bold truncate">{t('عيادة د. انس', 'Dr. Anas Clinic')}</h1>
      <p className="text-xs theme-text-secondary">{t('كونتر التمريض', 'Nursing counter')}</p></div>
      <div className="flex gap-2 shrink-0">{onToggleTheme && <button type="button" data-testid="theme-toggle" className="px-3 py-1 rounded-lg border theme-border text-sm" onClick={onToggleTheme}>{theme === 'dark' ? t('فاتح', 'Light') : t('داكن', 'Dark')}</button>}{onToggleLanguage && <button type="button" className="px-3 py-1 rounded-lg border theme-border text-sm" onClick={onToggleLanguage}>{ar ? 'English' : 'العربية'}</button>}
        <button type="button" className="px-3 py-1 rounded-lg border theme-border text-sm" onClick={onSignOut}>{t('خروج', 'Sign out')}</button></div></header>
    {noView ? <section className="theme-surface rounded-xl border theme-border p-4" data-testid="no-view"><p className="font-semibold">{t('رؤية اليوم غير مفوّضة لك.', "Today's view is not delegated to you.")}</p>
        <p className="text-sm theme-text-secondary mt-1">{t('اطلب من الطبيب تفويضك لتظهر المرضى والوصول هنا.', 'Ask the Doctor to delegate it so patients and arrivals show here.')}</p></section> : <>
    <div className="grid grid-cols-2 gap-2 mb-3" data-testid="counter-strip">
      {tile(pending === null ? '—' : pending.length, t('منتظرون', 'Waiting'), 'waiting')}
      {showExit && tile(exitable!.length, t('جاهزون للخروج', 'Ready to exit'), 'exit')}
      {counter && tile(counter.inExam.length, t('في الكشف', 'In exam'), 'inexam')}
      {counter && tile(counter.doneToday, t('خلصوا النهارده', 'Done today'), 'done')}</div>
    <section className="theme-surface rounded-xl border theme-border p-3 mb-3"><h2 className="font-semibold text-sm">{t('ابحث عن المريض', 'Find the patient')}</h2>
      <form className="flex gap-2 mt-2" onSubmit={e => { e.preventDefault(); void search(); }}>
        <input ref={searchBox} className="flex-1 border rounded-lg p-3 theme-input theme-border" value={q} onChange={e => setQ(e.target.value)} maxLength={80} placeholder={t('الاسم أو رقم CPN', 'Name or CPN')} />
        <button type="submit" className="px-4 py-2 rounded-lg theme-action-primary font-semibold">{t('بحث', 'Search')}</button></form>
      {can('PATIENT_REGISTER') && (dayOpen === false
        ? <><p className="mt-2 text-sm theme-text-secondary" data-testid="register-needs-day">{t('تسجيل مريض جديد يفتح لما يكون فيه يوم عيادة مفتوح. المريض بيتسجل، وبعد ما تسجل وصوله يظهر في الطابور.', 'Registering a new patient needs an open clinic day. Once registered, record the arrival and they appear in the queue.')}</p>
          <button type="button" disabled data-testid="open-register" className="mt-2 w-full px-4 py-2 rounded-lg border theme-border font-semibold opacity-50">{t('تسجيل مريض جديد', 'Register a new patient')}</button></>
        : <button type="button" data-testid="open-register" onClick={() => { setReg(true); setRegDone(null); setRegErr(null); setNotice(''); }}
          className="mt-2 w-full px-4 py-2 rounded-lg border theme-border font-semibold">{t('تسجيل مريض جديد', 'Register a new patient')}</button>)}
      {found && (found.length === 0 ? <p className="text-sm mt-2">{t('لا يوجد مريض مطابق.', 'No matching patient.')}</p> :
        <ul className="mt-2 space-y-1">{found.map(p => <li key={p.patientId}><button type="button" className="w-full text-start border theme-border rounded-lg p-3 theme-surface-nested" onClick={() => openPatient(p)}>{p.name} — {p.patientNumber}</button></li>)}</ul>)}</section>
    <div role="tablist" className="flex gap-2 mb-3">{tabBtn('arrived', t('وصلوا', 'Arrived'), pending === null ? null : pending.length)}{counter && tabBtn('inexam', t('في الكشف', 'In exam'), counter.inExam.length)}{showExit && tabBtn('exit', t('جاهز للخروج', 'Ready to exit'), exitable!.length)}</div>
    <section hidden={tab !== 'arrived'} aria-label={t('الواصلون', 'Arrived')} data-testid="panel-arrived">
      {pending === null ? <p className="text-sm theme-text-secondary">{t('تعذر تحميل الواصلين (قد لا يكون هناك يوم عيادة مفتوح).', 'Could not load arrivals (there may be no open clinic day).')}</p>
        : pending.length === 0 ? <p className="text-sm theme-text-secondary">{t('لا وصول بانتظار بدء الزيارة.', 'No arrivals waiting for a visit.')}</p>
        : <ul className="space-y-2">{pending.map(a => { const m = waitMin(a.recordedAt); return <li key={a.arrivalId}><button type="button" data-testid="arrival-card" onClick={() => openPatient({ patientId: a.patientId, name: a.patientName, patientNumber: a.patientNumber })}
            className="w-full text-start theme-surface rounded-xl border theme-border p-3" style={{ borderInlineStartWidth: 6, borderInlineStartColor: GRADE_COLOR[a.arrivalCondition] }}>
            <div className="flex justify-between gap-2"><strong>{a.patientName}</strong><span className="text-xs theme-text-secondary shrink-0">{m === null ? '' : t(`${m} د انتظار`, `${m} min wait`)}</span></div>
            <div className="text-xs theme-text-secondary">{a.patientNumber} · {ar ? GRADE_AR[a.arrivalCondition] : a.arrivalCondition}</div>
            <div className="text-sm mt-1 line-clamp-2">{a.patientWords}</div></button></li>; })}</ul>}</section>
    {counter && <section hidden={tab !== 'inexam'} aria-label={t('في الكشف', 'In exam')} className="theme-surface rounded-xl border theme-border p-3 mb-4" data-testid="panel-inexam"><h2 className="font-semibold">{t('في الكشف', 'In exam')}</h2>
      {counter.inExam.length === 0 ? <p className="text-sm mt-2">{t('لا يوجد مريض في الكشف الآن.', 'No patient is in the exam now.')}</p> :
        <ul className="mt-2 space-y-2">{counter.inExam.map(v => <li key={v.visitId} className="border theme-border rounded-lg p-3 text-sm theme-surface-nested"><strong>{v.patientName}</strong> — {v.patientNumber}
          <div className="text-xs theme-text-secondary mt-1">{v.status === 'WITH_DOCTOR' ? t('مع الطبيب', 'With the Doctor') : t('بانتظار الطبيب', 'Awaiting the Doctor')}</div></li>)}</ul>}</section>}
    {exitable && can('EXIT') && <section hidden={tab !== 'exit'} aria-label={t('خروج المرضى', 'Patient exit')} className="theme-surface rounded-xl border theme-border p-3 mb-4" data-testid="panel-exit"><h2 className="font-semibold">{t('جاهزون للخروج', 'Ready to exit')}</h2>
      <p className="text-sm theme-text-secondary">{t('زيارات حفظ الطبيب كشفها. لا تُعرض تفاصيل الكشف.', 'Visits whose consultation the Doctor has saved. No consultation details are shown.')}</p>
      {exitable.length === 0 ? <p className="text-sm mt-2">{t('لا توجد زيارة جاهزة للخروج.', 'No visit is ready to exit.')}</p> :
        <ul className="mt-2 space-y-2">{exitable.map(v => <li key={v.visitId} className="border theme-border rounded-lg p-3 text-sm theme-surface-nested"><strong>{v.patientName}</strong> — {v.patientNumber}
          <button type="button" disabled={busy} onClick={() => void exitPatient(v)} className="block mt-2 px-4 py-2 rounded-lg theme-action-primary font-semibold">{t('سجّل خروج المريض', 'Record patient exit')}</button></li>)}</ul>}</section>}
    </>}
    {done && <p role="status" className="my-2 theme-status-success">{done}</p>}
    {notice && <p role="alert" className="my-2 theme-status-danger">{MSG[notice]?.[ar ? 0 : 1] ?? t('تعذر إتمام الطلب.', 'Request did not complete.')}</p>}
    {reg && <section role="dialog" aria-label={t('تسجيل مريض جديد', 'Register a new patient')} data-testid="register-sheet" className="fixed inset-x-0 bottom-16 z-20 max-w-xl mx-auto max-h-[70vh] overflow-y-auto theme-surface rounded-t-2xl border theme-border shadow-2xl p-4">
      <div className="flex justify-between items-start gap-2"><h2 className="font-semibold">{t('تسجيل مريض جديد', 'Register a new patient')}</h2>
        <button type="button" aria-label={t('إغلاق', 'Close')} onClick={() => { setReg(false); setRegDone(null); setRegErr(null); }} className="px-3 py-1 rounded-lg border theme-border text-sm">{t('إغلاق', 'Close')}</button></div>
      <p className="text-xs theme-text-secondary mt-1">{t('بيانات أساسية بس، والتاريخ المرضي بيكمله الطبيب.', 'Basic data only; the Doctor completes the past history.')}</p>
      {regDone ? <>
        <p role="status" className="mt-3 theme-status-success">{t('تم التسجيل', 'Registered')} · {regDone.patientNumber}</p>
        <p className="text-sm mt-1">{regDone.name}</p>
        <button type="button" data-testid="register-then-select" onClick={() => { openPatient({ patientId: regDone.patientId, name: regDone.name, patientNumber: regDone.patientNumber }); setReg(false); setRegDone(null); }}
          className="mt-3 px-4 py-2 rounded-lg theme-action-primary font-semibold">{t('اختيار المريض (تسجيل الوصول خطوة تانية)', 'Select the patient (arrival is a separate step)')}</button></>
        : <form className="mt-2 space-y-2" onSubmit={e => { e.preventDefault(); void submitRegistration(); }}>
          <label className="block text-sm">{t('الاسم', 'Name')}<input className="block w-full border rounded-lg p-2 mt-1 theme-input theme-border" value={rf.name} onChange={e => setRf({ ...rf, name: e.target.value })} maxLength={256} required /></label>
          <label className="block text-sm">{t('التليفون', 'Phone')}<input className="block w-full border rounded-lg p-2 mt-1 theme-input theme-border" value={rf.phone} onChange={e => setRf({ ...rf, phone: e.target.value })} maxLength={256} inputMode="tel" required /></label>
          <label className="block text-sm">{t('النوع', 'Gender')}<select className="block w-full border rounded-lg p-2 mt-1 theme-input theme-border" value={rf.gender} onChange={e => setRf({ ...rf, gender: e.target.value === 'Female' ? 'Female' : 'Male' })}>
            <option value="Male">{t('ذكر', 'Male')}</option><option value="Female">{t('أنثى', 'Female')}</option></select></label>
          <label className="block text-sm">{t('تاريخ الميلاد', 'Date of birth')}<input type="date" className="block w-full border rounded-lg p-2 mt-1 theme-input theme-border" value={rf.dob} max={new Date().toISOString().slice(0, 10)} onChange={e => setRf({ ...rf, dob: e.target.value })} required /></label>
          <label className="block text-sm">{t('المهنة', 'Profession')}<input className="block w-full border rounded-lg p-2 mt-1 theme-input theme-border" value={rf.profession} onChange={e => setRf({ ...rf, profession: e.target.value })} maxLength={256} required /></label>
          {regErr && <p role="alert" className="theme-status-danger text-sm">{MSG[regErr]?.[ar ? 0 : 1] ?? t('تعذر إتمام التسجيل.', 'The registration did not complete.')}</p>}
          <button type="submit" disabled={regBusy || !regReady} className="px-4 py-2 rounded-lg theme-action-primary font-semibold disabled:opacity-50">{t('سجّل المريض', 'Register the patient')}</button></form>}
    </section>}
    {patient && !noView && <section role="dialog" aria-label={t('المريض المختار', 'Selected patient')} data-testid="patient-sheet" className="fixed inset-x-0 bottom-16 z-20 max-w-xl mx-auto max-h-[70vh] overflow-y-auto theme-surface rounded-t-2xl border theme-border shadow-2xl p-4">
      <div className="flex justify-between items-start gap-2"><h2 className="font-semibold">{patient.name} — {patient.patientNumber}</h2>
        <button type="button" aria-label={t('إغلاق', 'Close')} onClick={() => setPatient(null)} className="px-3 py-1 rounded-lg border theme-border text-sm">{t('إغلاق', 'Close')}</button></div>
      {canArrive ? <>
        <p className="text-sm mt-3">{t('حالة المريض عند الوصول', 'Condition on arrival')}</p>
        <div className="flex flex-wrap gap-2 mt-1">{ARRIVAL_GRADES.map(g => <button key={g} type="button" aria-pressed={grade === g} onClick={() => setGrade(g)} className={'px-3 py-1 rounded-lg border theme-border ' + (grade === g ? 'font-bold theme-action-primary' : 'theme-surface-nested')}>{ar ? GRADE_AR[g] : g}</button>)}</div>
        <label className="block mt-3 text-sm">{t('شكوى المريض بكلامه', "The patient's own words")}<textarea className="block w-full border rounded-lg p-2 mt-1 theme-input theme-border" rows={3} maxLength={4000} value={words} onChange={e => setWords(e.target.value)} /></label>
        <button type="button" disabled={busy || !words.trim()} onClick={() => void record()} className="mt-2 px-4 py-2 rounded-lg theme-action-primary font-semibold disabled:opacity-50">{t('سجّل الوصول فقط', 'Record arrival only')}</button></>
        : <p className="text-sm theme-text-secondary mt-3" data-testid="arrival-not-delegated">{t('تسجيل الوصول غير مفوّض لك.', 'Recording arrival is not delegated to you.')}</p>}
      <h3 className="font-semibold mt-4">{t('وصول بانتظار بدء الزيارة', 'Arrivals waiting for a visit')}</h3>
      {mine.length === 0 ? <p className="text-sm">{t('لا وصول معلّق لهذا المريض.', 'No pending arrival for this patient.')}</p> : <>
        {can('VISIT_START') && <label className="block text-sm mt-1">{t('الحالة التي تبدأ فيها الزيارة', 'Case for the visit')}
          <select value={picked} onChange={e => setPicked(e.target.value)} className="block border rounded-lg p-2 mt-1 theme-input theme-border"><option value="">{t('— اختر حالة —', '— choose a case —')}</option>
            {cases.map(c => <option key={c.caseId} value={c.caseId}>{c.title.slice(0, 60)} · {c.openedAt.slice(0, 10)}</option>)}</select></label>}
        <ul className="mt-2 space-y-2">{mine.map(a => <li key={a.arrivalId} className="border theme-border rounded-lg p-2 text-sm theme-surface-nested"><strong>{ar ? GRADE_AR[a.arrivalCondition] : a.arrivalCondition}</strong> — {a.patientWords}
          {can('VISIT_START') ? <button type="button" disabled={busy || !picked} onClick={() => void start(a)} className="block mt-2 px-4 py-2 rounded-lg theme-action-primary font-semibold disabled:opacity-50">{t('ابدأ الزيارة', 'Start visit')}</button>
            : <p className="text-xs theme-text-secondary mt-1" data-testid="start-not-delegated">{t('بدء الزيارة غير مفوّض لك.', 'Starting a visit is not delegated to you.')}</p>}</li>)}</ul></>}
      {can('PATIENT_PERSONAL_EDIT') && <div className="mt-4"><NursePersonalEdit patientId={patient.patientId} csrf={csrf} language={language} /></div>}
    </section>}
    {me && <section role="dialog" aria-label={t('صلاحياتي', 'My permissions')} data-testid="me-sheet" className="fixed inset-x-0 bottom-16 z-20 max-w-xl mx-auto max-h-[70vh] overflow-y-auto theme-surface rounded-t-2xl border theme-border shadow-2xl p-4">
      <h2 className="font-semibold">{t('صلاحياتي', 'My permissions')}</h2>
      <p className="text-xs theme-text-secondary mb-2">{t('الطبيب هو اللي يحددها.', 'The Doctor sets these.')}</p>
      {caps === null ? <p className="text-sm">{t('تعذر قراءة صلاحياتك الآن.', 'Your permissions could not be read right now.')}</p> :
        <ul className="space-y-1 text-sm">{(Object.keys(CAP_LABEL) as Cap[]).map(c => <li key={c} className="flex justify-between gap-2"><span>{CAP_LABEL[c][ar ? 0 : 1]}</span><span className={caps.has(c) ? 'theme-status-success' : 'theme-text-muted'}>{caps.has(c) ? t('مفوّض', 'Delegated') : t('غير مفوّض', 'Not delegated')}</span></li>)}</ul>}
      <button type="button" onClick={() => setMe(false)} className="mt-3 px-3 py-1 rounded-lg border theme-border text-sm">{t('إغلاق', 'Close')}</button></section>}
    <nav aria-label={t('التنقل', 'Navigation')} className="fixed inset-x-0 bottom-0 z-30 theme-surface border-t theme-border"><div className="max-w-xl mx-auto grid grid-cols-3 text-sm">
      <button type="button" data-testid="nav-counter" onClick={() => { setMe(false); setPatient(null); window.scrollTo?.({ top: 0 }); }} className="py-3 font-semibold">{t('الكونتر', 'Counter')}</button>
      <button type="button" data-testid="nav-search" onClick={() => { setMe(false); searchBox.current?.focus(); }} className="py-3 font-semibold">{t('بحث', 'Search')}</button>
      <button type="button" data-testid="nav-me" onClick={() => { setPatient(null); setMe(m => !m); }} className="py-3 font-semibold">{t('أنا', 'Me')}</button></div></nav>
  </main>;
}
