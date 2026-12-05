import React from 'react';
// Family-form state footer. It states only what this build can know at run time:
//  - CLINIC SYSTEM ONLINE: this footer is rendered only by the connected runtime, so the page is being served.
//  - PostgreSQL uuidv7 & Bounded Tx: the schema's own defaults (uuidv7() primary keys) and one bounded
//    transaction per operation.
//  - FAIL: the last recorded suite result, and only when the build injected it (VITE_CLINIC_SUITE_FAIL).
//    Without an injected value it shows a dash, never a made-up zero.
const injectedFail = (): number | null => {
  const raw = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_CLINIC_SUITE_FAIL;
  if (raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

export const StateFooter: React.FC<{ language: 'ar' | 'en' }> = ({ language }) => {
  const ar = language === 'ar';
  const fail = injectedFail();
  return (
    <footer className="no-print border-t theme-border theme-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 text-[11px]">
        <span
          dir="ltr"
          className={`font-mono px-2 py-0.5 rounded border ${fail === null ? 'theme-border theme-text-muted' : fail === 0 ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-amber-300 bg-amber-50 text-amber-800'}`}
          title={fail === null ? (ar ? 'نتيجة آخر تشغيل للاختبارات مش مسجلة في البناء ده' : 'the last suite run is not recorded in this build') : undefined}
        >
          FAIL {fail === null ? '—' : fail}
        </span>
        <div className="text-right leading-tight">
          <div className="flex items-center justify-end gap-1.5 font-mono tracking-wide theme-text-secondary">
            <span>CLINIC SYSTEM ONLINE</span>
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
          </div>
          <div className="font-mono theme-text-muted">PostgreSQL uuidv7 &amp; Bounded Tx</div>
        </div>
      </div>
    </footer>
  );
};
