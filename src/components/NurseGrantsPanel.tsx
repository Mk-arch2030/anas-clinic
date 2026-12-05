import React, { useEffect, useState } from 'react';
import type { ClinicBoundary } from '../integration/clinic-boundary';
import { NURSE_CAPABILITIES, type NurseCapability } from '../integration/web-api-client';

export const LABELS: Record<NurseCapability, { ar: string; en: string }> = {
  ARRIVAL: { ar: 'تسجيل وصول المريض', en: 'Record patient arrival' },
  PATIENT_DATA_RECORDING: { ar: 'تسجيل بيانات المريض', en: 'Record patient data' },
  EXIT: { ar: 'تسجيل خروج المريض', en: 'Record patient exit' },
  DOCTOR_NOTIFICATION: { ar: 'إخطار الطبيب', en: 'Notify the Doctor' },
  VISIT_START: { ar: 'بدء الزيارة', en: 'Start a visit' },
  OPERATIONAL_VIEW: { ar: 'رؤية اليوم: المرضى وعناوين الحالات والوصول المعلّق', en: 'Today\'s view: patients, case titles, pending arrivals' },
  PATIENT_PERSONAL_EDIT: { ar: 'تعديل البيانات الشخصية للمريض', en: 'Edit patient personal data' },
  PATIENT_REGISTER: { ar: 'تسجيل مريض جديد ببيانات أساسية', en: 'Register a new patient (basic data)' },
};
// What each capability does today, as enforced by the server routes. Dependencies: recording an arrival needs BOTH ARRIVAL and PATIENT_DATA_RECORDING
// (POST /arrivals); starting a visit needs VISIT_START (POST /visits/start); the Nurse screen needs OPERATIONAL_VIEW to find patients, case titles and pending arrivals.
// PATIENT_DATA_RECORDING has no other route: it is not personal-data editing (that is the separate PATIENT_PERSONAL_EDIT). DOCTOR_NOTIFICATION has no route. EXIT is connected: server route POST /visits/exit (needs a saved consultation and an open Clinic Day) and a Nurse exit list that needs EXIT together with OPERATIONAL_VIEW.
const USE: Record<NurseCapability, { ar: string; en: string } | null> = {
  ARRIVAL: { ar: 'موصّل: لازم معاه تسجيل بيانات المريض', en: 'connected: also needs Record patient data' },
  PATIENT_DATA_RECORDING: { ar: 'مطلوب مع تسجيل الوصول فقط، ومفيش تعديل لسجل المريض (تعديل البيانات الشخصية صلاحية مستقلة)', en: 'required only for recording arrival; no patient-record editing (personal-data editing is a separate permission)' },
  EXIT: { ar: 'موصّل: بعد حفظ الكشف ويوم مفتوح، وشاشة الممرض تعرض قائمة الخروج فقط مع رؤية اليوم', en: "connected: needs a saved consultation and an open day; the Nurse exit list shows only together with Today's view" },
  DOCTOR_NOTIFICATION: null,
  VISIT_START: { ar: 'موصّل: شاشة الممرض بتحتاج رؤية اليوم عشان تلاقي الوصول والحالة', en: "connected: the Nurse screen also needs Today's view to find the arrival and case" },
  OPERATIONAL_VIEW: { ar: 'موصّل: قراءة فقط', en: 'connected: read-only' },
  PATIENT_PERSONAL_EDIT: { ar: 'موصّل (مستقل): الاسم والمهنة والتليفون والنوع وتاريخ الميلاد فقط بسبب مكتوب، داخل يوم عيادة مفتوح ولا يعمل أثناء الكشف مع الطبيب. شاشة الممرض تحتاج رؤية اليوم لاختيار المريض. السجل للطبيب فقط', en: "connected (independent): name, profession, phone, gender and date of birth only, with a written reason, inside an open clinic day and never during the consultation. The Nurse screen needs Today's view to pick the patient. History is Doctor only" },
  PATIENT_REGISTER: { ar: 'موصّل: جوه يوم عيادة مفتوح بس. تسجيل مريض جديد ببيانات أساسية فقط (اسم، تليفون، نوع، تاريخ ميلاد، مهنة) والتاريخ المرضي يفضل للطبيب. شاشة الممرض تحتاج رؤية اليوم عشان تلاقي المرضى، وتسجيل الوصول خطوة تانية لوحده', en: "connected: inside an open clinic day only. Registers a new patient with basic data only (name, phone, gender, date of birth, profession); past history stays the Doctor's. The Nurse screen also needs Today's view, and recording the arrival is a separate step" },
};
const FAILURE: Record<string, { ar: string; en: string }> = {
  unauthorized: { ar: 'الجلسة غير معتمدة (سجّل الدخول من جديد)', en: 'session not accepted (sign in again)' },
  forbidden: { ar: 'غير مسموح', en: 'not allowed' },
  'not-found': { ar: 'المسار غير موجود', en: 'route not found' },
  invalid: { ar: 'طلب غير صالح', en: 'invalid request' },
  throttled: { ar: 'محاولات كثيرة، انتظر قليلًا', en: 'too many requests, wait a moment' },
  conflict: { ar: 'تعارض في بيانات التفويض', en: 'delegation data conflict' },
  unavailable: { ar: 'الخادم غير متاح أو الرد غير مفهوم', en: 'server unavailable or unreadable reply' },
};
// Doctor-only. Every capability starts off. Nothing here grants by default; each change is one explicit Doctor action.
export function NurseGrantsPanel({ boundary, language }: { boundary: ClinicBoundary; language: 'ar' | 'en' }) {
  const api = boundary.nurseGrants; const ar = language === 'ar';
  const [, tick] = useState(0); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  // Quiet automatic retries (1s, 2.5s, 5s) when the box is still empty: the first load can land while the session is being re-checked.
  const DELAYS = [1000, 2500, 5000];
  const reload = (step = -1) => { setError(null); void api?.load().then(() => { if (step + 1 < DELAYS.length && !api.get()) setTimeout(() => reload(step + 1), DELAYS[step + 1]); }, e => { setError(e.message); if (step + 1 < DELAYS.length) setTimeout(() => reload(step + 1), DELAYS[step + 1]); }).finally(() => tick(n => n + 1)); };
  useEffect(() => { reload(); }, [api]);
  if (!api) return null;
  const delegation = api.get();
  const act = async (action: 'grant' | 'revoke', capability: NurseCapability) => {
    setBusy(true); setError(null);
    try { await api.change(action, capability); } catch (e: any) { setError(e.message); } finally { setBusy(false); tick(n => n + 1); }
  };
  return (
    <section dir={ar ? 'rtl' : 'ltr'} className="m-4 rounded-xl border p-4" aria-label={ar ? 'صلاحيات الممرض' : 'Nurse permissions'}>
      <h2 className="font-bold mb-1">{ar ? 'صلاحيات الممرض (يحددها الطبيب فقط)' : 'Nurse permissions (set by the Doctor only)'}</h2>
      <p role="note" className="text-sm mb-3 font-semibold">{ar ? 'تسجيل الوصول يحتاج صلاحيتين معًا: تسجيل الوصول وتسجيل بيانات المريض. بدء الزيارة يحتاج صلاحيته، وشاشة الممرض تحتاج رؤية اليوم لتعرض المرضى والوصول. الخروج موصّل لكن شاشة الممرض تعرضه فقط مع رؤية اليوم. الإخطار غير موصّل: بيتحفظ فقط وتفعيله لا يمنح الممرض أي قدرة. الممرض لا يقدر إلا على ما فعّلته له.' : 'Recording arrival needs two permissions together: Record patient arrival and Record patient data. Starting a visit needs its own permission, and the Nurse screen needs Today\'s view to show patients and arrivals. Exit is connected, but the Nurse screen shows it only together with Today\'s view. Notification is not connected: stored only, so turning it on gives the Nurse no ability. A Nurse can do only what you turn on.'}</p>
      <p className="text-sm opacity-70 mb-3">{ar ? 'كل صلاحية معطّلة افتراضيًا. تفعيلها قرار صريح من الطبيب، ويمكن سحبها في أي وقت.' : 'Every permission is off by default. Turning one on is an explicit Doctor decision and can be withdrawn at any time.'}</p>
      {!delegation ? <div className="text-sm">
          <p data-testid="grants-status">{(() => { const n = api.note?.() ?? ''; const waiting = !api.failure?.() && (n === 'loading' || n.startsWith('waiting-session')); return waiting ? (ar ? 'جارٍ تحميل الصلاحيات…' : 'Loading permissions…') : (ar ? 'تعذر تحميل الصلاحيات.' : 'Permissions are not loaded.'); })()}</p>
          {api.failure?.() && <p className="opacity-70" data-testid="grants-failure-kind">{ar ? 'السبب: ' : 'Reason: '}{FAILURE[api.failure()!]?.[language] ?? api.failure()}</p>}
          {!api.failure?.() && api.note?.() && <p className="opacity-50 text-xs" data-testid="grants-note">{ar ? 'حالة: ' : 'State: '}{api.note()}</p>}
          <button type="button" onClick={() => reload()} className="mt-2 px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'إعادة المحاولة' : 'Try again'}</button>
        </div>
        : delegation.mode !== 'LIMITED' ? <p className="text-sm">{ar ? 'نمط التفويض غير قابل للتعديل هنا.' : 'This delegation mode cannot be edited here.'}</p>
        : <ul className="space-y-2">{NURSE_CAPABILITIES.map(c => {
          const on = delegation.capabilities.includes(c);
          return <li key={c} className="flex items-center justify-between gap-3">
            <span>{LABELS[c][language]} <small className="opacity-60">{USE[c] ? `(${USE[c]![language]})` : (ar ? '(غير موصّل بعد)' : '(not connected yet)')}</small></span>
            <button type="button" disabled={busy} aria-pressed={on} onClick={() => act(on ? 'revoke' : 'grant', c)}
              className={`px-3 py-1 rounded-lg text-sm disabled:opacity-50 ${on ? 'theme-action-secondary' : 'theme-action-primary'}`}>{on ? (ar ? 'سحب' : 'Revoke') : (ar ? 'منح' : 'Grant')}</button>
          </li>; })}</ul>}
      {error && <p role="alert" className="text-sm mt-2">{error}</p>}
    </section>
  );
}
