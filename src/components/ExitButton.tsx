import React, { useState } from 'react';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import { useExitControl } from '../integration/exit-control-context';

/** Doctor exit button for the sticky header. Two-step: first tap asks, second tap exits. */
export function ExitButton({ language }: { language: 'ar' | 'en' }) {
  const control = useExitControl();
  const [asking, setAsking] = useState(false);
  if (!control) return null;
  const ar = language === 'ar';
  const tr = (a: string, e: string) => ar ? a : e;
  if (!asking) {
    return <button type="button" disabled={control.disabled} onClick={() => setAsking(true)}
      className="theme-action-primary rounded-lg px-3 py-1.5 text-xs flex items-center gap-1.5 disabled:opacity-50">
      <LogOut className="w-4 h-4" />{tr('إغلاق العيادة والخروج', 'Lock clinic and sign out')}
    </button>;
  }
  return <div role="alertdialog" aria-label={tr('تأكيد الخروج', 'Confirm sign out')} className="flex items-center gap-2 rounded-lg border theme-border px-2 py-1">
    <span className="text-xs font-semibold">{tr('تقفل العيادة وتخرج؟', 'Lock the clinic and sign out?')}</span>
    <button type="button" disabled={control.disabled} onClick={() => { setAsking(false); control.exit(); }}
      className="theme-action-primary rounded-md px-2.5 py-1 text-xs disabled:opacity-50">{tr('نعم، اقفل', 'Yes, lock')}</button>
    <button type="button" onClick={() => setAsking(false)} className="rounded-md border theme-border px-2.5 py-1 text-xs">{tr('إلغاء', 'Cancel')}</button>
  </div>;
}
