import React, { useEffect, useState } from 'react';
import Clock from 'lucide-react/dist/esm/icons/clock.js';
import type { Language } from '../i18n/translations';

// Display-only live clock in Cairo time. Reads the device clock; it never
// writes, never feeds clinic logic, and the Clinic Day boundary is unaffected.
const CAIRO_TZ = 'Africa/Cairo';

export const formatCairoClock = (now: Date, language: Language) => {
  const locale = language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const parts = new Intl.DateTimeFormat(locale, {
    timeZone: CAIRO_TZ, hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
  }).formatToParts(now);
  const pick = (type: string) => parts.find((x) => x.type === type)?.value ?? '';
  const time = `${pick('hour')}:${pick('minute')}:${pick('second')} ${pick('dayPeriod')}`;
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: CAIRO_TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).format(now);
  return { time, date };
};

export const LiveClock: React.FC<{ language: Language }> = ({ language }) => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const { time, date } = formatCairoClock(now, language);
  return (
    <div
      className="flex items-center gap-2 px-3 py-1.5 theme-surface-nested rounded-lg border theme-border"
      data-testid="live-clock"
      role="timer"
      aria-label={language === 'ar' ? 'الساعة الآن بتوقيت القاهرة' : 'Current Cairo time'}
      dir="ltr"
    >
      <Clock className="w-3.5 h-3.5 text-[color:var(--theme-authority)]" />
      <div className="flex flex-col leading-tight">
        <span className="font-mono font-semibold tabular-nums theme-text-primary text-[13px]">{time}</span>
        <span className="text-[10px] theme-text-muted">{date} · {language === 'ar' ? 'القاهرة' : 'Cairo'}</span>
      </div>
    </div>
  );
};
