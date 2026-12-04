import React, { useEffect, useState } from 'react';
import type { StaffNurse, StaffNurseEntry } from '../integration/web-api-client';
import type { ClinicBoundary } from '../integration/clinic-boundary';
import { NurseGrantsPanel } from './NurseGrantsPanel';
import { NURSE_CAPABILITIES, type NurseDelegation, type NurseCapability } from '../integration/web-api-client';
import { LABELS } from './NurseGrantsPanel';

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
          <p className="text-xs opacity-70 mb-2">{ar ? `ممرضون: ${many.length} من ${limit}` : `Nurses: ${many.length} of ${limit}`}.</p>
          <ul className="space-y-2">{many.map(n => <NurseRow key={n.nurseId} boundary={boundary} language={language} entry={n} />)}</ul></div>
      : empty ? <p className="text-sm">{ar ? 'لا يوجد ممرض بعد.' : 'No nurse yet.'}</p>
      : loading ? <p className="text-sm" role="status">{ar ? 'جارٍ تحميل حساب الممرض…' : 'Loading the Nurse account…'}</p>
      : <div className="text-sm"><p>{failed ? (ar ? 'تعذر تحميل حساب الممرض.' : 'Could not load the Nurse account.') : (ar ? 'غير متصل.' : 'Not connected.')}</p>
        {failed && <button type="button" onClick={() => load()} className="mt-2 px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'إعادة المحاولة' : 'Try again'}</button>}</div>}
    </div>
  );
}


// Stage B2: one row per Nurse when the clinic has several. Each has its own sign-in switch and its own permissions; every change is one explicit Doctor action and the server reply is what is shown.
function NurseRow({ boundary, language, entry }: { boundary: ClinicBoundary; language: 'ar' | 'en'; entry: StaffNurseEntry }) {
  const ar = language === 'ar'; const st = boundary.staff!;
  const [state, setState] = useState<StaffNurse>(entry); const [busy, setBusy] = useState(false); const [confirm, setConfirm] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false); const [del, setDel] = useState<NurseDelegation | null>(null); const [gErr, setGErr] = useState<string | null>(null);
  const active = state.lifecycle === 'ACTIVE' && state.signInEnabled;
  const change = async (enabled: boolean) => {
    if (!st.setNurseSignInFor || busy) return; setBusy(true); setErr(null);
    try { setState(await st.setNurseSignInFor(entry.nurseId, enabled)); setConfirm(false); }
    catch { setErr(ar ? 'لم يتم التغيير. أعد التحميل وحاول مرة أخرى.' : 'The change was not applied. Reload and try again.'); }
    finally { setBusy(false); }
  };
  const loadGrants = async () => { setGErr(null); try { setDel(await st.loadGrantsFor!(entry.nurseId)); } catch { setDel(null); setGErr(ar ? 'تعذر تحميل الصلاحيات.' : 'Permissions could not be loaded.'); } };
  const toggleOpen = () => { const next = !open; setOpen(next); if (next && !del) void loadGrants(); };
  const act = async (a: 'grant' | 'revoke', c: NurseCapability) => {
    if (!del || !st.changeGrantFor || busy) return; setBusy(true); setGErr(null);
    try { setDel(await st.changeGrantFor(entry.nurseId, a, c, del.version)); }
    catch { setGErr(ar ? 'لم يتم التغيير. أعد تحميل الصلاحيات وحاول مرة أخرى.' : 'The change was not applied. Reload the permissions and try again.'); void loadGrants(); }
    finally { setBusy(false); }
  };
  return <li className="border rounded-lg p-2" data-testid="nurse-row">
    <div className="flex items-center justify-between gap-3">
      <span className="font-bold" dir="ltr">{state.loginLabel}</span>
      <span data-testid="nurse-row-status" className="text-xs px-2 py-1 rounded-full border">{active ? (ar ? 'نشط' : 'Active') : (ar ? 'معطّل' : 'Disabled')}</span></div>
    {state.lifecycle === 'ACTIVE' && st.setNurseSignInFor && <div className="mt-2 text-sm flex flex-wrap gap-2">
      {state.signInEnabled && confirm
        ? <div role="alertdialog"><p className="mb-2">{ar ? 'إيقاف دخول هذا الممرض؟ لن يقدر يدخل أو يكمل شغله لحد ما تشغله تاني. صلاحياته المحفوظة ما بتتغيرش.' : 'Turn off this Nurse\'s sign-in? They cannot sign in or keep working until you turn it back on. Saved permissions are unchanged.'}</p>
          <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => change(false)} className="px-3 py-1 rounded-lg theme-action-destructive disabled:opacity-50">{ar ? 'تأكيد الإيقاف' : 'Confirm turn off'}</button>
            <button type="button" disabled={busy} onClick={() => setConfirm(false)} className="px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'إلغاء' : 'Cancel'}</button></div></div>
        : <button type="button" disabled={busy} data-testid="nurse-row-toggle" onClick={() => state.signInEnabled ? setConfirm(true) : change(true)}
            className={`px-3 py-1 rounded-lg disabled:opacity-50 ${state.signInEnabled ? 'theme-action-secondary' : 'theme-action-primary'}`}>{state.signInEnabled ? (ar ? 'إيقاف الدخول' : 'Turn off sign-in') : (ar ? 'تشغيل الدخول' : 'Turn on sign-in')}</button>}
      {st.loadGrantsFor && <button type="button" data-testid="nurse-row-perms" aria-expanded={open} onClick={toggleOpen} className="px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'الصلاحيات' : 'Permissions'}</button>}
    </div>}
    {err && <p role="alert" className="mt-2 text-sm">{err}</p>}
    {open && <div className="mt-2 text-sm" data-testid="nurse-row-grants">
      {del ? (del.mode !== 'LIMITED' ? <p>{ar ? 'نمط التفويض غير قابل للتعديل هنا.' : 'This delegation mode cannot be edited here.'}</p>
        : <ul className="space-y-2">{NURSE_CAPABILITIES.map(c => { const on = del.capabilities.includes(c); return <li key={c} className="flex items-center justify-between gap-3"><span>{LABELS[c][language]}</span>
            <button type="button" disabled={busy} aria-pressed={on} onClick={() => act(on ? 'revoke' : 'grant', c)} className={`px-3 py-1 rounded-lg disabled:opacity-50 ${on ? 'theme-action-secondary' : 'theme-action-primary'}`}>{on ? (ar ? 'سحب' : 'Revoke') : (ar ? 'منح' : 'Grant')}</button></li>; })}</ul>)
        : !gErr ? <p role="status">{ar ? 'جارٍ تحميل الصلاحيات…' : 'Loading permissions…'}</p> : null}
      {gErr && <p role="alert">{gErr}</p>}
    </div>}
  </li>;
}

// Stage B3: add a Nurse. The Doctor types the login label; the server makes the password and returns it once. It lives only in this component's state until "Done".
function AddNurse({ boundary, language, onAdded }: { boundary: ClinicBoundary; language: 'ar' | 'en'; onAdded: () => void }) {
  const ar = language === 'ar'; const st = boundary.staff;
  const [count, setCount] = useState<number | null>(null); const [limit, setLimit] = useState<number | null>(null);
  const [open, setOpen] = useState(false); const [label, setLabel] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<{ loginLabel: string; password: string } | null>(null);
  const refresh = () => { st?.loadNurses().then(r => { setCount(r.nurses.length); setLimit(r.limit); }, () => { setCount(null); }); };
  useEffect(() => { refresh(); }, [boundary]);
  const valid = /^[A-Za-z0-9/_-]{3,64}$/.test(label);
  const submit = async () => {
    if (!st?.createNurse || busy || !valid) return; setBusy(true); setErr(null);
    try { const r = await st.createNurse(label); setCreated({ loginLabel: r.loginLabel, password: r.password }); setLabel(''); setOpen(false); refresh(); onAdded(); }
    catch (e: any) { setErr(e?.message === 'conflict' ? (ar ? 'الاسم مستخدم بالفعل أو وصلت للحد الأقصى للممرضين.' : 'That login name is taken, or the nurse limit is reached.') : (ar ? 'لم تتم إضافة الممرض.' : 'The Nurse was not added.')); }
    finally { setBusy(false); }
  };
  const full = count !== null && limit !== null && count >= limit;
  const enabled = !!st?.createNurse && count !== null && !full;
  return <div>
    <button type="button" data-testid="add-nurse" disabled={!enabled || busy} onClick={() => { setOpen(o => !o); setErr(null); }}
      className={`px-3 py-1 rounded-lg theme-action-secondary text-sm ${enabled ? '' : 'opacity-40 cursor-not-allowed'}`}>{ar ? 'إضافة ممرض' : 'Add nurse'}{full ? (ar ? ' · وصلت للحد الأقصى' : ' · limit reached') : ''}</button>
    {open && <div className="mt-2 text-sm" data-testid="add-nurse-form">
      <label className="block mb-1">{ar ? 'اسم دخول الممرض (حروف إنجليزية وأرقام و _ - /، من 3 لـ 64)' : 'Nurse login name (letters, digits, _ - /, 3 to 64)'}
        <input dir="ltr" value={label} onChange={e => setLabel(e.target.value)} maxLength={64} data-testid="add-nurse-label" className="block border rounded-lg px-2 py-1 mt-1 w-full" /></label>
      <p className="opacity-70 mb-2">{ar ? 'السيرفر هيولّد كلمة السر ويعرضها مرة واحدة بس.' : 'The server makes the password and shows it once.'}</p>
      <div className="flex gap-2"><button type="button" disabled={!valid || busy} data-testid="add-nurse-submit" onClick={submit} className="px-3 py-1 rounded-lg theme-action-primary disabled:opacity-50">{ar ? 'إضافة' : 'Add'}</button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className="px-3 py-1 rounded-lg theme-action-secondary">{ar ? 'إلغاء' : 'Cancel'}</button></div>
    </div>}
    {err && <p role="alert" className="mt-2 text-sm">{err}</p>}
    {created && <div role="alertdialog" data-testid="nurse-password-once" className="mt-2 text-sm border rounded-lg p-2">
      <p className="font-bold mb-1">{ar ? 'اتضاف الممرض. كلمة السر هتظهر مرة واحدة بس، اكتبها دلوقتي:' : 'Nurse added. The password is shown only once. Write it down now:'}</p>
      <p dir="ltr">{created.loginLabel} / <span className="font-mono select-all" data-testid="nurse-password">{created.password}</span></p>
      <button type="button" onClick={() => setCreated(null)} data-testid="nurse-password-done" className="mt-2 px-3 py-1 rounded-lg theme-action-primary">{ar ? 'تم، كتبتها' : 'Done, I wrote it down'}</button></div>}
  </div>;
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
  const [reloadKey, setReloadKey] = useState(0);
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
          <AddNurse boundary={boundary} language={language} onAdded={() => setReloadKey(k => k + 1)} />
        </div>
        <NurseCard key={reloadKey} boundary={boundary} language={language} />
        <p className="text-sm opacity-70 mb-3">{tr('إعادة كلمة السر ستظهر هنا. الطبيب يرى كلمة السر مرة واحدة عند الإنشاء.', 'Resetting the password will appear here. The Doctor sees the password once, when it is created.')}</p>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" disabled className="px-3 py-1 rounded-lg theme-action-secondary opacity-40 cursor-not-allowed">{tr('إعادة كلمة السر', 'Reset password')} · {soon}</button>
        </div>
      </section>
      <NurseGrantsPanel boundary={boundary} language={language} />
    </div>
  );
}
