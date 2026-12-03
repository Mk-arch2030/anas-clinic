import React, { lazy, Suspense, useMemo } from 'react';
import { connectedMode } from './integration/web-api-client';
import { useDoctorSession } from './integration/doctor-session-context';
import { createProtectedClinicBoundary } from './integration/clinic-boundary';
import { CaseCreatePanel } from './components/CaseCreatePanel';
import { ArrivalVisitPanel } from './components/ArrivalVisitPanel';
import { CorrectionReminder } from './components/CorrectionReminder';
import { PatientPersonalEdit } from './components/PatientPersonalEdit';
import { ClinicApplication } from './ClinicApplication';
const DemoClinic = lazy(() => import('./DemoClinic'));
function ProtectedClinic({ caseCreateEnabled }: { caseCreateEnabled: boolean }) {
  const model = useDoctorSession();
  const boundary = useMemo(() => createProtectedClinicBoundary(model), [model]);
  return <ClinicApplication boundary={boundary} sessionNotice={(language) => <CorrectionReminder model={model} language={language} />} casePanel={caseCreateEnabled ? (patient, language) => <><CaseCreatePanel patient={patient} model={model} language={language} /><ArrivalVisitPanel patient={patient} model={model} language={language} /></> : undefined} directoryActions={caseCreateEnabled ? (patient, language, onSaved) => <PatientPersonalEdit patient={patient} model={model} language={language} onSaved={onSaved} /> : undefined} />;
}
export default function App({ caseCreateEnabled = false }: { caseCreateEnabled?: boolean }) {
  const mode = connectedMode(window.location.origin);
  if (mode === 'misconfigured') return <div role="alert" data-testid="connected-mode-error">Connected mode is misconfigured. The clinic is unavailable.</div>;
  return mode === 'protected' ? <ProtectedClinic caseCreateEnabled={caseCreateEnabled} /> :
    <Suspense fallback={null}><DemoClinic /></Suspense>;
}
