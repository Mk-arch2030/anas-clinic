import React, { useEffect, useRef, useState } from 'react';
import type { ClinicPatient } from '../integration/clinic-boundary';
import type { ConnectedPatientSession } from '../integration/connected-patient-session';
import { ApiFailure } from '../integration/web-api-client';
import { createWorkflowApi, type PersonalField, type PersonalEditRow, type PersonalEditState } from '../integration/workflow-api';
import { calculateDetailedAge } from '../domain/patientAge';

// Doctor-only correction of the five personal fields on a registered patient's card (owner, WhatsApp Nov 25 9:02 to 9:05 PM).
// Past History, allergies, consultation, CPN and registration date are not here. A written reason and a confirmation are required; old and new values are kept on the server.
// A Nurse sees nothing here. The history is Doctor only (owner, Nov 25 9:32 PM). The Nurse edit path is NOT built.
const clinicTime = (iso: string, ar: boolean) => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso; return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(d) + ' (Africa/Cairo)'; };
const FIELDS: PersonalField[] = ['name', 'profession', 'phone', 'gender', 'dateOfBirth'];
const LABEL: Record<PersonalField, [string, string]> = { name: ['الاسم', 'Name'], profession: ['المهنة', 'Profession'], phone: ['التليفون', 'Phone'], gender: ['النوع', 'Gender'], dateOfBirth: ['تاريخ الميلاد', 'Date of birth'] };
type EditablePatient = Pick<ClinicPatient, 'patientId' | 'clinicPatientNumber' | 'name' | 'profession' | 'phone' | 'gender' | 'dateOfBirth'>;
const blockText = (st: PersonalEditState, ar: boolean) => st === 'CONSULTATION_IN_PROGRESS'
  ? (ar ? 'التعديل متوقف: الكشف جارٍ مع الطبيب. يُتاح تاني بعد خروج المريض.' : 'Editing is paused: the consultation is in progress. It opens again after the patient exits.')
  : st === 'NO_OPEN_DAY' ? (ar ? 'التعديل غير متاح: لا يوجد يوم عيادة مفتوح.' : 'Editing is not available: there is no open clinic day.') : '';
function PersonalEditForm({ patient, csrf, role, language, onSaved, block = 'OPEN', onConflict }: { patient: EditablePatient; csrf: string; role: 'Doctor' | 'Nurse'; language: 'ar' | 'en'; onSaved: (cpn: string, notice?: string) => void; block?: PersonalEditState; onConflict?: () => Promise<PersonalEditState | null> }) {
  const ar = language === 'ar'; const blocked = block !== 'OPEN'; const api = useRef(createWorkflowApi(window.location.origin)).current;
  const current: Record<PersonalField, string> = { name: patient.name, profession: patient.profession, phone: patient.phone, gender: patient.gender, dateOfBirth: patient.dateOfBirth ?? '' };
  const [open, setOpen] = useState(false); const [form, setForm] = useState(current); const [reason, setReason] = useState('');
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const op = useRef<{ key: string; id: string } | null>(null);
  const [hist, setHist] = useState<PersonalEditRow[] | null>(null); const [histErr, setHistErr] = useState(false);
  async function loadHistory() { setHistErr(false); try { setHist(await api.personalEditHistory(patient.patientId)); } catch { setHist(null); setHistErr(true); } }
  const changed = FIELDS.filter(f => form[f] !== current[f]);
  const invalid = (f: PersonalField) => (f === 'name' || f === 'phone') ? !form[f].trim() : f === 'dateOfBirth' ? !current.dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(form[f]) : false;
  const bad = changed.some(invalid);
  const oldAge = current.dateOfBirth ? calculateDetailedAge(current.dateOfBirth)?.years : null;
  let newAge: number | null | undefined = null; try { newAge = /^\d{4}-\d{2}-\d{2}$/.test(form.dateOfBirth) ? calculateDetailedAge(form.dateOfBirth)?.years : null; } catch { newAge = null; }
  const errText = (e: unknown) => {
    const k = e instanceof ApiFailure ? e.kind : '';
    if (k === 'conflict' && role === 'Nurse') return ar ? 'التعديل غير متاح الآن: لا يوجد يوم عيادة مفتوح، أو الكشف جارٍ مع الطبيب (يُتاح بعد خروج المريض)، أو البيانات اتغيّرت. حدّث وراجع القيم.' : 'Editing is not available now: no open clinic day, or the consultation is in progress (available after the patient exits), or the data changed. Refresh and check the values.';
    if (k === 'conflict') return ar ? 'البيانات اتغيّرت من حد تاني أو الطلب متعارض. اعمل بحث تاني وراجع القيم الحالية قبل التعديل.' : 'The data changed since you opened it, or the request conflicts. Search again and review the current values.';
    if (k === 'forbidden' || k === 'unauthorized') return role === 'Nurse' ? (ar ? 'الطبيب لم يفوّضك بتعديل البيانات الشخصية.' : 'The Doctor has not delegated personal-data editing to you.') : (ar ? 'التعديل ده للطبيب فقط.' : 'Only the Doctor can edit personal data.');
    if (k === 'invalid') return ar ? 'قيمة غير صالحة. راجع الحقول (تاريخ الميلاد مش في المستقبل، النوع Male أو Female، والاسم والتليفون مش فاضيين).' : 'Invalid value. Check the fields (date of birth not in the future, name and phone not empty).';
    if (k === 'outcome-unknown') return ar ? 'مش متأكد هل اتحفظ. ابحث عن المريض تاني وراجع قبل ما تعيد.' : 'Unsure whether it was saved. Search for the patient again and check before retrying.';
    return ar ? 'تعذّر الحفظ.' : 'Could not save.';
  };
  async function save() {
    if (busy || blocked || !changed.length || bad || !reason.trim() || !confirm) return; setBusy(true); setMsg(null);
    const key = patient.patientId + '\u0000' + JSON.stringify(changed.map(f => [f, current[f], form[f]])) + '\u0000' + reason.trim();
    if (op.current?.key !== key) op.current = { key, id: crypto.randomUUID() };
    const changes: Partial<Record<PersonalField, string>> = {}, expected: Partial<Record<PersonalField, string>> = {};
    for (const f of changed) { changes[f] = form[f]; expected[f] = current[f]; }
    try {
      await api.editPatientPersonal({ operationId: op.current.id, patientId: patient.patientId, reason: reason.trim(), changes, expected }, csrf);
      op.current = null; setOpen(false); setReason(''); setConfirm(false);
      const okText = ar ? 'اتحفظ التصحيح. القيمة القديمة والجديدة واسمك ووقت التعديل والسبب محفوظين، ولم يُحذف شيء.' : 'Correction saved. Old and new values, your name, the time and the reason are kept; nothing was deleted.';
      setMsg({ kind: 'ok', text: okText });
      onSaved(patient.clinicPatientNumber, okText);
    } catch (e) {
      let text = errText(e);
      if (role === 'Nurse' && e instanceof ApiFailure && e.kind === 'conflict' && onConflict) { const st = await onConflict().catch(() => null); if (st && st !== 'OPEN') text = blockText(st, ar); else if (st === 'OPEN') text = ar ? 'البيانات اتغيّرت من حد تاني. راجع القيم الحالية وحاول تاني.' : 'The data changed since you opened it. Review the current values and try again.'; }
      setMsg({ kind: 'err', text });
    } finally { setBusy(false); }
  }
  return <div dir={ar ? 'rtl' : 'ltr'} className="pt-2 border-t theme-border text-xs">
    {blocked && <p role="status" className="theme-status-danger mb-2">{blockText(block, ar)}</p>}
    {msg && !(blocked && msg.kind === 'err') && <p role={msg.kind === 'err' ? 'alert' : 'status'} className={msg.kind === 'err' ? 'theme-status-danger mb-2' : 'mb-2'}>{msg.text}</p>}
    {!open
      ? <button type="button" disabled={busy || blocked} style={blocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined} onClick={() => { setForm(current); setReason(''); setConfirm(false); setMsg(null); setOpen(true); }} className="w-full px-3 py-2 rounded-lg theme-action-secondary">{ar ? 'تعديل البيانات الشخصية' : 'Edit personal information'}</button>
      : <fieldset disabled={busy} className="space-y-2">
        <legend className="font-semibold">{ar ? 'تعديل البيانات الشخصية فقط' : 'Edit personal information only'}</legend>
        <p className="opacity-80">{ar ? 'الاسم والمهنة والتليفون والنوع وتاريخ الميلاد. رقم الملف CPN وتاريخ التسجيل ثابتين، والتاريخ المرضي والحساسية والكشف خارج التعديل ده.' : 'Name, profession, phone, gender and date of birth. CPN and registration date stay fixed; Past History, allergies and the consultation are outside this edit.'}</p>
        {FIELDS.map(f => <label key={f} className="block">{LABEL[f][ar ? 0 : 1]}
          {f === 'gender'
            ? <select value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })} className="block w-full border rounded p-1 mt-1"><option value="Male">{ar ? 'ذكر' : 'Male'}</option><option value="Female">{ar ? 'أنثى' : 'Female'}</option></select>
            : <input type={f === 'dateOfBirth' ? 'date' : 'text'} dir={f === 'phone' || f === 'dateOfBirth' ? 'ltr' : undefined} maxLength={256} disabled={f === 'dateOfBirth' && !current.dateOfBirth} value={form[f]} onChange={e => setForm({ ...form, [f]: e.target.value })} className="block w-full border rounded p-1 mt-1" />}
          {changed.includes(f) && invalid(f) && <span role="alert" className="theme-status-danger block">{ar ? 'قيمة غير صالحة.' : 'Not a valid value.'}</span>}
        </label>)}
        {changed.includes('dateOfBirth') && !invalid('dateOfBirth') && <p role="status">{ar ? `العمر المحسوب هيتغير من ${oldAge ?? '؟'} إلى ${newAge ?? '؟'} سنة.` : `The derived age will change from ${oldAge ?? '?'} to ${newAge ?? '?'} years.`}</p>}
        <label className="block">{ar ? 'سبب التعديل (مطلوب)' : 'Reason for the change (required)'}
          <textarea value={reason} maxLength={1000} onChange={e => { setReason(e.target.value); setConfirm(false); }} className="block w-full border rounded p-1 mt-1" /></label>
        {changed.length > 0 && <ul aria-label={ar ? 'ملخص التغيير' : 'Change summary'} className="list-disc ps-5">{changed.map(f => <li key={f}>{LABEL[f][ar ? 0 : 1]}: <span dir="auto">{current[f] || (ar ? '(فاضي)' : '(empty)')}</span> → <span dir="auto">{form[f] || (ar ? '(فاضي)' : '(empty)')}</span></li>)}</ul>}
        <label className="flex items-center gap-2"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} />{ar ? 'أؤكد حفظ هذا التصحيح' : 'I confirm saving this correction'}</label>
        <div className="flex gap-2">
          <button type="button" disabled={busy || blocked || !changed.length || bad || !reason.trim() || !confirm} style={blocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined} onClick={() => void save()} className="px-3 py-2 rounded-lg theme-action-primary">{ar ? 'حفظ التصحيح' : 'Save correction'}</button>
          <button type="button" disabled={busy} onClick={() => { setOpen(false); setMsg(null); }} className="px-3 py-2 rounded-lg theme-action-secondary">{ar ? 'إلغاء' : 'Cancel'}</button>
        </div>
      </fieldset>}
    {role === 'Doctor' && <div className="mt-2">
      <button type="button" className="w-full px-3 py-2 rounded-lg theme-action-secondary" onClick={() => void loadHistory()}>{ar ? 'سجل تعديل البيانات الشخصية (للطبيب فقط)' : 'Personal-data edit history (Doctor only)'}</button>
      {histErr && <p role="alert" className="theme-status-danger mt-1">{ar ? 'تعذر تحميل السجل.' : 'The history could not be loaded.'}</p>}
      {hist && <div aria-label={ar ? 'سجل التعديلات' : 'Edit history'} className="mt-2 space-y-2">
        {hist.length === 0 ? <p>{ar ? 'لا توجد تعديلات.' : 'No edits yet.'}</p> : hist.map(h => <div key={h.operationId + h.editedBy} className="border theme-border rounded-lg p-2">
          <p className="font-semibold"><bdi dir="ltr">{clinicTime(h.editedAt, ar)}</bdi> · {h.editedByRole === 'Doctor' ? (ar ? 'الطبيب' : 'Doctor') : h.editedByRole === 'Nurse' ? (ar ? 'الممرض' : 'Nurse') : (ar ? 'غير معروف' : 'Unknown')} <bdi dir="ltr" className="font-normal opacity-70">({ar ? 'مرجع' : 'ref'} {h.editedBy.slice(0, 8)})</bdi></p>
          <p>{ar ? 'يوم العيادة: ' : 'Clinic day: '}<bdi dir="ltr">{h.workingDate ?? (ar ? 'بدون يوم مفتوح' : 'no open day')}</bdi></p>
          <p>{ar ? 'السبب: ' : 'Reason: '}<span dir="auto">{h.reason}</span></p>
          <ul className="list-disc ps-5">{h.changes.map(c => <li key={c.field}>{LABEL[c.field][ar ? 0 : 1]}: <span dir="auto">{c.oldValue || (ar ? '(فاضي)' : '(empty)')}</span> → <span dir="auto">{c.newValue || (ar ? '(فاضي)' : '(empty)')}</span></li>)}</ul>
        </div>)}
      </div>}
    </div>}
  </div>;
}

// Doctor: shown on the patient card in the Patient Directory (history is Doctor only).
export function PatientPersonalEdit({ patient, model, language, onSaved }: { patient: ClinicPatient; model: ConnectedPatientSession; language: 'ar' | 'en'; onSaved: (cpn: string, notice?: string) => void }) {
  const session = model.getSnapshot().session;
  if (!(session.state === 'authenticated' && session.session?.role === 'Doctor')) return null;
  return <PersonalEditForm patient={patient} csrf={session.session?.csrf ?? ''} role="Doctor" language={language} onSaved={onSaved} />;
}

// Nurse: only with the explicit PATIENT_PERSONAL_EDIT grant. The five fields are read through the grant-gated route (403 without the grant renders nothing). No history, nothing clinical.
export function NursePersonalEdit({ patientId, csrf, language }: { patientId: string; csrf: string; language: 'ar' | 'en' }) {
  const api = useRef(createWorkflowApi(window.location.origin)).current;
  const [p, setP] = useState<EditablePatient | null>(null); const [st, setSt] = useState<PersonalEditState>('OPEN'); const [seq, setSeq] = useState(0); const [notice, setNotice] = useState('');
  useEffect(() => { let live = true; setP(null); api.personalFields(patientId).then(x => { if (live) { setP(x.patient); setSt(x.editState); } }).catch(() => { if (live) setP(null); }); return () => { live = false; }; }, [patientId, seq]);
  // State only (no reset of the open form): used after a 409 and on focus so the screen shows the real reason and disables Save. The server still re-checks under lock on every save.
  const refreshState = async () => { const x = await api.personalFields(patientId); setSt(x.editState); return x.editState; };
  useEffect(() => { const f = () => { void refreshState().catch(() => undefined); }; window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [patientId]);
  if (!p) return null;
  return <div>{notice && <p role="status" className="text-xs mb-2">{notice}</p>}<PersonalEditForm key={seq + p.name + p.phone + p.profession + p.gender + p.dateOfBirth} patient={p} csrf={csrf} role="Nurse" language={language} block={st} onConflict={refreshState} onSaved={(_c, n) => { setNotice(n ?? ''); setSeq(x => x + 1); }} /></div>;
}
