import React from 'react';
import Stethoscope from 'lucide-react/dist/esm/icons/stethoscope.js';
// One printable prescription layout, used by both the browser-demo screen and the connected
// certified sheet. It renders only what the caller gives it: the demo passes its own credentials,
// licence and signature block as slots, the connected sheet passes none of them.
export interface SheetItem {
  name: string; strength?: string; form?: string; quantity?: string;
  dose?: string; frequency?: string; route?: string; duration?: string; note?: string;
}
export interface SheetModel {
  clinicName: string;
  credentials?: string;
  licenseLine?: string;
  patient: { name: string; cpn: string; dateOfBirth?: string | null; ageText?: string | null; gender?: string | null; profession?: string | null; phone?: string | null; allergies?: string[] };
  caseId?: string;
  dateText: string; timeText?: string;
  diagnosis?: { label: string; text: string } | null;
  items: SheetItem[];
  emptyItemsText: string;
  redFlags?: string | null;
  counseling?: string | null;
  patientInstructions?: string | null;
  followUp?: { required: boolean; days?: number; instructions?: string } | null;
  authorization?: { version: number; atText: string; fingerprint: string; physician: string; role: string } | null;
}
export interface SheetLabels {
  caseLabel: string; patientName: string; derivedAge: string; gender: string; profession: string; phone: string;
  knownAllergies: string; rxSymbol: string; rxTitle: string; dose: string; frequency: string; route: string; duration: string;
  pharmacistNote: string; redFlags: string; counseling: string; patientInstructions: string; followUp: string; days: string;
  version: string; authorizedAt: string; fingerprint: string; physician: string; role: string;
}
const L = ({ k, v }: { k: string; v?: React.ReactNode }) => v === undefined || v === null || v === '' ? null : (
  <div><span className="text-slate-500 block">{k}</span><strong className="text-slate-800">{v}</strong></div>
);
export const PrescriptionSheet: React.FC<{ model: SheetModel; labels: SheetLabels; footer?: React.ReactNode }> = ({ model, labels: t, footer }) => {
  const p = model.patient;
  return (
    <div id="printable-prescription" className="p-8 bg-white text-slate-900 min-h-[700px] flex flex-col justify-between">
      <div>
        <div className="border-b-2 border-teal-800 pb-4 mb-5 flex justify-between items-start gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-3 text-teal-800">
              <Stethoscope className="w-5 h-5 shrink-0 stroke-[2.5]" />
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight font-serif text-teal-950 leading-tight pe-0.5">{model.clinicName}</h1>
            </div>
            {model.credentials ? <p className="text-sm font-semibold text-teal-700 mt-1">{model.credentials}</p> : null}
            {model.licenseLine ? <p className="text-xs text-slate-500 mt-0.5 font-mono">{model.licenseLine}</p> : null}
          </div>
          <div className="shrink-0 text-right font-mono text-[10px] leading-snug text-slate-600 bg-slate-50 p-2 rounded border border-slate-200">
            <div className="font-bold text-teal-900 text-xs">{p.cpn}</div>
            {model.caseId ? <div>{t.caseLabel}: <bdi>{model.caseId}</bdi></div> : null}
            <div><bdi>{model.dateText}</bdi></div>
            {model.timeText ? <div><bdi>{model.timeText}</bdi></div> : null}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-100/80 rounded-lg border border-slate-200 text-xs mb-6 font-sans">
          <div><span className="text-slate-500 block">{t.patientName}</span><strong className="text-slate-900 font-semibold text-sm">{p.name}</strong></div>
          <L k={t.derivedAge} v={<span className="font-mono">{p.ageText}{p.dateOfBirth ? ` (${p.dateOfBirth})` : ''}</span>} />
          <L k={`${t.gender} / ${t.profession}`} v={`${p.gender ?? '—'}${p.profession ? ` · ${p.profession}` : ''}`} />
          <L k={t.phone} v={<span className="font-mono">{p.phone ?? '—'}</span>} />
        </div>

        {p.allergies && p.allergies.length > 0 ? (
          <div className="mb-5 px-3 py-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-center gap-2">
            <strong className="font-semibold uppercase tracking-wider">{t.knownAllergies}:</strong>
            <span>{p.allergies.join(', ')}</span>
          </div>
        ) : null}

        {model.diagnosis ? (
          <div className="mb-5 text-xs text-slate-700 bg-teal-50/50 p-3 rounded border border-teal-100">
            <span className="font-semibold text-teal-900 block mb-0.5">{model.diagnosis.label}:</span>
            <p className="font-medium text-slate-800">{model.diagnosis.text}</p>
          </div>
        ) : null}

        <div className="mb-6">
          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-3xl font-serif font-black text-teal-800 select-none">{t.rxSymbol}</span>
            <span className="text-xs uppercase tracking-wider font-semibold text-slate-500">{t.rxTitle}</span>
          </div>
          {model.items.length === 0 ? (
            <div className="text-xs text-slate-400 italic py-4 text-center border border-dashed border-slate-200 rounded">{model.emptyItemsText}</div>
          ) : (
            <div className="space-y-3">
              {model.items.map((item, idx) => (
                <div key={idx} className="p-3 border-b border-slate-200 last:border-b-0">
                  <div className="flex justify-between items-baseline">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-xs text-slate-400 font-semibold">{idx + 1}.</span>
                      <strong className="text-base text-slate-900 font-semibold">{item.name}</strong>
                      {item.strength ? <span className="text-xs px-2 py-0.5 bg-slate-200/80 rounded font-mono text-slate-700">{item.strength}</span> : null}
                      {item.form ? <span className="text-xs text-slate-600">({item.form})</span> : null}
                    </div>
                    {item.quantity ? <span className="text-xs font-mono text-slate-500">Qty: {item.quantity}</span> : null}
                  </div>
                  <div className="mt-1.5 pl-5 rtl:pr-5 text-xs text-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-1">
                    <div>
                      {item.dose ? <><span className="text-slate-500">{t.dose}: </span><span className="font-medium">{item.dose}</span></> : null}
                      {item.frequency ? <><span className="text-slate-400 mx-1">·</span><span className="font-medium text-teal-800">{item.frequency}</span></> : null}
                    </div>
                    <div>
                      {item.route ? <><span className="text-slate-500">{t.route}: </span><span>{item.route}</span></> : null}
                      {item.duration ? <><span className="text-slate-400 mx-1">·</span><span className="text-slate-500">{t.duration}: </span><span>{item.duration}</span></> : null}
                    </div>
                  </div>
                  {item.note ? <div className="mt-1 pl-5 rtl:pr-5 text-xs text-slate-600 italic">{t.pharmacistNote}: {item.note}</div> : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {model.redFlags ? (
          <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded text-xs">
            <strong className="text-rose-900 font-semibold block mb-0.5">{t.redFlags}:</strong>
            <p className="text-rose-800 whitespace-pre-wrap">{model.redFlags}</p>
          </div>
        ) : null}

        {(model.counseling || model.patientInstructions) ? (
          <div className="mb-6 p-3.5 bg-slate-50 rounded border border-slate-200 text-xs space-y-2">
            {model.counseling ? <div><strong className="text-teal-900 font-semibold block mb-0.5">{t.counseling}:</strong><p className="text-slate-700 whitespace-pre-wrap">{model.counseling}</p></div> : null}
            {model.patientInstructions ? <div><strong className="text-slate-800 font-semibold block mb-0.5">{t.patientInstructions}:</strong><p className="text-slate-600 whitespace-pre-wrap">{model.patientInstructions}</p></div> : null}
          </div>
        ) : null}

        {model.followUp?.required ? (
          <div className="mb-6 text-xs text-slate-600 p-2.5 bg-teal-50/40 rounded border border-teal-100 flex items-center gap-2">
            <span className="font-semibold text-teal-900">{t.followUp}:</span>
            <span>{model.followUp.days ? `${model.followUp.days} ${t.days}` : ''}{model.followUp.instructions ? ` — ${model.followUp.instructions}` : ''}</span>
          </div>
        ) : null}
      </div>

      {model.authorization ? (
        <div className="border-t-2 border-slate-200 pt-3 mt-6 text-[11px] text-slate-700">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            <div><span className="text-slate-500">{t.version}: </span><bdi className="font-mono font-bold text-teal-900">{model.authorization.version}</bdi></div>
            <div><span className="text-slate-500">{t.authorizedAt}: </span><bdi className="font-mono">{model.authorization.atText}</bdi></div>
            <div><span className="text-slate-500">{t.physician}: </span><strong className="font-semibold text-slate-900">{model.authorization.physician}</strong></div>
            <div><span className="text-slate-500">{t.role}: </span><strong className="font-semibold text-slate-900">{model.authorization.role}</strong></div>
            <div className="col-span-2 mt-1"><span className="text-slate-500">{t.fingerprint}: </span><bdi className="font-mono text-[10px] text-slate-600 break-all">{model.authorization.fingerprint}</bdi></div>
          </div>
        </div>
      ) : null}

      {footer}
    </div>
  );
};
