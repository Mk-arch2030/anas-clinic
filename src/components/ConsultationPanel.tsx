import React, { useEffect, useRef, useState } from 'react';
import { ApiFailure } from '../integration/web-api-client';
import { createWorkflowApi, type Consultation, type SavedConsultation, type ConsultationHistoryEntry } from '../integration/workflow-api';
import { PRIMARY, SECONDARY } from './actionStyles';

// Doctor-only consultation save for one Visit already WITH_DOCTOR. Fields are the existing consultation screen's,
// minus medications, counseling and Rx (not part of this slice). A saved consultation changes only by append-only revision
// (written reason + confirmation; a second confirmation after a changed-fields review for treatment/investigations). Exit and protection are not here.
const VITAL_KEYS = [['bpSystolic', 'BP systolic', 'الضغط الانقباضي'], ['bpDiastolic', 'BP diastolic', 'الضغط الانبساطي'], ['heartRate', 'Heart rate', 'النبض'],
  ['respiratoryRate', 'Respiratory rate', 'التنفس'], ['temperatureC', 'Temperature °C', 'الحرارة'], ['spo2', 'SpO2 %', 'تشبع الأكسجين']] as const;
const TEXT_KEYS = [['complaint', 'Complaint', 'الشكوى'], ['examNotes', 'Examination notes', 'ملاحظات الفحص'], ['preliminaryDiagnosis', 'Preliminary diagnosis', 'التشخيص المبدئي'],
  ['finalDiagnosis', 'Final diagnosis', 'التشخيص النهائي'], ['treatmentAdvice', 'Treatment advice', 'النصيحة العلاجية'], ['patientInstructions', 'Patient instructions', 'إرشادات المريض']] as const;
type Inv = { category: string; name: string; notes: string };
const ALL_KEYS = ['complaint', 'vitals', 'examNotes', 'preliminaryDiagnosis', 'finalDiagnosis', 'investigations', 'treatmentAdvice', 'patientInstructions', 'followUp'] as const;
const STRONG_KEYS = ['investigations', 'treatmentAdvice'];
const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon((v as Record<string, unknown>)[k])])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
const FIELD_NAMES: Record<string, [string, string]> = { complaint: ['Complaint', 'الشكوى'], vitals: ['Vitals', 'العلامات الحيوية'], examNotes: ['Examination notes', 'ملاحظات الفحص'], preliminaryDiagnosis: ['Preliminary diagnosis', 'التشخيص المبدئي'],
  finalDiagnosis: ['Final diagnosis', 'التشخيص النهائي'], investigations: ['Investigations', 'الفحوصات'], treatmentAdvice: ['Treatment advice', 'النصيحة العلاجية'], patientInstructions: ['Patient instructions', 'إرشادات المريض'], followUp: ['Follow-up', 'المتابعة'] };
const show = (v: unknown) => v === undefined || v === null ? '—' : typeof v === 'string' ? v : JSON.stringify(v);
const dis = (d: boolean): React.CSSProperties | undefined => (d ? { opacity: 0.45, cursor: 'not-allowed', borderStyle: 'dashed' } : undefined);
const EX_PHRASE = ['أراجع التغييرات وأؤكد التصحيح الاستثنائي بعد انتهاء المهلة', 'I reviewed the changes and confirm this exceptional correction after the edit period'];
export function ConsultationPanel({ visitId, csrf, language, onSaved }: { visitId: string; csrf: string; language: 'ar' | 'en'; onSaved?: () => void }) {
  const ar = language === 'ar'; const t = (a: string, e: string) => (ar ? a : e); const api = useRef(createWorkflowApi(window.location.origin)).current;
  const [saved, setSaved] = useState<SavedConsultation | null | undefined>(undefined);
  const [text, setText] = useState<Record<string, string>>({}); const [vit, setVit] = useState<Record<string, string>>({});
  const [inv, setInv] = useState<Inv[]>([]); const [fuReq, setFuReq] = useState<boolean | null>(null); const [fuDays, setFuDays] = useState(''); const [fuIns, setFuIns] = useState('');
  const [editing, setEditing] = useState(false); const [reviewing, setReviewing] = useState(false); const [reason, setReason] = useState(''); const [confirm, setConfirm] = useState(false); const [strongConfirm, setStrongConfirm] = useState(false);
  const [exMode, setExMode] = useState(false); const [necessity, setNecessity] = useState(''); const [ack, setAck] = useState('');
  const [history, setHistory] = useState<ConsultationHistoryEntry[] | null>(null);
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState(''); const op = useRef<string | null>(null);
  useEffect(() => { let live = true; setSaved(undefined); api.getConsultation(visitId).then(s => { if (live) setSaved(s); }).catch(() => { if (live) { setSaved(undefined); setNotice('load'); } }); return () => { live = false; }; }, [visitId]);
  function build(): Consultation | null {
    const c: Consultation = {}; for (const [k] of TEXT_KEYS) if (text[k]?.trim()) (c as Record<string, unknown>)[k] = text[k];
    const v: Record<string, number> = {}; for (const [k] of VITAL_KEYS) if (vit[k]?.trim()) { const n = Number(vit[k]); if (!Number.isFinite(n)) return null; v[k] = n; } if (Object.keys(v).length) c.vitals = v;
    const list = inv.filter(i => i.name.trim()).map(i => ({ name: i.name, ...(i.category.trim() ? { category: i.category } : {}), ...(i.notes.trim() ? { notes: i.notes } : {}) })); if (list.length) c.investigations = list;
    if (fuReq !== null) { const f: NonNullable<Consultation['followUp']> = { required: fuReq }; if (fuReq && fuDays.trim()) { const d = Number(fuDays); if (!Number.isInteger(d)) return null; f.days = d; } if (fuIns.trim()) f.instructions = fuIns; c.followUp = f; }
    return Object.keys(c).length ? c : null;
  }
  function startEdit() {
    if (!saved) return; const c = saved.content as Record<string, unknown>;
    const tx: Record<string, string> = {}; for (const [k] of TEXT_KEYS) if (typeof c[k] === 'string') tx[k] = c[k] as string; setText(tx);
    const vv: Record<string, string> = {}; for (const [k, n] of Object.entries(saved.content.vitals ?? {})) vv[k] = String(n); setVit(vv);
    setInv((saved.content.investigations ?? []).map(i => ({ category: i.category ?? '', name: i.name, notes: i.notes ?? '' })));
    const f = saved.content.followUp; setFuReq(f ? f.required : null); setFuDays(f?.days ? String(f.days) : ''); setFuIns(f?.instructions ?? '');
    setReason(''); setConfirm(false); setStrongConfirm(false); setReviewing(false); setNotice(''); op.current = null; setEditing(true);
  }
  const changed = (): string[] => { const c = build(); if (!c || !saved) return []; return ALL_KEYS.filter(k => !same((c as Record<string, unknown>)[k], (saved.content as Record<string, unknown>)[k])); };
  const exEff = exMode || saved?.editPeriod === 'EXPIRED';
  async function revise() {
    if (busy || !saved) return; const c = build(); const ch = changed(); const strong = ch.filter(k => STRONG_KEYS.includes(k));
    if (!c || !ch.length || !reason.trim() || !confirm || (strong.length && !strongConfirm) || (exEff && (!necessity.trim() || ack.trim() !== EX_PHRASE[ar ? 0 : 1]))) { setNotice('invalid'); return; } setBusy(true); setNotice(''); op.current ??= crypto.randomUUID();
    try { await api.reviseConsultation({ operationId: op.current, visitId, expectedRevision: saved.revisionNo, consultation: c, reason, confirm: true, ...(strong.length ? { strongConfirm: true as const, reviewedStrongFields: strong } : {}), ...(exEff ? { necessity, acknowledgement: ack.trim() } : {}) }, csrf);
      op.current = null; setSaved(await api.getConsultation(visitId)); setEditing(false); setReviewing(false); setExMode(false); setNecessity(''); setAck(''); setHistory(null); onSaved?.(); }
    catch (e) { setNotice(e instanceof ApiFailure ? e.kind : 'unavailable'); if (e instanceof ApiFailure && e.kind === 'conflict') { try { const fresh = await api.getConsultation(visitId); setSaved(fresh); if (fresh.revisionNo !== saved.revisionNo) setNotice('stale'); else if (fresh.editPeriod === 'EXPIRED') setNotice('expired'); } catch { /* keep the generic conflict message */ } op.current = null; } } finally { setBusy(false); }
  }
  async function loadHistory() { try { setHistory(await api.getConsultationHistory(visitId)); } catch { setNotice('load'); } }
  async function save() {
    if (busy) return; const c = build(); if (!c) { setNotice('invalid'); return; } setBusy(true); setNotice(''); op.current ??= crypto.randomUUID();
    try { await api.saveConsultation({ operationId: op.current, visitId, consultation: c }, csrf); op.current = null; setSaved(await api.getConsultation(visitId)); onSaved?.(); }
    catch (e) { setNotice(e instanceof ApiFailure ? e.kind : 'unavailable'); } finally { setBusy(false); }
  }
  const MSG: Record<string, [string, string]> = { invalid: ['راجع القيم المدخلة.', 'Check the values entered.'], conflict: ['تعذر الحفظ: الكشف اتغيّر من نسخة تانية، أو انتهت مهلة التعديل (٧٢ ساعة كاملة من إغلاق الطبيب لليوم)، أو الزيارة مش مع الطبيب. حمّل الصفحة وراجع.', 'Could not save: the consultation was changed by another revision, the edit period ended (72 full hours after the Doctor closed the day), or the visit is not with the Doctor. Reload and check.'],
    stale: ['الكشف اتغيّر بنسخة تانية بعد ما فتحته. راجع النسخة الحالية والفروق وحاول تاني.', 'The consultation was changed by another revision after you opened it. Review the current version and the differences, then try again.'], expired: ['انتهت مهلة التعديل العادية. كمّل بالتصحيح الاستثنائي.', 'The normal edit period is over. Continue with the exceptional correction.'],
    forbidden: ['مش مسموح.', 'Not allowed.'], 'outcome-unknown': ['النتيجة غير معروفة. اضغط حفظ تاني بنفس البيانات.', 'The outcome is unknown. Press Save again with the same data.'], load: ['تعذر تحميل الكشف.', 'The consultation could not be loaded.'] };
  const ro = (k: string, label: string, v?: string | number) => v === undefined ? null : <div key={k}><dt className="text-sm opacity-70">{label}</dt><dd className="whitespace-pre-wrap" style={{ overflowWrap: 'anywhere' }}>{String(v)}</dd></div>;
  return <section dir={ar ? 'rtl' : 'ltr'} aria-label={t('الكشف', 'Consultation')} className="theme-panel rounded-xl p-4 mt-3">
    <h3 className="font-bold">{t('الكشف (الطبيب فقط)', 'Consultation (Doctor only)')}</h3>
    {saved === undefined && !notice ? <p className="text-sm">{t('جارٍ التحميل…', 'Loading…')}</p> : saved && !editing ? <>
      <p className="text-sm opacity-80 mb-2" role="status">{t(`محفوظ (نسخة ${saved.revisionNo}). أي تعديل بيتحفظ كنسخة جديدة باسم الدكتور وسببه ووقته، والنسخ القديمة تفضل. التعديل العادي متاح لحد ٧٢ ساعة كاملة بعد إغلاق الطبيب لليوم (بيتحدد من السيرفر). بعدها التصحيح الاستثنائي فقط، بضرورة مكتوبة وجملة تأكيد، وبيتعلّم في السجل. تسجيل الخروج ينهي الزيارة بس ولا يقفل حق التصحيح. حماية الملف والحالة لسه غير متاحة.`, `Saved (revision ${saved.revisionNo}). Any change is stored as a new revision with the Doctor, time and reason; earlier revisions are kept. Normal changes are allowed until 72 full hours after the Doctor closes the day (decided by the server). After that only an exceptional correction is possible, with a written necessity and a typed confirmation, and it is marked in the history. Recording the patient's exit ends the visit only and does not remove the right to correct. Protection of the patient file and the Case is not available yet.`)}</p>
      <div className="flex gap-2 mb-2"><button type="button" className="px-3 py-1 rounded-lg border" onClick={startEdit}>{t('عدّل الكشف', 'Edit consultation')}</button>
        <button type="button" className="px-3 py-1 rounded-lg border" onClick={() => void loadHistory()}>{t('سجل النسخ', 'Revision history')}</button></div>
      {history && <ol className="text-sm mb-2 space-y-1" aria-label={t('سجل النسخ', 'Revision history')}>{history.map(h => <li key={h.revisionNo} style={{ overflowWrap: 'anywhere' }}>{`#${h.revisionNo} · ${h.at}${h.exception ? t(' · استثنائي', ' · exceptional') : ''}${h.reason ? ' · ' + h.reason : ''}${h.necessity ? ' · ' + h.necessity : ''}${h.changedFields.length ? ' · ' + h.changedFields.map(k => FIELD_NAMES[k]?.[ar ? 1 : 0] ?? k).join(', ') : ''}`}</li>)}</ol>}
      <dl className="space-y-2">{TEXT_KEYS.map(([k, e, a]) => ro(k, ar ? a : e, (saved.content as Record<string, string | undefined>)[k]))}
        {saved.content.vitals && VITAL_KEYS.map(([k, e, a]) => ro(k, ar ? a : e, (saved.content.vitals as Record<string, number | undefined>)[k]))}
        {saved.content.investigations?.map((i, n) => ro('inv' + n, t('فحص مطلوب', 'Investigation'), [i.category, i.name, i.notes].filter(Boolean).join(' · ')))}
        {saved.content.followUp && ro('fu', t('المتابعة', 'Follow-up'), (saved.content.followUp.required ? t('مطلوبة', 'Required') + (saved.content.followUp.days ? ` ${saved.content.followUp.days}d` : '') : t('غير مطلوبة', 'Not required')) + (saved.content.followUp.instructions ? ' · ' + saved.content.followUp.instructions : ''))}</dl></> : <>
      <p className="text-sm opacity-80 mb-2">{t('بدون أدوية أو روشتة في هذه المرحلة. بعد الحفظ، التعديل بنسخة جديدة وسبب مكتوب.', 'No medications or Rx in this slice. After saving, changes are made as new revisions with a written reason.')}</p>
      {TEXT_KEYS.slice(0, 1).map(([k, e, a]) => <label key={k} className="block text-sm mt-2">{ar ? a : e}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={text[k] ?? ''} onChange={ev => { setText({ ...text, [k]: ev.target.value }); op.current = null; }} /></label>)}
      <fieldset className="mt-2"><legend className="text-sm">{t('العلامات الحيوية', 'Vitals')}</legend><div className="grid grid-cols-2 md:grid-cols-3 gap-2">{VITAL_KEYS.map(([k, e, a]) => <label key={k} className="text-sm">{ar ? a : e}<input inputMode="decimal" className="block w-full border rounded p-1 mt-1" value={vit[k] ?? ''} onChange={ev => { setVit({ ...vit, [k]: ev.target.value }); op.current = null; }} /></label>)}</div></fieldset>
      {TEXT_KEYS.slice(1).map(([k, e, a]) => <label key={k} className="block text-sm mt-2">{ar ? a : e}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={text[k] ?? ''} onChange={ev => { setText({ ...text, [k]: ev.target.value }); op.current = null; }} /></label>)}
      <fieldset className="mt-2"><legend className="text-sm">{t('الفحوصات المطلوبة', 'Investigations')}</legend>
        {inv.map((i, n) => <div key={n} className="flex flex-wrap gap-2 mb-1"><input aria-label={t('التصنيف', 'Category')} className="border rounded p-1" value={i.category} onChange={ev => { setInv(inv.map((x, m) => m === n ? { ...x, category: ev.target.value } : x)); op.current = null; }} />
          <input aria-label={t('الاسم', 'Name')} className="border rounded p-1" value={i.name} onChange={ev => { setInv(inv.map((x, m) => m === n ? { ...x, name: ev.target.value } : x)); op.current = null; }} />
          <input aria-label={t('ملاحظات', 'Notes')} className="border rounded p-1" value={i.notes} onChange={ev => { setInv(inv.map((x, m) => m === n ? { ...x, notes: ev.target.value } : x)); op.current = null; }} />
          <button type="button" className="px-2 border rounded" onClick={() => { setInv(inv.filter((_, m) => m !== n)); op.current = null; }}>{t('احذف', 'Remove')}</button></div>)}
        {inv.length < 50 && <button type="button" className="px-3 py-1 rounded-lg border text-sm" onClick={() => setInv([...inv, { category: '', name: '', notes: '' }])}>{t('أضف فحصًا', 'Add investigation')}</button>}</fieldset>
      <fieldset className="mt-2"><legend className="text-sm">{t('المتابعة', 'Follow-up')}</legend><div className="flex gap-2">
        <button type="button" aria-pressed={fuReq === true} className="px-3 py-1 rounded-lg border" onClick={() => { setFuReq(fuReq === true ? null : true); op.current = null; }}>{t('مطلوبة', 'Required')}</button>
        <button type="button" aria-pressed={fuReq === false} className="px-3 py-1 rounded-lg border" onClick={() => { setFuReq(fuReq === false ? null : false); setFuDays(''); op.current = null; }}>{t('غير مطلوبة', 'Not required')}</button></div>
        {fuReq === true && <label className="block text-sm mt-1">{t('بعد كام يوم', 'In days')}<input inputMode="numeric" className="block border rounded p-1 mt-1" value={fuDays} onChange={ev => { setFuDays(ev.target.value); op.current = null; }} /></label>}
        {fuReq !== null && <label className="block text-sm mt-1">{t('تعليمات المتابعة', 'Follow-up instructions')}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={fuIns} onChange={ev => { setFuIns(ev.target.value); op.current = null; }} /></label>}</fieldset>
      {editing ? <>
        <button type="button" className="mt-3 px-3 py-1 rounded-lg border" onClick={() => setReviewing(true)}>{t('راجع التغييرات', 'Review changes')}</button>
        <button type="button" className="mt-3 mx-2 px-3 py-1 rounded-lg border" onClick={() => { setEditing(false); setReviewing(false); setExMode(false); setNecessity(''); setAck(''); setNotice(''); }}>{t('إلغاء التعديل', 'Cancel edit')}</button>
        {reviewing && (() => { const ch = changed(); const strong = ch.filter(k => STRONG_KEYS.includes(k)); const c = (build() ?? {}) as Record<string, unknown>; const o = saved!.content as Record<string, unknown>;
          return <div className="mt-2 border rounded p-2" role="group" aria-label={t('مراجعة التغييرات', 'Review of changes')}>
            {!ch.length ? <p className="text-sm">{t('لا توجد تغييرات.', 'No changes.')}</p> : <ul className="text-sm mb-2">{ch.map(k => <li key={k} style={{ overflowWrap: 'anywhere' }}>{`${FIELD_NAMES[k][ar ? 1 : 0]}${STRONG_KEYS.includes(k) ? t(' (مراجعة أقوى)', ' (stronger review)') : ''}: ${show(o[k])} → ${show(c[k])}`}</li>)}</ul>}
            <label className="block text-sm">{t('سبب التعديل (مطلوب)', 'Reason for the change (required)')}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={reason} onChange={ev => { setReason(ev.target.value); op.current = null; }} /></label>
            <label className="block text-sm mt-1"><input type="checkbox" checked={confirm} onChange={ev => { setConfirm(ev.target.checked); op.current = null; }} /> {t('أؤكد هذا التعديل بصفتي الطبيب', 'I confirm this change as the Doctor')}</label>
            {strong.length > 0 && <label className="block text-sm mt-1"><input type="checkbox" checked={strongConfirm} onChange={ev => { setStrongConfirm(ev.target.checked); op.current = null; }} /> {t('راجعت تغييرات العلاج/الفحوصات أعلاه وأؤكدها مرة ثانية', 'I reviewed the treatment/investigation changes above and confirm them a second time')}</label>}
            {exEff ? <div className="mt-2 border rounded p-2" role="group" aria-label={t('تصحيح استثنائي بعد المهلة', 'Exceptional correction after the period')}>
              <p className="text-sm">{t('انتهت مهلة التعديل العادية (٧٢ ساعة كاملة من إغلاق الطبيب). التصحيح الاستثنائي بيتحفظ كنسخة جديدة باسمك ووقته وسببه وضرورته، من غير مسح القديم ومن غير فتح مهلة جديدة.', 'The normal edit period (72 full hours after the Doctor closed the day) is over. An exceptional correction is stored as a new revision with your name, time, reason and necessity. Earlier revisions are kept and no new period is opened.')}</p>
              <label className="block text-sm mt-1">{t('ضرورة التصحيح الاستثنائي (مطلوب)', 'Why this correction is necessary now (required)')}<textarea className="block w-full border rounded p-2 mt-1" rows={2} maxLength={4000} value={necessity} onChange={ev => { setNecessity(ev.target.value); op.current = null; }} /></label>
              <label className="block text-sm mt-1">{t('اكتب عبارة التأكيد كما هي:', 'Type the confirmation sentence exactly:')} <span style={{ overflowWrap: 'anywhere' }}>{EX_PHRASE[ar ? 0 : 1]}</span><input className="block w-full border rounded p-2 mt-1" maxLength={200} value={ack} onChange={ev => { setAck(ev.target.value); op.current = null; }} /></label></div>         : null}
            <button type="button" disabled={busy || !ch.length || !reason.trim() || !confirm || (strong.length > 0 && !strongConfirm) || (exEff && (!necessity.trim() || ack.trim() !== EX_PHRASE[ar ? 0 : 1]))} onClick={() => void revise()} style={dis(busy || !ch.length || !reason.trim() || !confirm || (strong.length > 0 && !strongConfirm) || (exEff && (!necessity.trim() || ack.trim() !== EX_PHRASE[ar ? 0 : 1])))} className="mt-2 px-3 py-1 rounded-lg border">{exEff ? t('احفظ كنسخة استثنائية', 'Save as exceptional revision') : t('احفظ كنسخة جديدة', 'Save as new revision')}</button></div>; })()}
      </> : <button type="button" disabled={busy} style={dis(busy)} onClick={() => void save()} className={PRIMARY + ' mt-3'}>{t('احفظ الكشف', 'Save consultation')}</button>}</>}
    {notice && <p role="alert" className="text-sm mt-2">{MSG[notice]?.[ar ? 0 : 1] ?? t('تعذر تنفيذ العملية.', 'The action could not be completed.')}</p>}
  </section>;
}
