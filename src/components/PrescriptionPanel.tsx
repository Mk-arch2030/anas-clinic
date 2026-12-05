import React, { useEffect, useRef, useState } from 'react';
import { ApiFailure } from '../integration/web-api-client';
import { createWorkflowApi, type RxContent, type RxItem, type RxView } from '../integration/workflow-api';
import { PRIMARY, SECONDARY } from './actionStyles';
import { CertifiedPrescriptionModal } from './CertifiedPrescriptionModal';

// Doctor-only prescription for one Visit: draft, then Doctor authorization; a correction of an authorized version creates a NEW unauthorized version (owner-confirmed 10:26 PM), the original stays retained. PROVISIONAL (not product-approved policy): the only item check is a medication name (parity with the demo; it does not make the
// content clinically complete or certifiable), and drafting/authorizing is offered while the Visit is WITH_DOCTOR on the open day. After authorization the content is retained unchanged and shown from the
// issuance snapshot. The certified printed sheet (CertifiedPrescriptionModal) carries the physician name, role, authorization time and that version's fingerprint, and no signature or credentials (owner decision, Dec 5).
const FIELDS = [['dose', 'Dose', 'الجرعة'], ['frequency', 'Frequency', 'التكرار'], ['duration', 'Duration', 'المدة'], ['route', 'Route', 'طريقة الاستخدام'], ['notes', 'Notes', 'ملاحظات']] as const;
const clinicTime = (iso: string, ar: boolean) => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso; return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(d); };
type Row = Record<'medication' | 'dose' | 'frequency' | 'duration' | 'route' | 'notes', string>;
const REQ = ['medication', 'dose', 'frequency', 'duration'] as const;
const blank = (): Row => ({ medication: '', dose: '', frequency: '', duration: '', route: '', notes: '' });
export function PrescriptionPanel({ visitId, csrf, language, visitStatus }: { visitId: string; csrf: string; language: 'ar' | 'en'; visitStatus: 'WITH_DOCTOR' | 'EXITED' }) {
  const withDoctor = visitStatus === 'WITH_DOCTOR'; const ar = language === 'ar'; const t = (a: string, e: string) => (ar ? a : e); const api = useRef(createWorkflowApi(window.location.origin)).current;
  const [view, setView] = useState<RxView | null | undefined>(undefined);
  const [rows, setRows] = useState<Row[]>([blank()]); const [counseling, setCounseling] = useState(''); const [instr, setInstr] = useState('');
  const [redFlags, setRedFlags] = useState(''); const [printVersion, setPrintVersion] = useState<number | null>(null);
  const [reason, setReason] = useState(''); const [necessity, setNecessity] = useState(''); const [ack, setAck] = useState(''); const [correcting, setCorrecting] = useState(false); const [dirty, setDirty] = useState(false); const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('');
  const op = useRef<string | null>(null); const inflight = useRef(false);
  function fill(v: RxView | null) {
    const items = v?.content.items ?? []; setRows(items.length ? items.map(i => ({ ...blank(), ...i })) : [blank()]); setCounseling(v?.content.counseling ?? ''); setInstr(v?.content.patientInstructions ?? ''); setRedFlags(v?.content.redFlags ?? ''); setDirty(false); setConfirm(false); setCorrecting(false); setReason(''); setNecessity(''); setAck('');
  }
  const EX_PHRASE = ['أراجع التغييرات وأؤكد التصحيح الاستثنائي بعد انتهاء المهلة', 'I reviewed the changes and confirm this exceptional correction after the edit period'][ar ? 0 : 1];
  const expired = view?.editPeriod === 'EXPIRED';
  useEffect(() => { let live = true; api.getPrescription(visitId).then(v => { if (live) { setView(v); fill(v); } }).catch(() => { if (live) { setView(undefined); setNotice('load'); } }); return () => { live = false; }; }, [visitId]);
  const touch = () => { setDirty(true); setConfirm(false); op.current = null; };
  function build(): RxContent | null {
    const items: RxItem[] = []; for (const r of rows) {
      const any = Object.values(r).some(x => x.trim()); if (!any) continue; if (!r.medication.trim()) return null;
      const it: RxItem = { medication: r.medication }; for (const [k] of FIELDS) if (r[k].trim()) it[k] = r[k]; items.push(it);
    }
    const c: RxContent = {}; if (items.length) c.items = items; if (counseling.trim()) c.counseling = counseling; if (instr.trim()) c.patientInstructions = instr; if (redFlags.trim()) c.redFlags = redFlags;
    return Object.keys(c).length ? c : null;
  }
  async function reload() { try { const v = await api.getPrescription(visitId); setView(v); fill(v); } catch { setNotice('load'); } }
  async function saveDraft() {
    if (busy || inflight.current) return; const c = build(); if (!c) { setNotice('invalid'); return; } inflight.current = true; setBusy(true); setNotice(''); op.current ??= crypto.randomUUID();
    try { await api.saveRxDraft({ operationId: op.current, visitId, ...(view ? { expectedVersion: view.version, expectedRevision: view.revision } : {}), prescription: c }, csrf); op.current = null; await reload(); }
    catch (e) { setNotice(e instanceof ApiFailure ? e.kind : 'unavailable'); if (e instanceof ApiFailure && e.kind === 'conflict') { op.current = null; await reload(); } } finally { inflight.current = false; setBusy(false); }
  }
  async function startCorrection() { if (!view || view.status !== 'AUTHORIZED') return; fill(view); setCorrecting(true); setDirty(true); setConfirm(false); setNotice(''); op.current = null; }
  async function createVersion() {
    if (busy || inflight.current || !view || view.status !== 'AUTHORIZED') return; const c = build(); if (!c) { setNotice('invalid'); return; } if (expired && (!reason.trim() || !necessity.trim() || ack.trim() !== EX_PHRASE)) return; inflight.current = true; setBusy(true); setNotice(''); op.current ??= crypto.randomUUID();
    try { await api.newRxVersion({ operationId: op.current, visitId, expectedVersion: view.version, prescription: c, ...(expired ? { reason, necessity, acknowledgement: ack.trim() } : {}) }, csrf); op.current = null; await reload(); }
    catch (e) { setNotice(e instanceof ApiFailure ? (e.kind === 'invalid' ? 'nochange' : e.kind) : 'unavailable'); if (e instanceof ApiFailure && e.kind === 'conflict') { op.current = null; await reload(); } } finally { inflight.current = false; setBusy(false); }
  }
  async function continueException() {
    if (busy || inflight.current || !view || view.status !== 'DRAFT' || view.version < 2 || view.exception || !expired || !reason.trim() || !necessity.trim() || ack.trim() !== EX_PHRASE) return; inflight.current = true; setBusy(true); setNotice(''); op.current ??= crypto.randomUUID();
    try { await api.continueRxException({ operationId: op.current, visitId, expectedVersion: view.version, expectedRevision: view.revision, reason, necessity, acknowledgement: ack.trim() }, csrf); op.current = null; await reload(); }
    catch (e) { setNotice(e instanceof ApiFailure ? e.kind : 'unavailable'); if (e instanceof ApiFailure && e.kind === 'conflict') { op.current = null; await reload(); } } finally { inflight.current = false; setBusy(false); }
  }
  async function authorize() {
    if (busy || inflight.current || !view || view.status !== 'DRAFT' || dirty || !confirm) return; inflight.current = true; setBusy(true); setNotice(''); op.current ??= crypto.randomUUID();
    try { await api.authorizeRx({ operationId: op.current, visitId, expectedVersion: view.version, expectedRevision: view.revision, confirm: true }, csrf); op.current = null; await reload(); }
    catch (e) { setNotice(e instanceof ApiFailure ? e.kind : 'unavailable'); if (e instanceof ApiFailure && e.kind === 'conflict') { op.current = null; await reload(); } } finally { inflight.current = false; setBusy(false); }
  }
  const MSG: Record<string, [string, string]> = { invalid: ['كل دواء لازم يكون له اسم. راجع القيم.', 'Every medication line needs a name. Check the values.'],
    conflict: ['تعذر الحفظ: الروشتة اتغيّرت أو اتعمد عليها، أو حالة الزيارة أو مهلة التعديل لا تسمح بذلك. اتحمّلت النسخة الحالية.', 'Not saved: the prescription changed or was authorized, or the Visit status or the edit period does not allow it. The current version was reloaded.'],
    nochange: ['مفيش تغيير عن النسخة المعتمدة. عدّل شيئًا أولًا.', 'No change from the authorized version. Change something first.'],
    forbidden: ['مش مسموح.', 'Not allowed.'], 'outcome-unknown': ['النتيجة غير معروفة. اضغط تاني بنفس البيانات.', 'The outcome is unknown. Press again with the same data.'], load: ['تعذر تحميل الروشتة.', 'Could not load the prescription.'] };
  const ro = (k: string, label: string, v?: string | number | null) => v === undefined || v === null || v === '' ? null : <div key={k}><dt className="text-sm opacity-70">{label}</dt><dd className="whitespace-pre-wrap" style={{ overflowWrap: 'anywhere' }}>{String(v)}</dd></div>;
  const upd = (n: number, k: keyof Row, v: string) => { setRows(rows.map((r, m) => m === n ? { ...r, [k]: v } : r)); touch(); };
  const canEdit = !view || view.status === 'AUTHORIZED' ? (view ? true : withDoctor) : view.version === 1 ? withDoctor : (view.exception ? expired : !expired);
  const missingForAuth = !view?.content.items?.length || view.content.items.some(i => REQ.some(k => !String(i[k] ?? '').trim()));
  const authorized = view?.status === 'AUTHORIZED' && !correcting;
  const prior = view ? view.history.filter(h => view.status === 'DRAFT' || h.version !== view.version) : [];
  return <section dir={ar ? 'rtl' : 'ltr'} aria-label={t('الروشتة', 'Prescription')} className="theme-panel rounded-xl p-4 mt-3">
    <h3 className="font-bold">{t('الروشتة (الطبيب فقط)', 'Prescription (Doctor only)')}</h3>
    <p className="text-xs opacity-70 mb-2">{t('المسودة تتحفظ باسم الدواء فقط، لكن الاعتماد يحتاج اسم الدواء والجرعة والتكرار والمدة لكل دواء، وده مش بيعني إن الروشتة مكتملة طبيًا. لا توقيع إلكتروني ولا بيانات اعتماد مطبوعة.', 'A draft saves with only a medication name, but authorization needs medication, dose, frequency and duration for every item; this does not mean the prescription is clinically complete. No e-signature and no printed credentials.')}</p>
    {view && view.status === 'DRAFT' && view.version > 1 && !canEdit && <p className="text-sm mb-2" role="status">{t('مسودة إصدار غير معتمدة، ومهلة التعديل العادية انتهت.', 'An unauthorized draft version; the normal edit period is over.')}</p>}
    {view && view.status === 'DRAFT' && view.version > 1 && !view.exception && expired && <div className="mt-2 mb-2 border rounded p-2" role="group" aria-label={t('متابعة المسودة بإجراء استثنائي', 'Continue the draft through the exceptional procedure')}>
      <p className="text-sm">{t('الدكتور يقدر يكمل نفس المسودة بإجراء استثنائي، بسببه وضرورته. مفيش اعتماد تلقائي، والأصل المعتمد يفضل زي ما هو.', 'The Doctor can continue this same draft through the exceptional procedure, with its reason and necessity. Nothing is authorized automatically; the authorized original stays as it is.')}</p>
      <label className="block text-sm mt-1">{t('السبب', 'Reason')}<input className="block w-full border rounded p-1 mt-1" maxLength={4000} value={reason} onChange={ev => setReason(ev.target.value)} /></label>
      <label className="block text-sm mt-1">{t('الضرورة', 'Necessity')}<input className="block w-full border rounded p-1 mt-1" maxLength={4000} value={necessity} onChange={ev => setNecessity(ev.target.value)} /></label>
      <label className="block text-sm mt-1">{t('اكتب جملة التأكيد: ', 'Type the confirmation sentence: ')}<span className="block opacity-80" style={{ overflowWrap: 'anywhere' }}>{EX_PHRASE}</span><input className="block w-full border rounded p-1 mt-1" maxLength={400} value={ack} onChange={ev => setAck(ev.target.value)} /></label>
      <button type="button" disabled={busy || !reason.trim() || !necessity.trim() || ack.trim() !== EX_PHRASE} onClick={() => void continueException()} className="mt-2 px-3 py-1 rounded-lg border">{t('كمّل المسودة بإجراء استثنائي', 'Continue the draft (exceptional)')}</button></div>}
    {view === undefined && !notice ? <p className="text-sm">{t('جارٍ التحميل…', 'Loading…')}</p>
    : authorized && view ? <>
      <p className="text-sm mb-2" role="status">{t(`معتمدة من الطبيب ${clinicTime(view.authorizedAt!, true)} (إصدار ${view.version}). بتتحفظ كما هي. أي تصحيح بيعمل إصدارًا جديدًا غير معتمد لحد ما الدكتور يعتمده.`, `Authorized by the Doctor on ${clinicTime(view.authorizedAt!, false)} (version ${view.version}). Retained unchanged. A correction creates a new unauthorized version until the Doctor authorizes it.`)}</p>
      {canEdit && <button type="button" disabled={busy} className="mb-2 px-3 py-1 rounded-lg border" onClick={() => void startCorrection()}>{expired ? t('تصحيح استثنائي (إصدار جديد)', 'Exceptional correction (new version)') : t('صحّح (إصدار جديد)', 'Correct (new version)')}</button>}
      <dl className="space-y-2" aria-label={t('بيانات المريض وقت الاعتماد', 'Patient as recorded at authorization')}>
        {ro('n', t('الاسم عند الاعتماد', 'Name at authorization'), view.issuance!.patient.name)}{ro('c', 'CPN', view.issuance!.patient.clinicPatientNumber)}{ro('d', t('تاريخ الميلاد', 'Date of birth'), view.issuance!.patient.dateOfBirth)}
        {ro('a', t('السن وقت الاعتماد', 'Age at authorization'), view.issuance!.ageYears)}{ro('g', t('النوع', 'Gender'), view.issuance!.patient.gender)}{ro('p', t('الهاتف', 'Phone'), view.issuance!.patient.phone)}{ro('j', t('المهنة', 'Profession'), view.issuance!.patient.profession)}</dl>
      <ol className="mt-2 space-y-1" aria-label={t('الأدوية', 'Medications')}>{(view.content.items ?? []).map((i, n) => <li key={n} style={{ overflowWrap: 'anywhere' }}>{[i.medication, i.dose, i.frequency, i.duration, i.route, i.notes].filter(Boolean).join(' · ')}</li>)}</ol>
      <dl className="mt-2 space-y-2">{ro('co', t('الإرشاد', 'Counseling'), view.content.counseling)}{ro('pi', t('تعليمات المريض', 'Patient instructions'), view.content.patientInstructions)}</dl>
      <p className="text-xs opacity-70 mt-2" style={{ overflowWrap: 'anywhere' }}>{t('بصمة المحتوى: ', 'Content fingerprint: ')}{view.contentFingerprint!.slice(0, 16)}…</p>
      <button type="button" className="mt-2 px-3 py-1 rounded-lg border" onClick={() => setPrintVersion(view.version)}>{t('اطبع الروشتة المعتمدة', 'Print certified prescription')}</button></>
    : !canEdit && !view ? <p className="text-sm">{t('لا توجد روشتة لهذه الزيارة، والزيارة لم تعد مع الدكتور.', 'There is no prescription for this Visit, and the Visit is no longer with the Doctor.')}</p>
    : !canEdit ? (view && view.status === 'DRAFT' && view.version > 1 && !view.exception && expired ? null : <p className="text-sm">{t('مسودة فقط، والزيارة لم تعد مع الدكتور.', 'A draft only, and the Visit is no longer with the Doctor.')}</p>)
    : <>
      <p className="text-sm mb-1" role="status">{correcting ? t(`إصدار جديد (${view.version! + 1}) من الإصدار المعتمد ${view.version}. لم يُحفظ بعد، والأصل المعتمد يفضل زي ما هو.`, `New version (${view.version! + 1}) based on authorized version ${view.version}. Not saved yet; the authorized original stays as it is.`) : view ? t(`مسودة إصدار ${view.version} محفوظة (تعديل ${view.revision}). غير معتمدة. الاعتماد من الطبيب بعد حفظ المسودة.`, `Draft of version ${view.version} saved (edit ${view.revision}). Not authorized. The Doctor authorizes after saving the draft.`) : t('لم تُحفظ مسودة بعد.', 'No draft saved yet.')}</p>
      {rows.map((r, n) => <fieldset key={n} className="mt-2 border rounded p-2"><legend className="text-sm">{t(`دواء ${n + 1}`, `Medication ${n + 1}`)}</legend>
        <label className="block text-sm">{t('اسم الدواء (مطلوب)', 'Medication name (required)')}<input className="block w-full border rounded p-1 mt-1" maxLength={4000} value={r.medication} onChange={ev => upd(n, 'medication', ev.target.value)} /></label>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-1">{FIELDS.map(([k, e, a]) => <label key={k} className="text-sm">{ar ? a : e}<input className="block w-full border rounded p-1 mt-1" maxLength={4000} value={r[k]} onChange={ev => upd(n, k, ev.target.value)} /></label>)}</div>
        <button type="button" className="mt-1 px-2 border rounded text-sm" onClick={() => { const nr = rows.filter((_, m) => m !== n); setRows(nr.length ? nr : [blank()]); touch(); }}>{t('احذف الدواء', 'Remove medication')}</button></fieldset>)}
      {rows.length < 50 && <button type="button" className="mt-2 px-3 py-1 rounded-lg border text-sm" onClick={() => { setRows([...rows, blank()]); touch(); }}>{t('أضف دواء', 'Add medication')}</button>}
      <label className="block text-sm mt-2">{t('الإرشاد', 'Counseling')}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={counseling} onChange={ev => { setCounseling(ev.target.value); touch(); }} /></label>
      <label className="block text-sm mt-2">{t('تعليمات المريض', 'Patient instructions')}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={instr} onChange={ev => { setInstr(ev.target.value); touch(); }} /></label>
      <label className="block text-sm mt-2">{t('تحذيرات وعلامات حمراء (تظهر في الروشتة المطبوعة)', 'Red-flag warnings (shown on the printed sheet)')}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={redFlags} onChange={ev => { setRedFlags(ev.target.value); touch(); }} /></label>
      {correcting && expired && <div className="mt-2 border rounded p-2" role="group" aria-label={t('تصحيح استثنائي بعد المهلة', 'Exceptional correction after the period')}>
        <p className="text-sm">{t('انتهت مهلة التعديل العادية (٧٢ ساعة كاملة من إغلاق الطبيب). التصحيح الاستثنائي بيتحفظ كإصدار جديد غير معتمد، بسببه وضرورته، والأصل المعتمد يفضل زي ما هو.', 'The normal edit period (72 full hours after the Doctor closed the day) is over. An exceptional correction is stored as a new unauthorized version with its reason and necessity; the authorized original stays as it is.')}</p>
        <label className="block text-sm mt-1">{t('السبب', 'Reason')}<input className="block w-full border rounded p-1 mt-1" maxLength={4000} value={reason} onChange={ev => setReason(ev.target.value)} /></label>
        <label className="block text-sm mt-1">{t('الضرورة', 'Necessity')}<input className="block w-full border rounded p-1 mt-1" maxLength={4000} value={necessity} onChange={ev => setNecessity(ev.target.value)} /></label>
        <label className="block text-sm mt-1">{t('اكتب جملة التأكيد: ', 'Type the confirmation sentence: ')}<span className="block opacity-80" style={{ overflowWrap: 'anywhere' }}>{EX_PHRASE}</span><input className="block w-full border rounded p-1 mt-1" maxLength={400} value={ack} onChange={ev => setAck(ev.target.value)} /></label></div>}
      <button type="button" disabled={busy || (view !== null && view !== undefined && !dirty) || (correcting && expired && (!reason.trim() || !necessity.trim() || ack.trim() !== EX_PHRASE))} onClick={() => void (correcting ? createVersion() : saveDraft())} className={PRIMARY + ' mt-3'}>{correcting ? t('احفظ كإصدار جديد', 'Save as new version') : t('احفظ المسودة', 'Save draft')}</button>
      {correcting && <button type="button" disabled={busy} className="mt-3 mx-2 px-3 py-1 rounded-lg border" onClick={() => { fill(view!); setNotice(''); op.current = null; }}>{t('إلغاء التصحيح', 'Cancel correction')}</button>}
      {view && !correcting && <div className="mt-3 border rounded p-2" role="group" aria-label={t('اعتماد الطبيب', 'Doctor authorization')}>
        <label className="block text-sm"><input type="checkbox" disabled={dirty} checked={confirm} onChange={ev => { setConfirm(ev.target.checked); op.current = null; }} /> {t('أعتمد هذه الروشتة بصفتي الطبيب. بعد الاعتماد بتتحفظ كما هي.', 'I authorize this prescription as the Doctor. After authorization it is retained unchanged.')}</label>
        {dirty && <p className="text-xs mt-1">{t('احفظ المسودة أولًا قبل الاعتماد.', 'Save the draft before authorizing.')}</p>}
        {missingForAuth && !dirty && <p className="text-xs mt-1" role="status">{t('مينفعش الاعتماد: لازم كل دواء يكون له اسم وجرعة وتكرار ومدة. كمّل المسودة واحفظها.', 'Cannot authorize: every medication needs a name, dose, frequency and duration. Complete the draft and save it.')}</p>}
        <button type="button" disabled={busy || dirty || !confirm || missingForAuth} onClick={() => void authorize()} className={PRIMARY + ' mt-2'}>{t('اعتمد الروشتة', 'Authorize prescription')}</button></div>}</>}
    {prior.length > 0 && <div className="mt-3" role="group" aria-label={t('الإصدارات المعتمدة السابقة', 'Earlier authorized versions')}><p className="text-sm font-bold">{t('الإصدارات المعتمدة (محفوظة كما هي)', 'Authorized versions (retained unchanged)')}</p>
      <ul className="text-sm space-y-1">{prior.map(h => <li key={h.version} style={{ overflowWrap: 'anywhere' }}><div>{t(`إصدار ${h.version}`, `Version ${h.version}`)} · <bdi>{clinicTime(h.authorizedAt, ar)}</bdi></div><div>{t('الاسم وقت الاعتماد: ', 'Name at authorization: ')}<bdi>{h.issuance.patient.name}</bdi></div><div><bdi>{(h.content.items ?? []).map(i => i.medication).join(', ')}</bdi></div>
        <button type="button" className="mt-1 px-2 border rounded text-xs" onClick={() => setPrintVersion(h.version)}>{t(`اطبع إصدار ${h.version}`, `Print version ${h.version}`)}</button></li>)}</ul></div>}
    {notice && <p role="alert" className="text-sm mt-2">{MSG[notice]?.[ar ? 0 : 1] ?? t('تعذر تنفيذ العملية.', 'The action could not be completed.')}</p>}
    <CertifiedPrescriptionModal open={printVersion !== null} onClose={() => setPrintVersion(null)} rx={view ?? null} versionNumber={printVersion ?? 0} language={language} />
  </section>;
}
