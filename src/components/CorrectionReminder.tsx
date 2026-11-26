import React, { useEffect, useRef, useState } from 'react';
import type { ConnectedPatientSession } from '../integration/connected-patient-session';
import { createWorkflowApi, type PendingCorrections } from '../integration/workflow-api';
// Doctor-only reminder (information only): unauthorized Prescription correction drafts (version 2 or later) whose 72-hour edit period is over, shown while the first Clinic Day opened after that expiry is open.
// It does not authorize, complete or send anything, and it does not change the 72-hour protection. Initial (version 1) drafts left on closed days are not covered, and the text says so.
const clinicTime = (iso: string, ar: boolean) => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso; return new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(d) + ' (Africa/Cairo)'; };
export function CorrectionReminder({ model, language }: { model: ConnectedPatientSession; language: 'ar' | 'en' }) {
  const ar = language === 'ar'; const api = useRef(createWorkflowApi(window.location.origin)).current;
  const session = model.getSnapshot().session; const isDoctor = session.state === 'authenticated' && session.session?.role === 'Doctor';
  const [data, setData] = useState<PendingCorrections | null>(null);
  useEffect(() => { if (!isDoctor) return; let live = true; api.pendingCorrections().then(d => { if (live) setData(d); }).catch(() => { if (live) setData(null); }); return () => { live = false; }; }, [isDoctor]);
  if (!isDoctor || !data || data.rows.length === 0) return null;
  const title = ar ? 'تنبيه للطبيب: مسودات تصحيح روشتة تنتظر الاعتماد' : 'Doctor reminder: prescription correction drafts awaiting authorization';
  return <section role="status" aria-label={title} dir={ar ? 'rtl' : 'ltr'} className="theme-panel rounded-xl p-4 mb-4 border">
    <h3 className="font-bold">{title}</h3>
    <p className="text-sm">{ar ? 'انتهت مهلة التعديل العادية (٧٢ ساعة كاملة من إغلاق الدكتور لليوم) لمسودات التصحيح دي. افتح ملف المريض ثم زيارات الأيام المقفولة للمتابعة. التنبيه معلومة فقط: مفيش اعتماد أو إنهاء تلقائي، والأصل المعتمد محفوظ زي ما هو.' : 'The normal edit period (72 full hours after the Doctor closed the day) is over for these correction drafts. Open the patient file, then Visits of closed days, to continue. This is information only: nothing is authorized or completed automatically, and the authorized original stays as it is.'}</p>
    <ul className="text-sm space-y-1 mt-1">{data.rows.map(r => <li key={r.visitId} style={{ overflowWrap: 'anywhere' }}><bdi dir="ltr">{r.patientNumber}</bdi> · <bdi dir="ltr">{r.workingDate}</bdi> · <bdi>{r.caseSummary.slice(0, 60)}</bdi> · {ar ? `مسودة إصدار ${r.version}` : `draft version ${r.version}`}{r.exceptionStarted ? (ar ? ' (بدأت بإجراء استثنائي)' : ' (exceptional procedure started)') : ''} · {ar ? 'انتهت المهلة ' : 'period ended '}<bdi dir="ltr">{clinicTime(r.expiredAt, ar)}</bdi></li>)}</ul>
    <p className="text-xs opacity-80 mt-2">{ar ? 'مش مشمول في التنبيه ده: مسودات الروشتة الأولى (إصدار ١) المتروكة في أيام مقفولة' : 'Not covered by this reminder: initial (version 1) prescription drafts left on closed days'}{data.initialDraftsNotCovered > 0 ? (ar ? ` (عددها الآن ${data.initialDraftsNotCovered}).` : ` (currently ${data.initialDraftsNotCovered}).`) : '.'}</p></section>;
}
