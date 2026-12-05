import React from 'react';
import Printer from 'lucide-react/dist/esm/icons/printer.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { PrescriptionSheet, SheetLabels, SheetModel } from './prescription/PrescriptionSheet';
import { RxView } from '../integration/workflow-api';

// The connected certified sheet. It renders the same printable layout as the demo screen, from ONE
// AUTHORIZED version only: the stored authorized content, the issuance snapshot taken at
// authorization, that version's own content fingerprint, and the authorization time.
// It carries no signature line, no credentials and no licence line (owner decision, Dec 5): the
// record itself says there is no printed identity, credentials or e-signature.
// The record has no physician display name field: the name below is the clinic's own doctor identity
// from the product labels, and the role is fixed because authorizing is Doctor-only.
const clinicTime = (iso: string, ar: boolean, part: 'date' | 'time' | 'both' = 'both') => { const d = new Date(iso); if (Number.isNaN(d.getTime())) return iso; const loc = ar ? 'ar-EG' : 'en-GB'; const date = new Intl.DateTimeFormat(loc, { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' }).format(d); const time = new Intl.DateTimeFormat(loc, { timeZone: 'Africa/Cairo', timeStyle: 'short' }).format(d); return part === 'date' ? date : part === 'time' ? time : `${date} · ${time}`; };
const day = (iso: string | null | undefined) => iso ? String(iso).slice(0, 10) : null;

export function CertifiedPrescriptionModal({ open, onClose, rx, versionNumber, language }: {
  open: boolean; onClose: () => void; rx: RxView | null; versionNumber: number; language: 'ar' | 'en';
}) {
  if (!open || !rx || rx.status !== 'AUTHORIZED') return null;
  const v = rx.history.find(h => h.version === versionNumber);
  if (!v || !v.contentFingerprint || !v.authorizedAt) return null;
  const ar = language === 'ar';
  const t = (a: string, e: string) => (ar ? a : e);
  const pt = v.issuance.patient;
  const model: SheetModel = {
    clinicName: t('عيادة د. انس', 'Dr. Anas Clinic'),
    patient: {
      name: pt.name, cpn: pt.clinicPatientNumber, dateOfBirth: day(pt.dateOfBirth),
      ageText: v.issuance.ageYears === null || v.issuance.ageYears === undefined ? null : String(v.issuance.ageYears),
      gender: pt.gender === 'Male' ? t('ذكر', 'Male') : pt.gender === 'Female' ? t('أنثى', 'Female') : pt.gender,
      profession: pt.profession, phone: pt.phone,
    },
    dateText: clinicTime(v.authorizedAt, ar, 'date'),
    timeText: clinicTime(v.authorizedAt, ar, 'time'),
    items: (v.content.items ?? []).map(i => ({ name: i.medication, dose: i.dose, frequency: i.frequency, route: i.route, duration: i.duration, note: i.notes })),
    emptyItemsText: t('لا يوجد دواء في هذه الروشتة.', 'No medications in this prescription.'),
    redFlags: v.content.redFlags ?? null,
    counseling: v.content.counseling ?? null, patientInstructions: v.content.patientInstructions ?? null,
    authorization: {
      version: v.version, atText: clinicTime(v.authorizedAt, ar), fingerprint: v.contentFingerprint,
      physician: t('د. أنس', 'Dr. Anas'), role: t('طبيب', 'Doctor'),
    },
  };
  const labels: SheetLabels = {
    caseLabel: t('الحالة', 'Case'), patientName: t('اسم المريض', 'Patient'), derivedAge: t('العمر وقت الاعتماد', 'Age at authorization'),
    gender: t('النوع', 'Gender'), profession: t('المهنة', 'Profession'), phone: t('الهاتف', 'Phone'),
    knownAllergies: t('الحساسية المعروفة', 'Known allergies'), rxSymbol: '℞',
    rxTitle: t('الخطة الدوائية المعتمدة', 'Authorized regimen'),
    dose: t('الجرعة', 'Dose'), frequency: t('التكرار', 'Frequency'), route: t('طريقة الاستخدام', 'Route'), duration: t('المدة', 'Duration'),
    pharmacistNote: t('تعليمات الصيدلي', 'Pharmacist instructions'), redFlags: t('تحذيرات وعلامات حمراء', 'Red-flag warnings'),
    counseling: t('الإرشاد للمريض', 'Counseling'), patientInstructions: t('تعليمات المريض', 'Patient instructions'),
    followUp: t('المتابعة', 'Follow-up'), days: t('يوم', 'days'),
    version: t('إصدار', 'Version'), authorizedAt: t('وقت الاعتماد', 'Authorized at'),
    fingerprint: t('بصمة المحتوى', 'Content fingerprint'), physician: t('الطبيب', 'Physician'), role: t('الدور', 'Role'),
  };
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs">
      <div className="flex min-h-full items-start justify-center p-3">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-xl shadow-xl overflow-hidden my-2">
        <div className="no-print flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-800 bg-slate-950/60">
          <h3 className="min-w-0 truncate font-semibold text-slate-100 text-xs">{t('الروشتة المعتمدة', 'Certified prescription')} · <bdi>{pt.clinicPatientNumber}</bdi> · {t('إصدار', 'v')}{v.version}</h3>
          <div className="flex shrink-0 items-center gap-1.5">
            <button type="button" onClick={() => window.print()} className="flex items-center gap-1 whitespace-nowrap px-2.5 py-1.5 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-bold">
              <Printer className="w-3.5 h-3.5" /><span>{t('طباعة / PDF', 'Print / PDF')}</span>
            </button>
            <button type="button" onClick={onClose} aria-label={t('إغلاق', 'Close')} className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <PrescriptionSheet model={model} labels={labels} />
      </div>
      </div>
    </div>
  );
}
