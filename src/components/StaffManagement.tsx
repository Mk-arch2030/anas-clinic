import React, { useEffect, useState } from 'react';
import type { StaffNurse, StaffNurseEntry } from '../integration/web-api-client';
import type { ClinicBoundary } from '../integration/clinic-boundary';
import { NurseGrantsPanel } from './NurseGrantsPanel';

// Doctor-only clinic and staff management. Stage C: layout only. The nurse account actions
// (create, enable/disable, reset password) are shown as "coming" and call nothing.
function NurseCard({ boundary, language }: { boundary: ClinicBoundary; language: 'ar' | 'en' }) {
  const ar = language === 'ar';
  const [nurse, setNurse] = useState<StaffNurse | null>(null);
  const [many, setMany] = useState<readonly StaffNurseEntry[]>([]); const [limit, setLimit] = useState<number | null>(null); const [empty, setEmpty] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const load = () => {
    if (!boundary.staff) { setLoading(false); return; }
    setLoading(true); setFailed(false);
    // B1: ask for the whole list. One nurse keeps the single-nurse card (with the A2 switch); several are shown read only until B2.
    boundary.staff.loadNurses().then(r => {
      setLimit(r.limit); setEmpty(r.nurses.length === 0);
      if (r.nurses.length === 1) { setNurse(r.nurses[0]); setMany([]); } else { setNurse(null); setMany(r.nurses); }
      setLoading(false); },
      () => { setFailed(true); setLoading(false); });
  };
  useEffect(() => { load(); }, [boundary]);
  const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState(false); const [err, setErr] = useState<string | null>(null);
  const change = async (enabled: boolean) => {
    if (!boundary.staff || busy) return;
    setBusy(true); setErr(null);
    try { setNurse(await boundary.staff.setNurseSignIn(enabled)); setConfirm(false); }
    catch { setErr(ar ? 'لم يتم التغيير. أعد تحميل حساب الممرض وحاول مرة أخرى.' : 'The change was not applied. Reload the Nurse account and try again.'); }
    finally { setBusy(false); }
  };
  const active = nurse?.lifecycle === 'ACTIVE' && nurse.signInEnabled;
  return (
    <div className="rounded-lg border p-3 mb-3" data-testid="nurse-card">
      {nurse ? <div>
      <div className="flex items-center justify-between gap-3">
        <div><div className="font-bold" dir="ltr">{nurse.loginLabel}</div>
          <div className="text-xs opacity-70">{ar ? 'ممرض العيادة' : 'Clinic nurse'}</div></div>
        <span data-testid="nurse-status" className="text-xs px-2 py-1 rounded-full border">{active ? (ar ? 'نشط' : 'Active') : (ar ? 'معطّل' : 'Disabled')}</span>
      </div>
      {nurse.lifecycle === 'ACTIVE' && <div className="mt-3 text-sm">
        {nurse.signInEnabled && confirm
          ? <div role="alertdialog"><p className="mb-2">{ar ? 'إيقاف دخول الممرض؟ لن يقدر يدخل أو يكمل شغله لحد ما تشغله تاني. صلاحياته المحفوظة ما بتتغيرش.' : 'Turn off the Nurse sign-in? They cannot sign in or keep working until you turn it back on. Saved permissions are unchanged.'}</p>
            <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => change(false)} className="px-3 py-1 rounded-lg theme-action-destructive disabled:opacity-50">{ar ? 'تأكيد الإيقاف' : 'Confirm turn off'}</button>
              <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'إلغاء' : 'Cancel'}</button></div></div>
          : <button type="button" disabled={busy} data-testid="nurse-signin-toggle" onClick={() => nurse.signInEnabled ? setConfirm(true) : change(true)}
              className={`px-3 py-1 rounded-lg disabled:opacity-50 ${nurse.signInEnabled ? 'theme-action-secondary' : 'theme-action-primary'}`}>{nurse.signInEnabled ? (ar ? 'إيقاف دخول الممرض' : 'Turn off Nurse sign-in') : (ar ? 'تشغيل دخول الممرض' : 'Turn on Nurse sign-in')}</button>}
        {err && <p role="alert" className="mt-2">{err}</p>}
      </div>}
      </div>
      : many.length > 1 ? <div data-testid="nurse-list">
          <p className="text-xs opacity-70 mb-2">{ar ? `ممرضون: ${many.length} من ${limit}` : `Nurses: ${many.length} of ${limit}`}. {ar ? 'إدارة كل ممرض على حدة قريبًا.' : 'Managing each nurse separately is coming.'}</p>
          <ul className="space-y-2">{many.map(n => <li key={n.nurseId} className="flex items-center justify-between gap-3 border rounded-lg p-2">
            <span className="font-bold" dir="ltr">{n.loginLabel}</span>
            <span className="text-xs px-2 py-1 rounded-full border">{n.lifecycle === 'ACTIVE' && n.signInEnabled ? (ar ? 'نشط' : 'Active') : (ar ? 'معطّل' : 'Disabled')}</span></li>)}</ul></div>
      : empty ? <p className="text-sm">{ar ? 'لا يوجد ممرض بعد.' : 'No nurse yet.'}</p>
      : loading ? <p className="text-sm" role="status">{ar ? 'جارٍ تحميل حساب الممرض…' : 'Loading the Nurse account…'}</p>
      : <div className="text-sm"><p>{failed ? (ar ? 'تعذر تحميل حساب الممرض.' : 'Could not load the Nurse account.') : (ar ? 'غير متصل.' : 'Not connected.')}</p>
        {failed && <button type="button" onClick={() => load()} className="mt-2 px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'إعادة المحاولة' : 'Try again'}</button>}</div>}
    </div>
  );
}

export function StaffManagement({ boundary, language }: { boundary: ClinicBoundary; language: 'ar' | 'en' }) {
  const ar = language === 'ar';
  const tr = (a: string, e: string) => ar ? a : e;
  const reserved = [
    tr('الفحص والتشخيص والقرار العلاجي', 'Examination, diagnosis and treatment decision'),
    tr('اعتماد الروشتة', 'Prescription approval'),
    tr('إقفال الحالة والشفاء', 'Case closure and discharge'),
    tr('إقفال يوم العيادة', 'Closing the clinic day'),
    tr('إلغاء الزيارة وتصحيح الكشف المعتمد', 'Visit cancellation and approved-exam correction'),
  ];
  const soon = tr('قريبًا', 'Coming soon');
  return (
    <div dir={ar ? 'rtl' : 'ltr'} data-testid="staff-management">
      <section className="m-4 rounded-xl border p-4" aria-label={tr('إدارة العيادة والطاقم', 'Clinic and staff management')}>
        <h2 className="font-bold mb-1">{tr('إدارة العيادة والطاقم', 'Clinic and staff management')}</h2>
        <p className="text-sm opacity-70">{tr('للطبيب فقط. الطبيب مالك العيادة والنظام، والممرض يعمل داخل الحدود التي يحددها.', 'Doctor only. The Doctor owns the clinic and the system; the Nurse works inside the limits the Doctor sets.')}</p>
      </section>
      <section className="m-4 rounded-xl border p-4" aria-label={tr('سلطات سيادية', 'Sovereign authority')}>
        <h3 className="font-bold mb-2">{tr('سلطات سيادية محجوزة للطبيب ولا يمكن تفويضها', 'Authority reserved to the Doctor, never delegated')}</h3>
        <ul className="list-disc ms-5 text-sm space-y-1">{reserved.map(r => <li key={r}>{r}</li>)}</ul>
      </section>
      <section className="m-4 rounded-xl border p-4" aria-label={tr('طاقم التمريض', 'Nursing staff')}>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h3 className="font-bold">{tr('طاقم التمريض', 'Nursing staff')}</h3>
          <button type="button" disabled className="px-3 py-1 rounded-lg theme-action-secondary text-sm opacity-40 cursor-not-allowed">{tr('إضافة ممرض', 'Add nurse')} · {soon}</button>
        </div>
        <NurseCard boundary={boundary} language={language} />
        <p className="text-sm opacity-70 mb-3">{tr('إنشاء حساب الممرض، تشغيله وإيقافه، وإعادة كلمة السر ستظهر هنا. الطبيب يرى كلمة السر مرة واحدة عند الإنشاء.', 'Creating the Nurse account, enabling or disabling it and resetting the password will appear here. The Doctor sees the password once, when it is created.')}</p>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" disabled className="px-3 py-1 rounded-lg theme-action-secondary opacity-40 cursor-not-allowed">{tr('إعادة كلمة السر', 'Reset password')} · {soon}</button>
        </div>
      </section>
      <NurseGrantsPanel boundary={boundary} language={language} />
    </div>
  );
}
