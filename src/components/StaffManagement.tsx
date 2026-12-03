import React from 'react';
import type { ClinicBoundary } from '../integration/clinic-boundary';
import { NurseGrantsPanel } from './NurseGrantsPanel';

// Doctor-only clinic and staff management. Stage C: layout only. The nurse account actions
// (create, enable/disable, reset password) are shown as "coming" and call nothing.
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
          <button type="button" disabled className="px-3 py-1 rounded-lg border text-sm opacity-60">{tr('إضافة ممرض', 'Add nurse')} · {soon}</button>
        </div>
        <p className="text-sm opacity-70 mb-3">{tr('إنشاء حساب الممرض، تشغيله وإيقافه، وإعادة كلمة السر ستظهر هنا. الطبيب يرى كلمة السر مرة واحدة عند الإنشاء.', 'Creating the Nurse account, enabling or disabling it and resetting the password will appear here. The Doctor sees the password once, when it is created.')}</p>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" disabled className="px-3 py-1 rounded-lg border opacity-60">{tr('تشغيل / إيقاف', 'Enable / disable')} · {soon}</button>
          <button type="button" disabled className="px-3 py-1 rounded-lg border opacity-60">{tr('إعادة كلمة السر', 'Reset password')} · {soon}</button>
        </div>
      </section>
      <NurseGrantsPanel boundary={boundary} language={language} />
    </div>
  );
}
