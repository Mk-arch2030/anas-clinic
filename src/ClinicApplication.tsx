/**
 * Dr. Roby Clinic — Clinical EMR & Practice System
 * Core Application Surface
 */

import React, { useState, useEffect, useMemo, Suspense, lazy } from 'react';
import type { ClinicBoundary, ClinicData, ClinicPatient } from './integration/clinic-boundary';
import type { Registration } from './integration/basic-patient';
import { translations, Language } from './i18n/translations';
import { Header } from './components/Header';
import { StateFooter } from './components/StateFooter';
import { StaffManagement } from './components/StaffManagement';
import Settings2 from 'lucide-react/dist/esm/icons/settings-2.js';
import { SystemInstructions } from './components/SystemInstructions';
import { DailyCensus } from './components/DailyCensus';
import { PatientIntake } from './components/PatientIntake';
import { useProtectedIntakeDraft } from './integration/protected-intake-draft-context';
import { PatientDirectory } from './components/PatientDirectory';
import { VisitRecord, CaseRecord, PatientRecord } from './domain/types';
import CalendarDays from 'lucide-react/dist/esm/icons/calendar-days.js';
import UserPlus from 'lucide-react/dist/esm/icons/user-plus.js';
import FolderOpen from 'lucide-react/dist/esm/icons/folder-open.js';
import Stethoscope from 'lucide-react/dist/esm/icons/stethoscope.js';
import Users from 'lucide-react/dist/esm/icons/users.js';
import RotateCcw from 'lucide-react/dist/esm/icons/rotate-ccw.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import CheckCircle from 'lucide-react/dist/esm/icons/circle-check-big.js';
import ScrollText from 'lucide-react/dist/esm/icons/scroll-text.js';

const PatientDossier = lazy(() => import('./components/PatientDossier').then((m) => ({ default: m.PatientDossier })));
const DoctorConsultation = lazy(() => import('./components/DoctorConsultation').then((m) => ({ default: m.DoctorConsultation })));
const PrintPrescriptionModal = lazy(() => import('./components/PrintPrescriptionModal').then((m) => ({ default: m.PrintPrescriptionModal })));

type MainTab = 'CENSUS' | 'STAFF' | 'INTAKE' | 'DOSSIER' | 'CONSULTATION' | 'DIRECTORY' | 'SYSTEM';

export function ClinicApplication({ boundary, casePanel, sessionNotice, directoryActions }: { boundary: ClinicBoundary; casePanel?: (patient: ClinicPatient | null, language: Language) => React.ReactNode; sessionNotice?: (language: Language) => React.ReactNode; directoryActions?: (patient: ClinicPatient, language: Language, onSaved: (cpn: string) => void) => React.ReactNode }) {
  const protectedMode = boundary.protectedMode;
  const protectedDraft = useProtectedIntakeDraft();
  const [storeState, setStoreState] = useState<ClinicData>(() =>
    boundary.getState()
  );
  const [activeTab, setActiveTab] = useState<MainTab>(() => protectedMode ? 'INTAKE' : 'CENSUS');
  const [language, setLanguage] = useState<Language>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => boundary.subscribe?.(() => setStoreState(boundary.getState())), [boundary]);
  const blocked = boundary.blocked();
  const failure = boundary.failure();
  const failureMessages: Record<string, [string, string]> = {
    'not-found': ['المريض غير موجود.', 'Patient not found.'],
    invalid: ['راجع البيانات المدخلة.', 'Check the entered details.'],
    forbidden: ['العملية غير مسموحة لهذا الحساب.', 'This account cannot perform this operation.'],
    unauthorized: ['انتهت الجلسة؛ أعد الدخول من البوابة الخارجية.', 'Session expired; sign in through the external gate.'],
    unavailable: ['الخادم غير متاح؛ لم يتم تأكيد العملية.', 'Server unavailable; the operation was not confirmed.'],
    throttled: ['محاولات كثيرة؛ انتظر قبل المحاولة التالية.', 'Too many attempts; wait before trying again.'],
    busy: ['الطلب قيد التنفيذ.', 'Request in progress.'],
    'outcome-unknown': ['نتيجة التسجيل غير مؤكدة؛ لا تكرره قبل مراجعة النتيجة.', 'Registration outcome uncertain; reconcile it before another attempt.'],
  };
  const clinicalUnavailable = protectedMode;
  const unsupportedNotice = casePanel ? (language === 'ar' ? 'المتصل بالخادم: الحالات، الوصول، بدء الزيارة والمقابلة، وحفظ الكشف للطبيب وتعديله بنسخ محفوظة بسبب مكتوب وتأكيد، وتسجيل خروج المريض (من شاشة الطبيب، أو من شاشة الممرض لو منحه الطبيب صلاحيتي العرض التشغيلي والخروج معًا)، وإلغاء الزيارة بأمر الطبيب وبسبب مكتوب (لو لا يوجد كشف محفوظ) مع إمكان بدء زيارة بديلة بوصول جديد، وتعديل البيانات الشخصية للمريض (الطبيب، أو الممرض فقط بتفويض صريح من الطبيب في يوم مفتوح وبدون كشف جارٍ؛ بسبب مكتوب وتأكيد وسجل محفوظ)، وروشتة الطبيب (مسودة، واعتماد الطبيب مع نسخة من بيانات المريض وقت الاعتماد، والتصحيح بإصدار جديد غير معتمد (بعد خروج المريض أيضًا، لحد ٧٢ ساعة كاملة من إغلاق الطبيب لليوم، وبعدها بإجراء استثنائي بسبب وضرورة وجملة تأكيد، والدكتور يوصل لزيارات الأيام المقفولة من قائمة في ملف المريض (للطبيب فقط)، ومسودة التصحيح اللي عدّت المهلة بتتكمل بنفس الإجراء الاستثنائي)؛ مؤقتًا: المسودة تكفيها اسم الدواء، والاعتماد يحتاج اسم الدواء والجرعة والتكرار والمدة لكل دواء)، ومنع قفل اليوم لو فيه زيارة لم تنتهِ. غير متاح: إلغاء/استبدال الروشتة والمطبوع وحماية السجل. يوم العيادة يديره الطبيب فقط.' : 'Connected to the server: Cases, arrival, visit and encounter start, and the Doctor consultation save with append-only revisions (written reason and confirmation), patient exit (Doctor screen, or the Nurse screen when the Doctor grants both the operational view and exit), Doctor visit cancellation with a written reason (only when no consultation is saved; a replacement visit can then start with a new arrival), patient personal-data edit (Doctor; or the Nurse only with an explicit Doctor grant, on an open day and not during a consultation; written reason, confirmation, kept history), the Doctor prescription (draft, Doctor authorization with a patient-data snapshot, and a correction as a new unauthorized version (also after the patient exits, until 72 full hours after the Doctor closes the day, then an exceptional procedure with reason, necessity and a typed sentence; the Doctor reaches closed-day Visits from a list in the patient file (Doctor only), and a correction draft that passed the period continues through the same exceptional procedure); provisional: a draft needs only a medication name; authorization needs medication, dose, frequency and duration for every item), and day-close blocked while a visit is not ended. Not available: prescription cancel/replace, printed output and record protection. The Clinic Day is Doctor-only.') : language === 'ar' ? 'الحالات والزيارات والاستشارة والوصفات لم تتصل بالخادم بعد؛ الكتابة عليها غير متاحة. يوم العيادة متصل ويديره الطبيب فقط.' : 'Cases, visits, consultations and prescriptions are not connected to the server yet; writes are unavailable. The Clinic Day is connected and Doctor-only.';

  // Active selection pointers
  const [activePatientId, setActivePatientId] = useState<string>(
    storeState.patients[0]?.patientId || ''
  );
  const [activeVisitId, setActiveVisitId] = useState<string>(
    storeState.visits[0]?.id || ''
  );

  // Print Prescription Modal
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printVisit, setPrintVisit] = useState<VisitRecord | null>(null);
  const [printCase, setPrintCase] = useState<CaseRecord | null>(null);

  // Status feedback toast
  const [feedback, setFeedback] = useState<string | null>(null);

  const t = translations[language];

  // Sync RTL, language, and presentation theme with document root
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = theme;
  }, [language, theme]);

  const refreshState = () => {
    setStoreState({ ...boundary.getState() });
  };

  const currentDay = useMemo(() => {
    return boundary.getCurrentClinicDay();
  }, [storeState]);

  const dailyVisits = useMemo(() => {
    return storeState.visits.filter((v) => v.clinicDayId === currentDay?.id);
  }, [storeState.visits, currentDay?.id]);

  const selectedPatient = useMemo(() => {
    return (
      storeState.patients.find((p) => p.patientId === activePatientId && (!protectedMode || storeState.retrievedPatientId === activePatientId)) ||
      (!protectedMode ? storeState.patients[0] : null) ||
      null
    );
  }, [storeState.patients, activePatientId]);

  const selectedPatientCases = useMemo(() => {
    if (!selectedPatient) return [];
    return storeState.cases.filter((c) => c.patientId === selectedPatient.patientId);
  }, [storeState.cases, selectedPatient]);

  const selectedPatientVisits = useMemo(() => {
    if (!selectedPatient) return [];
    return storeState.visits.filter((v) => v.patientId === selectedPatient.patientId);
  }, [storeState.visits, selectedPatient]);

  const activeConsultationVisit = useMemo(() => {
    return (
      storeState.visits.find((v) => v.id === activeVisitId) ||
      (!protectedMode ? storeState.visits[0] : null) ||
      null
    );
  }, [storeState.visits, activeVisitId]);

  const activeConsultationPatient = useMemo(() => {
    if (!activeConsultationVisit) return null;
    return (
      storeState.patients.find(
        (p) => p.patientId === activeConsultationVisit.patientId
      ) || null
    );
  }, [storeState.patients, activeConsultationVisit]);

  const activeConsultationCase = useMemo(() => {
    if (!activeConsultationVisit) return null;
    return (
      storeState.cases.find(
        (c) => c.id === activeConsultationVisit.caseId
      ) || null
    );
  }, [storeState.cases, activeConsultationVisit]);

  // Actions
  const handleSetActorRole = (role: 'Doctor' | 'Nurse') => {
    boundary.setActorRole(role);
    refreshState();
    showToast(
      language === 'ar'
        ? `تم التبديل إلى دور: ${role === 'Doctor' ? t.doctorRole : t.nurseRole}`
        : `Switched actor role to: ${role}`
    );
  };

  const handleSetOperatingMode = (mode: 'DOCTOR_ONLY' | 'DOCTOR_NURSE') => {
    boundary.setOperatingMode(mode);
    refreshState();
    showToast(
      language === 'ar'
        ? `تم تغيير نمط العمل إلى: ${mode === 'DOCTOR_ONLY' ? t.doctorOnlyMode : t.doctorNurseMode}`
        : `Operating mode set to: ${mode}`
    );
  };

  const handleCloseClinicDay = async () => {
    try {
      await boundary.closeClinicDay(storeState.actorRole);
      refreshState();
      showToast(
        language === 'ar'
          ? (protectedMode ? 'تم إغلاق يوم العيادة.' : 'تم إغلاق يوم العيادة وحماية سجلات الزيارات بنجاح.')
          : (protectedMode ? 'Clinic Day closed.' : 'Clinic Day closed and visits protected successfully.')
      );
    } catch (err: any) {
      alert(err.message || 'Failed to close clinic day');
    }
  };

  const handleOpenClinicDay = async () => {
    try {
      await boundary.openNewClinicDay(storeState.actorRole);
      refreshState();
      showToast(
        language === 'ar'
          ? 'تم فتح يوم عيادة سريري جديد.'
          : 'New Clinic Day opened successfully.'
      );
    } catch (err: any) {
      alert(err.message || 'Failed to open clinic day');
    }
  };

  const handleRegisterPatient = async (params: Registration): Promise<ClinicPatient | null> => {
    const created = await boundary.registerPatient(params);
    if (!created) return null;
    refreshState();
    setActivePatientId(created.patientId);
    showToast(
      language === 'ar'
        ? `تم تسجيل المريض ${created.name} وتخصيص ${created.clinicPatientNumber}`
        : `Patient ${created.name} registered with ${created.clinicPatientNumber}`
    );
    return created;
  };

  const handleRecordArrival = (params: any) => {
    try {
      const visit = boundary.recordArrivalAndVisit(params);
      refreshState();
      setActiveVisitId(visit.id);
      setActivePatientId(params.patientId);
      showToast(
        language === 'ar'
          ? `تم تسجيل وصول المريض وحجز الزيارة ${visit.id}`
          : `Arrival recorded for visit ${visit.id}`
      );
      setActiveTab('CENSUS');
    } catch (err: any) {
      alert(err.message || 'Failed to record arrival');
    }
  };

  const handleSelectVisitForConsultation = (visitId: string) => {
    setActiveVisitId(visitId);
    const visit = storeState.visits.find((v) => v.id === visitId);
    if (visit) {
      setActivePatientId(visit.patientId);
    }
    setActiveTab('CONSULTATION');
  };

  const handleInspectDossier = async (patientId: string) => {
    if (boundary.retrieve && !(await boundary.retrieve(patientId))) return;
    refreshState();
    setActivePatientId(patientId);
    setActiveTab('DOSSIER');
  };

  const handleRecordExit = (visitId: string) => {
    try {
      boundary.recordVisitExit(visitId, storeState.actorRole);
      refreshState();
      showToast(t.visitEndedNotice);
    } catch (err: any) {
      alert(err.message || 'Failed to record exit');
    }
  };

  const handleUpdateEncounter = (updates: any): boolean => {
    if (!activeConsultationVisit) return false;
    try {
      boundary.updateEncounter(
        activeConsultationVisit.id,
        updates,
        storeState.actorRole
      );
      refreshState();
      return true;
    } catch (err: any) {
      alert(err.message || 'Failed to update encounter');
      return false;
    }
  };

  const handleAuthorizePrescription = () => {
    if (!activeConsultationVisit) return;
    try {
      boundary.authorizePrescription(
        activeConsultationVisit.id,
        storeState.actorRole
      );
      refreshState();
      showToast(t.rxAuthorizedNotice);
    } catch (err: any) {
      alert(err.message || 'Failed to authorize prescription');
    }
  };

  const handleCompleteCase = (caseId: string) => {
    try {
      boundary.completeCase(caseId, storeState.actorRole);
      refreshState();
      showToast(
        language === 'ar'
          ? 'تم اعتماد اكتمال الحالة السريرية وإغلاقها بواسطة الطبيب.'
          : 'Case completion authorized by Doctor.'
      );
    } catch (err: any) {
      alert(err.message || 'Failed to complete case');
    }
  };

  const handleStartNewVisitForCase = (patientId: string, caseId: string) => {
    setActivePatientId(patientId);
    setActiveTab('INTAKE');
  };

  const handleOpenPrintModalForVisit = (
    visit: VisitRecord,
    caseRecord: CaseRecord
  ) => {
    setPrintVisit(visit);
    setPrintCase(caseRecord);
    setPrintModalOpen(true);
  };

  const handleResetToBaseline = () => {
    if (
      window.confirm(
        language === 'ar'
          ? 'هل تريد استعادة البيانات السريرية النموذجية الأولية؟'
          : 'Reset to initial seeded clinical baseline?'
      )
    ) {
      boundary.resetToSeed();
      refreshState();
      showToast(
        language === 'ar'
          ? 'تم استعادة البيانات السريرية الأولية.'
          : 'Reset to baseline completed.'
      );
    }
  };

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Family-form rail: the destinations are numbered in words. The numbers come from what is actually offered,
  // so the connected build numbers its six destinations 01..06 and the browser demo numbers its seven.
  // The Doctor chose seven destinations, in this order, for the connected build too: the day register
  // is destination 01 again. The rail is the same list in both modes so the numbers never move.
  const rail: string[] = ['CENSUS', 'INTAKE', 'DOSSIER', 'CONSULTATION', 'DIRECTORY', 'STAFF', 'SYSTEM'];
  const num = (id: string) => String(Math.max(1, rail.indexOf(id) + 1)).padStart(2, '0');

  return (
    <div className="min-h-screen theme-canvas flex flex-col font-sans">
      {/* Top Header */}
      <Header
        currentDay={currentDay}
        serverMode={protectedMode}
        serverRole={storeState.actorRole}
        serverChecking={blocked}
        actorRole={storeState.actorRole}
        operatingMode={storeState.operatingMode}
        onSetActorRole={handleSetActorRole}
        onSetOperatingMode={handleSetOperatingMode}
        onCloseClinicDay={handleCloseClinicDay}
        onOpenClinicDay={handleOpenClinicDay}
        language={language}
        onToggleLanguage={() =>
          setLanguage((prev) => (prev === 'ar' ? 'en' : 'ar'))
        }
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
        }
        dailyVisitsCount={dailyVisits.length}
      />

      {/* Main Navigation Bar */}
      <nav className="no-print border-b theme-border theme-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ul className="flex flex-col gap-1 py-2">
            {/* Destination 01: the day register. In connected mode the panel has no server read for the day's
                visits yet, so its counters render a dash and the list says the data is not available from the
                server, rather than a zero it cannot stand behind. */}
            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('CENSUS')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'CENSUS'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <CalendarDays className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('CENSUS')}</span><span>{t.tabDailyCensus}</span>
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[color:var(--theme-action-primary)]/10 text-[color:var(--theme-text-technical)]">
                {protectedMode ? '—' : dailyVisits.length}
              </span>
            </button>

            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('INTAKE')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'INTAKE'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('INTAKE')}</span><span>{t.tabPatientIntake}</span>
            </button>

            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('DOSSIER')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'DOSSIER'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <FolderOpen className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('DOSSIER')}</span><span>{t.tabPatientChart}</span>
              {selectedPatient && (
                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[color:var(--theme-border)]/60 theme-text-secondary">
                  {selectedPatient.clinicPatientNumber}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('CONSULTATION')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'CONSULTATION'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('CONSULTATION')}</span><span>{t.tabDoctorConsultation}</span>
              {!protectedMode && activeConsultationVisit?.prescription?.isAuthorized && (
                <span className="w-2 h-2 rounded-full bg-[color:var(--theme-status-active)]" />
              )}
            </button>

            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('DIRECTORY')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'DIRECTORY'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <Users className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('DIRECTORY')}</span><span>{t.tabPatientDirectory}</span>
              {!protectedMode && <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[color:var(--theme-border)]/60 theme-text-muted">
                {storeState.patients.length}
              </span>}
            </button>

            {protectedMode && storeState.actorRole === 'Doctor' && (
            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('STAFF')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'STAFF'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <Settings2 className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('STAFF')}</span><span>{language === 'ar' ? 'إدارة العيادة والطاقم' : 'Clinic & Staff'}</span>
            </button>
            )}

            {/* System instructions tab stays last: reference material, not a workflow. */}
            {protectedMode && (
            <button
              type="button"
              disabled={blocked}
              onClick={() => setActiveTab('SYSTEM')}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'SYSTEM'
                  ? 'bg-[color:var(--theme-text-primary)] text-[color:var(--theme-canvas)] shadow-xs'
                  : 'theme-text-muted hover:text-[color:var(--theme-text-primary)] hover:bg-[color:var(--theme-border)]/60'
              }`}
            >
              <ScrollText className="w-4 h-4" />
              <span className="font-mono text-[10px] opacity-60">{num('SYSTEM')}</span><span>{t.tabSystem}</span>
            </button>
            )}
          </ul>
        </div>
      </nav>

      <div className="no-print theme-surface-nested theme-text-secondary px-4 py-2 text-center text-xs" role="status">
        {protectedMode ? (language === 'ar' ? 'سجلات المرضى محفوظة بالخادم — هوية موحدة' : 'Patient records on the server — one identity') : (language === 'ar' ? 'نسخة عرض ببيانات نموذجية محفوظة بالمتصفح' : 'Demonstration clinic — sample records in browser storage')}
      </div>

      {/* Toast notification banner */}
      {feedback && (
        <div className="no-print bg-[color:var(--theme-action-primary)]/10 border-b border-[color:var(--theme-action-primary)]/30 px-4 py-2 text-center text-xs theme-text-secondary flex items-center justify-center gap-2 transition-all">
          <CheckCircle className="w-3.5 h-3.5 text-[color:var(--theme-status-active)]" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Suspense fallback={null}>
        {protectedMode && sessionNotice?.(language)}
        {failure && <p role="alert" className="theme-status-danger mb-4">{failureMessages[failure]?.[language === 'ar' ? 0 : 1] ?? (language === 'ar' ? 'تعذر إتمام الطلب.' : 'Request did not complete.')}</p>}
        {activeTab === 'CENSUS' && (
          // No disabled fieldset around the panel: against the server the day register has no visits to act on,
          // so its rows do not render at all, and the one live control (go to intake) must stay usable.
          <fieldset>
          <DailyCensus
            unavailable={clinicalUnavailable}
            visits={dailyVisits}
            patients={storeState.patients}
            cases={storeState.cases}
            actorRole={storeState.actorRole}
            language={language}
            onSelectVisitForConsultation={handleSelectVisitForConsultation}
            onInspectDossier={handleInspectDossier}
            onRecordExit={handleRecordExit}
            onGoToIntake={() => setActiveTab('INTAKE')}
          />
          </fieldset>
        )}

        {activeTab === 'INTAKE' && (
          <PatientIntake
            patients={storeState.patients}
            cases={storeState.cases}
            actorRole={storeState.actorRole}
            language={language}
            serverRegistration={protectedMode}
            initialDraft={protectedMode ? protectedDraft?.initialDraft : undefined}
            onDraftChange={protectedMode ? protectedDraft?.onDraftChange : undefined}
            onRegistrationStarted={protectedMode ? protectedDraft?.onRegistrationStarted : undefined}
            registrationDisabled={blocked}
            clinicalDisabled={clinicalUnavailable}
            onSearchPatients={boundary.search}
            onRetrievePatient={boundary.retrieve}
            searchPending={blocked}
            searchHasMore={boundary.hasMore()}
            onRegisterPatient={handleRegisterPatient}
            onRecordArrival={handleRecordArrival}
            onSelectPatientDossier={handleInspectDossier}
          />
        )}

        {/* Connected-mode case/arrival workflow lives in the patient file: both panels need an open patient. */}
        {activeTab === 'DOSSIER' && protectedMode && casePanel?.(selectedPatient, language)}
        {activeTab === 'DOSSIER' && selectedPatient && (
          <PatientDossier
            clinicalUnavailable={clinicalUnavailable}
            patient={selectedPatient}
            cases={selectedPatientCases}
            visits={selectedPatientVisits}
            actorRole={storeState.actorRole}
            language={language}
            onOpenConsultation={handleSelectVisitForConsultation}
            onCompleteCase={handleCompleteCase}
            onStartNewVisitForCase={handleStartNewVisitForCase}
            onPrintPrescription={handleOpenPrintModalForVisit}
          />
        )}

        {activeTab === 'CONSULTATION' && protectedMode && <p role="status" className="theme-text-muted text-sm">{language === 'ar' ? 'الكشف والروشتة بيحصلوا من ملف المريض. التعليمات في تبويب تعليمات النظام وصلاحيات الممرض في تبويب إدارة العيادة والطاقم.' : 'Encounter and prescription work happens from the patient file. Instructions live in the System Instructions tab and nurse permissions in the Clinic & Staff tab.'}</p>}
        {activeTab === 'SYSTEM' && protectedMode && (
          <>
            <SystemInstructions language={language} capabilitiesNotice={unsupportedNotice} />
          </>
        )}
        {activeTab === 'STAFF' && protectedMode && storeState.actorRole === 'Doctor' && <StaffManagement boundary={boundary} language={language} />}
        {activeTab === 'DOSSIER' && !selectedPatient && <p role="status">{language === 'ar' ? 'اختر مريضًا من البحث أو دليل المرضى لفتح ملفه.' : 'Select a patient through intake lookup or the directory to open the dossier.'}</p>}
        {activeTab === 'CONSULTATION' && !protectedMode &&
          activeConsultationVisit &&
          activeConsultationPatient &&
          activeConsultationCase && (
            <DoctorConsultation
              visit={activeConsultationVisit}
              patient={activeConsultationPatient as PatientRecord}
              caseRecord={activeConsultationCase}
              actorRole={storeState.actorRole}
              language={language}
              onUpdateEncounter={handleUpdateEncounter}
              onAuthorizePrescription={handleAuthorizePrescription}
              onRecordExit={() => handleRecordExit(activeConsultationVisit.id)}
              onCompleteCase={() =>
                handleCompleteCase(activeConsultationCase.id)
              }
              onOpenPrintModal={() =>
                handleOpenPrintModalForVisit(
                  activeConsultationVisit,
                  activeConsultationCase
                )
              }
              onGoToDossier={() =>
                handleInspectDossier(activeConsultationPatient.patientId)
              }
            />
          )}

        {activeTab === 'DIRECTORY' && (
          <PatientDirectory
            serverMode={protectedMode}
            searchPending={blocked}
            searchHasMore={boundary.hasMore()}
            onSearchPatients={boundary.search}
            clinicalDisabled={clinicalUnavailable}
            patients={storeState.patients}
            cases={storeState.cases}
            visits={storeState.visits}
            language={language}
            renderPatientActions={protectedMode && directoryActions ? (p, onSaved) => directoryActions(p, language, onSaved) : undefined}
            onInspectDossier={handleInspectDossier}
            onStartVisit={(patientId) => {
              setActivePatientId(patientId);
              setActiveTab('INTAKE');
            }}
          />
        )}
        </Suspense>
      </main>

      {/* Certified Printable Prescription Modal */}
      {!protectedMode && printModalOpen && printVisit && printCase && (<Suspense fallback={null}>
        <PrintPrescriptionModal
          isOpen={printModalOpen}
          onClose={() => setPrintModalOpen(false)}
          visit={printVisit}
          patient={
            storeState.patients.find((p) => p.patientId === printVisit.patientId)! as PatientRecord
          }
          caseRecord={printCase}
          lang={language}
        />
        </Suspense>
      )}

      {/* Clinical Integrity & Audit Footer */}
      {protectedMode && <StateFooter language={language} />}
      <footer className="no-print border-t theme-border theme-canvas py-4 text-xs theme-text-muted">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[color:var(--theme-authority)]/60" />
            <span>
              {'Dr. Anas Clinic EMR · Longitudinal Record Architecture · Patient → Case → Visit → Clinic Day'}
            </span>
          </div>

          <div className="flex items-center gap-4">
            {!protectedMode && <span className="font-mono text-[11px] theme-text-muted">Demonstration clinic · Browser persistence</span>}

            {!protectedMode && <button
              type="button"
              onClick={handleResetToBaseline}
              className="theme-text-muted hover:text-[color:var(--theme-text-secondary)] transition-colors flex items-center gap-1"
              title="Reset sample data to initial baseline"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Data</span>
            </button>}
          </div>
        </div>
      </footer>
    </div>
  );
}
