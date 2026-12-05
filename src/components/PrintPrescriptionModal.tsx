import React from 'react';
import { VisitRecord, PatientRecord, CaseRecord } from '../domain/types';
import { translations, Language } from '../i18n/translations';
import Printer from 'lucide-react/dist/esm/icons/printer.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import { PrescriptionSheet, SheetLabels, SheetModel } from './prescription/PrescriptionSheet';
import { calculateDetailedAge } from '../domain/patientAge';

// The browser-demo print screen. It maps the demo record into the shared printable layout and adds
// the demo's own credentials, licence line and signature block. The connected build does not use this
// component; the certified sheet (CertifiedPrescriptionModal) renders the same layout without them.
interface PrintPrescriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  visit: VisitRecord;
  patient: PatientRecord;
  caseRecord: CaseRecord;
  lang: Language;
}

export const PrintPrescriptionModal: React.FC<PrintPrescriptionModalProps> = ({ isOpen, onClose, visit, patient, caseRecord, lang }) => {
  if (!isOpen) return null;
  const t = translations[lang];
  const model: SheetModel = {
    clinicName: t.rxPrintHeader,
    credentials: t.rxDoctorCredentials,
    licenseLine: t.rxLicenseInfo,
    patient: {
      name: patient.name, cpn: patient.clinicPatientNumber, dateOfBirth: patient.dateOfBirth,
      ageText: patient.dateOfBirth ? `${calculateDetailedAge(patient.dateOfBirth).years}` : null,
      gender: patient.gender === 'Male' ? t.genderMale : t.genderFemale, profession: patient.profession, phone: patient.phone,
      allergies: patient.pastHistory.knownAllergies,
    },
    caseId: caseRecord.id,
    dateText: visit.date, timeText: visit.time,
    diagnosis: visit.finalDiagnosis || visit.preliminaryDiagnosis ? { label: visit.finalDiagnosis ? t.finalDiagnosis : t.preliminaryDiagnosis, text: (visit.finalDiagnosis || visit.preliminaryDiagnosis)! } : null,
    items: (visit.prescription.items ?? []).map(i => ({ name: i.name, strength: i.strength, form: i.form, quantity: i.quantity, dose: i.dose, frequency: i.frequency, route: i.route, duration: i.duration, note: i.instructions })),
    emptyItemsText: 'No medications entered for this prescription.',
    counseling: visit.prescription.clinicalCounseling, patientInstructions: visit.prescription.patientInstructions,
    followUp: visit.followUp?.required ? { required: true, days: visit.followUp.intervalDays, instructions: visit.followUp.clinicalInstructions } : null,
  };
  const labels: SheetLabels = {
    caseLabel: t.visitCardCase, patientName: t.patientName, derivedAge: t.derivedAge, gender: t.gender, profession: t.profession, phone: t.phone,
    knownAllergies: t.knownAllergies, rxSymbol: t.rxSymbol, rxTitle: t.rxWorkspaceTitle, dose: t.medDose, frequency: t.medFrequency, route: t.medRoute, duration: t.medDuration,
    pharmacistNote: lang === 'ar' ? 'تعليمات' : 'Instruction', redFlags: lang === 'ar' ? 'تحذيرات وعلامات حمراء' : 'Red-flag warnings',
    counseling: t.clinicalCounseling, patientInstructions: t.patientGuidance, followUp: t.followUpSection, days: t.derivedAgeDays,
    version: '', authorizedAt: '', fingerprint: '', physician: '', role: '',
  };
  const footer = (
    <div className="border-t-2 border-slate-200 pt-5 mt-6">
      <div className="flex justify-between items-end">
        <div className="text-xs text-slate-500 max-w-sm">
          <div className="flex items-center gap-1.5 text-teal-800 font-semibold mb-1"><ShieldCheck className="w-4 h-4 text-teal-600" /><span>{t.rxCertifiedStamp}</span></div>
          <p className="text-[11px] leading-tight">{t.rxPrintFooter}</p>
          <div className="mt-1 font-mono text-[10px] text-slate-400">Prescription ID: {visit.prescription.id} · Certified by {(visit.prescription.authorizedBy || 'Dr. Anas').replace(/Dr\. (Roby|Anas), MD/, 'Dr. Anas')}</div>
        </div>
        <div className="text-center">
          <div className="w-48 border-b-2 border-slate-900 pb-1 mb-1">
            <div className="font-serif italic font-bold text-teal-900 text-lg">Dr. Anas</div>
            <div className="text-[10px] text-slate-500 tracking-wider">{visit.prescription.authorizedAt ? new Date(visit.prescription.authorizedAt).toLocaleDateString() : visit.date}</div>
          </div>
          <span className="text-[11px] text-slate-600 font-medium">{t.rxSignatureLine}</span>
        </div>
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-xs">
      <div className="flex min-h-full items-start justify-center p-4">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-xl shadow-xl overflow-hidden my-4">
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-400" />
            <h3 className="font-semibold text-slate-100 text-sm">{t.printCertifiedRxBtn} · {patient.clinicPatientNumber}</h3>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => window.print()} className="flex items-center gap-2 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-sm font-medium transition-colors">
              <Printer className="w-4 h-4" /><span>{t.printNow}</span>
            </button>
            <button type="button" onClick={onClose} className="p-2 text-slate-400 hover:text-slate-100 hover:bg-slate-800 rounded-lg transition-colors"><X className="w-5 h-5" /></button>
          </div>
        </div>
        <PrescriptionSheet model={model} labels={labels} footer={footer} />
      </div>
      </div>
    </div>
  );
};
