import { asc, eq } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from './index.ts';
import {
  cases,
  clinicDays,
  clinicSettings,
  patients,
  visits,
} from './schema.ts';
import type {
  ActorRole,
  ArrivalCondition,
  CaseRecord,
  CaseState,
  ClinicDayRecord,
  FollowUpDecision,
  Gender,
  InvestigationItem,
  OperatingMode,
  PastHistory,
  PatientRecord,
  Prescription,
  VisitRecord,
  VitalSigns,
} from '../domain/types.ts';
import type { ClinicState } from '../services/clinicStore.ts';

export class ClinicDomainError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ClinicDomainError';
  }
}

const INITIAL_CLINIC_DAY: ClinicDayRecord = {
  id: 'CD-2026-09-22',
  workingDate: '2026-09-22',
  status: 'OPEN',
  lifecycle: 'WORKING',
  counter: 3,
  openedAt: '2026-09-22T08:00:00Z',
};

const INITIAL_PAST_CLINIC_DAY: ClinicDayRecord = {
  id: 'CD-2026-09-20',
  workingDate: '2026-09-20',
  status: 'CLOSED',
  lifecycle: 'CONCLUDED',
  counter: 1,
  openedAt: '2026-09-20T08:00:00Z',
  closedAt: '2026-09-20T18:00:00Z',
  closedBy: 'Doctor',
};

const INITIAL_PATIENTS: PatientRecord[] = [
  {
    patientId: 'a1b2c3d4-0001-7000-8000-000000000001',
    clinicPatientNumber: 'CPN-1001',
    name: 'Ahmed Hassan',
    dateOfBirth: '1988-04-12',
    profession: 'Civil Engineer',
    phone: '+20 100 234 5678',
    gender: 'Male',
    registeredAt: '2026-09-22T08:15:00Z',
    pastHistory: {
      chronicIllnesses: ['None'],
      knownAllergies: ['Seasonal rhinitis / pollen'],
      surgicalHistory: ['Appendectomy (2014)'],
      familyHistory: ['Father: Type 2 Diabetes'],
      lifestyleNotes: 'Non-smoker, desk work 8 hours daily',
    },
  },
  {
    patientId: 'a1b2c3d4-0002-7000-8000-000000000002',
    clinicPatientNumber: 'CPN-1002',
    name: 'Mona Ali',
    dateOfBirth: '1994-09-25',
    profession: 'School Teacher',
    phone: '+20 111 876 5432',
    gender: 'Female',
    registeredAt: '2026-09-22T08:45:00Z',
    pastHistory: {
      chronicIllnesses: ['Bronchial Asthma'],
      knownAllergies: ['Penicillin (causes urticaria/rash)'],
      surgicalHistory: ['None'],
      familyHistory: ['Mother: Hypertension'],
      lifestyleNotes: 'Active school day, uses inhaler intermittently',
    },
  },
  {
    patientId: 'a1b2c3d4-0003-7000-8000-000000000003',
    clinicPatientNumber: 'CPN-1003',
    name: 'Omar Mahmoud',
    dateOfBirth: '1972-11-03',
    profession: 'Senior Accountant',
    phone: '+20 122 345 6789',
    gender: 'Male',
    registeredAt: '2026-09-20T09:00:00Z',
    pastHistory: {
      chronicIllnesses: ['Type 2 Diabetes Mellitus', 'Essential Hypertension'],
      knownAllergies: ['Sulfa drugs'],
      surgicalHistory: ['Knee arthroscopy (2019)'],
      familyHistory: ['Both parents: Ischemic heart disease, diabetes'],
      lifestyleNotes: 'Sedentary, former smoker (quit 2021)',
    },
  },
];

const INITIAL_CASES: CaseRecord[] = [
  {
    id: 'C-001',
    patientId: 'a1b2c3d4-0001-7000-8000-000000000001',
    title: 'Acute Tension-Type Headache & Cervical Strain',
    state: 'Awaiting Doctor',
    openedClinicDayId: 'CD-2026-09-22',
    openedDate: '2026-09-22',
    activeVisitId: 'V-001',
  },
  {
    id: 'C-002',
    patientId: 'a1b2c3d4-0002-7000-8000-000000000002',
    title: 'Acute Asthma Exacerbation with Upper Respiratory Triggers',
    state: 'With Doctor',
    openedClinicDayId: 'CD-2026-09-22',
    openedDate: '2026-09-22',
    activeVisitId: 'V-002',
  },
  {
    id: 'C-003',
    patientId: 'a1b2c3d4-0003-7000-8000-000000000003',
    title: 'T2DM Glycemic Control & Peripheral Neuropathy Assessment',
    state: 'Exited — Follow-up Pending',
    openedClinicDayId: 'CD-2026-09-20',
    openedDate: '2026-09-20',
    activeVisitId: 'V-003',
  },
];

const INITIAL_VISITS: VisitRecord[] = [
  {
    id: 'V-001',
    caseId: 'C-001',
    patientId: 'a1b2c3d4-0001-7000-8000-000000000001',
    clinicDayId: 'CD-2026-09-22',
    date: '2026-09-22',
    time: '09:10',
    visitType: 'Visit & Consultation',
    operationalStatus: 'AWAITING_DOCTOR',
    caseStateSnapshot: 'Awaiting Doctor',
    protectionState: 'OPEN',
    operationalContext: 'Arrival recorded — waiting for Doctor',
    arrivalCondition: 'Normal',
    currentComplaint:
      'Bilateral pressing headache radiating to occiput for 2 days; exacerbated by computer screen work.',
    vitals: {
      bloodPressureSystolic: 125,
      bloodPressureDiastolic: 80,
      heartRate: 74,
      respiratoryRate: 16,
      temperatureCelsius: 36.8,
      oxygenSaturation: 99,
    },
    examinationNotes:
      'Neck muscle spasm noted. Fundoscopy normal. No focal neurological deficits.',
    investigations: [],
    preliminaryDiagnosis: 'Episodic Tension-Type Headache with Cervicogenic Component',
    finalDiagnosis: '',
    treatmentAdvice: 'Ergonomic screen adjustments, hydration, neck stretching exercises.',
    prescription: {
      id: 'RX-V001',
      items: [
        {
          id: 'RX-M1',
          name: 'Paracetamol',
          strength: '500mg',
          form: 'Tablet',
          dose: '1-2 tablets',
          frequency: 'Every 8 hours as needed (PRN)',
          route: 'Oral',
          duration: '3 days',
          quantity: '1 box (20 tablets)',
          instructions: 'Take with plenty of water after food. Do not exceed 4g/day.',
          prn: true,
        },
      ],
      clinicalCounseling: 'Ensure adequate hydration and regular breaks from screen work.',
      patientInstructions: 'Rest in a quiet, dark room if headache escalates.',
      isAuthorized: false,
      authorizedAt: null,
      authorizedBy: null,
    },
    followUp: {
      required: true,
      intervalDays: 7,
      clinicalInstructions: 'Return if headache worsens or does not resolve in 5 days.',
    },
  },
  {
    id: 'V-002',
    caseId: 'C-002',
    patientId: 'a1b2c3d4-0002-7000-8000-000000000002',
    clinicDayId: 'CD-2026-09-22',
    date: '2026-09-22',
    time: '09:35',
    visitType: 'Visit & Consultation',
    operationalStatus: 'WITH_DOCTOR',
    caseStateSnapshot: 'With Doctor',
    protectionState: 'OPEN',
    operationalContext: 'Doctor encounter in progress',
    arrivalCondition: 'Moderately Unwell',
    currentComplaint:
      'Dry persistent cough for 4 days, chest tightness and nocturnal wheezing waking her up.',
    vitals: {
      bloodPressureSystolic: 118,
      bloodPressureDiastolic: 75,
      heartRate: 88,
      respiratoryRate: 22,
      temperatureCelsius: 37.1,
      oxygenSaturation: 96,
    },
    examinationNotes:
      'Bilateral expiratory wheezes on auscultation. Prolonged expiratory phase. No intercostal retraction.',
    investigations: [
      {
        id: 'INV-001',
        category: 'Laboratory',
        name: 'Complete Blood Count (CBC) with Differential',
        notes: 'Check for eosinophilia and infective leukocytosis',
        urgent: false,
      },
      {
        id: 'INV-002',
        category: 'Radiology',
        name: 'Chest X-Ray PA View',
        notes: 'Evaluate for focal infiltrates or hyperinflation',
        urgent: false,
      },
    ],
    preliminaryDiagnosis: 'Mild-to-Moderate Acute Asthma Exacerbation',
    finalDiagnosis: 'Acute Asthma Bronchospasm triggered by viral upper respiratory tract infection',
    treatmentAdvice: 'Avoid dust and strong perfumes. Steam inhalation twice daily.',
    prescription: {
      id: 'RX-V002',
      items: [
        {
          id: 'RX-M2',
          name: 'Salbutamol Inhaler',
          strength: '100mcg/puff',
          form: 'Inhaler',
          dose: '2 puffs',
          frequency: 'Every 6 hours as needed',
          route: 'Inhalation',
          duration: '14 days',
          quantity: '1 canister (200 doses)',
          instructions: 'Use spacer if available. Rinse mouth after use.',
          prn: true,
        },
        {
          id: 'RX-M3',
          name: 'Budesonide / Formoterol',
          strength: '160/4.5mcg',
          form: 'Turbuhaler',
          dose: '1 inhalation',
          frequency: 'Twice daily (morning and night)',
          route: 'Inhalation',
          duration: '30 days',
          quantity: '1 inhaler',
          instructions: 'Maintain daily adherence. Rinse mouth thoroughly.',
          prn: false,
        },
      ],
      clinicalCounseling:
        'Strict demonstration of proper metered-dose inhaler inhalation technique provided.',
      patientInstructions:
        'Seek urgent medical attention if chest tightness fails to respond to 4 puffs of Salbutamol within 15 minutes.',
      isAuthorized: true,
      authorizedAt: '2026-09-22T09:50:00Z',
      authorizedBy: 'Dr. Anas, MD (Attending Physician)',
    },
    followUp: {
      required: true,
      intervalDays: 5,
      clinicalInstructions: 'Re-evaluate peak expiratory flow and resolution of wheeze.',
    },
  },
  {
    id: 'V-004',
    caseId: 'C-003',
    patientId: 'a1b2c3d4-0003-7000-8000-000000000003',
    clinicDayId: 'CD-2026-09-20',
    date: '2026-09-20',
    time: '09:15',
    visitType: 'Visit & Consultation',
    operationalStatus: 'COMPLETED',
    caseStateSnapshot: 'Exited — Follow-up Pending',
    protectionState: 'PROTECTED',
    operationalContext: 'Initial encounter for diabetic review and foot symptoms',
    arrivalCondition: 'Normal',
    currentComplaint:
      'Initial workup for suboptimal glycemic readings and bilateral burning sensations in toes.',
    vitals: {
      bloodPressureSystolic: 138,
      bloodPressureDiastolic: 86,
      heartRate: 80,
      respiratoryRate: 18,
      temperatureCelsius: 36.7,
      oxygenSaturation: 98,
    },
    examinationNotes:
      'Monofilament test reveals diminished sensation on distal 1st and 5th metatarsal heads.',
    investigations: [
      {
        id: 'INV-003',
        category: 'Laboratory',
        name: 'HbA1c & Fasting Lipid Profile',
        notes: 'Glycemic control baseline',
        urgent: false,
      },
    ],
    preliminaryDiagnosis: 'Type 2 Diabetes with Diabetic Peripheral Neuropathy',
    finalDiagnosis: 'Uncontrolled T2DM with Early Symmetrical Distal Sensory Neuropathy',
    treatmentAdvice: 'Diabetic foot care education, inspect feet daily, wear protective footwear.',
    prescription: {
      id: 'RX-V004',
      items: [
        {
          id: 'RX-M4',
          name: 'Metformin HCl',
          strength: '850mg',
          form: 'Tablet',
          dose: '1 tablet',
          frequency: 'Twice daily with meals',
          route: 'Oral',
          duration: '30 days',
          quantity: '1 box (60 tablets)',
          instructions: 'Take during or immediately after meals to reduce GI distress.',
          prn: false,
        },
        {
          id: 'RX-M5',
          name: 'Alpha-Lipoic Acid',
          strength: '600mg',
          form: 'Capsule',
          dose: '1 capsule',
          frequency: 'Once daily on an empty stomach',
          route: 'Oral',
          duration: '30 days',
          quantity: '1 box (30 capsules)',
          instructions: 'Take 30 minutes before breakfast.',
          prn: false,
        },
      ],
      clinicalCounseling:
        'Comprehensive dietary review for low glycemic load carbohydrates conducted.',
      patientInstructions: 'Record fasting and 2-hour postprandial glucose in logbook.',
      isAuthorized: true,
      authorizedAt: '2026-09-20T09:40:00Z',
      authorizedBy: 'Dr. Anas, MD (Attending Physician)',
    },
    followUp: {
      required: true,
      intervalDays: 2,
      clinicalInstructions:
        'Return on 2026-09-22 with laboratory blood results and glucose log.',
    },
  },
  {
    id: 'V-003',
    caseId: 'C-003',
    patientId: 'a1b2c3d4-0003-7000-8000-000000000003',
    clinicDayId: 'CD-2026-09-22',
    date: '2026-09-22',
    time: '10:05',
    visitType: 'Visit & Consultation',
    operationalStatus: 'EXITED',
    caseStateSnapshot: 'Exited — Follow-up Pending',
    protectionState: 'PROTECTED',
    operationalContext: 'Recorded Visit — follow-up continuity; previous Visits remain preserved',
    arrivalCondition: 'Normal',
    currentComplaint:
      'Follow-up review with laboratory reports: Fasting glucose 142 mg/dL, HbA1c 7.4%. Tingling slightly improved.',
    vitals: {
      bloodPressureSystolic: 130,
      bloodPressureDiastolic: 82,
      heartRate: 76,
      respiratoryRate: 16,
      temperatureCelsius: 36.6,
      oxygenSaturation: 99,
    },
    examinationNotes:
      'Repeat neurological check shows stable sensation. Peripheral pulses palpable and symmetric.',
    investigations: [],
    preliminaryDiagnosis: 'T2DM under medical optimization; resolving neuropathic burning.',
    finalDiagnosis: 'Type 2 Diabetes Mellitus with satisfactory treatment response',
    treatmentAdvice: 'Continue Mediterranean diet regimen. Aim for 30 minutes brisk walking daily.',
    prescription: {
      id: 'RX-V003',
      items: [
        {
          id: 'RX-M6',
          name: 'Metformin HCl (Extended Release)',
          strength: '1000mg',
          form: 'Tablet',
          dose: '1 tablet',
          frequency: 'Once daily with evening dinner',
          route: 'Oral',
          duration: '60 days',
          quantity: '2 boxes (60 tablets)',
          instructions: 'Swallow whole with a full glass of water. Do not crush or chew.',
          prn: false,
        },
      ],
      clinicalCounseling:
        'Patient encouraged by improvement. Re-emphasized smoking cessation maintenance.',
      patientInstructions: 'Continue home glucometer check twice weekly.',
      isAuthorized: true,
      authorizedAt: '2026-09-22T10:20:00Z',
      authorizedBy: 'Dr. Anas, MD (Attending Physician)',
    },
    followUp: {
      required: true,
      intervalDays: 30,
      clinicalInstructions: 'Repeat HbA1c in 3 months and check renal function tests.',
    },
    exitRecordedAt: '2026-09-22T10:25:00Z',
    exitRecordedBy: 'Nurse',
  },
];

type DbExecutor = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>;

async function ensureSeeded(executor: DbExecutor, actorUid?: string) {
  const existingSettings = await executor
    .select()
    .from(clinicSettings)
    .where(eq(clinicSettings.id, 'default'));

  if (existingSettings.length > 0) {
    return;
  }

  await executor
    .insert(clinicDays)
    .values([
      {
        id: INITIAL_PAST_CLINIC_DAY.id,
        workingDate: INITIAL_PAST_CLINIC_DAY.workingDate,
        status: INITIAL_PAST_CLINIC_DAY.status,
        lifecycle: INITIAL_PAST_CLINIC_DAY.lifecycle,
        counter: INITIAL_PAST_CLINIC_DAY.counter,
        openedAt: INITIAL_PAST_CLINIC_DAY.openedAt,
        closedAt: INITIAL_PAST_CLINIC_DAY.closedAt ?? null,
        closedBy: INITIAL_PAST_CLINIC_DAY.closedBy ?? null,
        createdByUid: actorUid ?? null,
      },
      {
        id: INITIAL_CLINIC_DAY.id,
        workingDate: INITIAL_CLINIC_DAY.workingDate,
        status: INITIAL_CLINIC_DAY.status,
        lifecycle: INITIAL_CLINIC_DAY.lifecycle,
        counter: INITIAL_CLINIC_DAY.counter,
        openedAt: INITIAL_CLINIC_DAY.openedAt,
        createdByUid: actorUid ?? null,
      },
    ])
    .onConflictDoNothing();

  for (const p of INITIAL_PATIENTS) {
    await executor
      .insert(patients)
      .values({
        patientId: p.patientId,
        clinicPatientNumber: p.clinicPatientNumber,
        name: p.name,
        dateOfBirth: p.dateOfBirth,
        profession: p.profession,
        phone: p.phone,
        gender: p.gender,
        pastHistory: p.pastHistory,
        registeredAt: p.registeredAt,
        createdByUid: actorUid ?? null,
      })
      .onConflictDoNothing();
  }

  for (const c of INITIAL_CASES) {
    await executor
      .insert(cases)
      .values({
        id: c.id,
        patientId: c.patientId,
        title: c.title,
        state: c.state,
        openedClinicDayId: c.openedClinicDayId,
        openedDate: c.openedDate,
        completedClinicDayId: c.completedClinicDayId ?? null,
        completedDate: c.completedDate ?? null,
        completedBy: c.completedBy ?? null,
        activeVisitId: c.activeVisitId ?? null,
        createdByUid: actorUid ?? null,
      })
      .onConflictDoNothing();
  }

  for (const v of INITIAL_VISITS) {
    await executor
      .insert(visits)
      .values({
        id: v.id,
        caseId: v.caseId,
        patientId: v.patientId,
        clinicDayId: v.clinicDayId,
        date: v.date,
        time: v.time,
        visitType: v.visitType,
        operationalStatus: v.operationalStatus,
        caseStateSnapshot: v.caseStateSnapshot,
        protectionState: v.protectionState,
        arrivalCondition: v.arrivalCondition,
        operationalContext: v.operationalContext,
        currentComplaint: v.currentComplaint,
        vitals: v.vitals ?? null,
        examinationNotes: v.examinationNotes ?? null,
        investigations: v.investigations,
        preliminaryDiagnosis: v.preliminaryDiagnosis,
        finalDiagnosis: v.finalDiagnosis,
        treatmentAdvice: v.treatmentAdvice,
        prescription: v.prescription,
        followUp: v.followUp,
        exitRecordedAt: v.exitRecordedAt ?? null,
        exitRecordedBy: v.exitRecordedBy ?? null,
        createdByUid: actorUid ?? null,
      })
      .onConflictDoNothing();
  }

  await executor
    .insert(clinicSettings)
    .values({
      id: 'default',
      currentClinicDayId: INITIAL_CLINIC_DAY.id,
      nextCpnNumber: 1004,
      actorRole: 'Doctor',
      operatingMode: 'DOCTOR_NURSE',
    })
    .onConflictDoNothing();
}

function mapClinicDayRow(row: typeof clinicDays.$inferSelect): ClinicDayRecord {
  return {
    id: row.id,
    workingDate: row.workingDate,
    status: row.status as ClinicDayRecord['status'],
    lifecycle: row.lifecycle as ClinicDayRecord['lifecycle'],
    counter: row.counter,
    openedAt: row.openedAt,
    ...(row.closedAt ? { closedAt: row.closedAt } : {}),
    ...(row.closedBy ? { closedBy: row.closedBy as 'Doctor' } : {}),
  };
}

function mapPatientRow(row: typeof patients.$inferSelect): PatientRecord {
  return {
    patientId: row.patientId,
    clinicPatientNumber: row.clinicPatientNumber,
    name: row.name,
    dateOfBirth: row.dateOfBirth,
    profession: row.profession,
    phone: row.phone,
    gender: row.gender as Gender,
    pastHistory: row.pastHistory,
    registeredAt: row.registeredAt,
  };
}

function mapCaseRow(row: typeof cases.$inferSelect): CaseRecord {
  return {
    id: row.id,
    patientId: row.patientId,
    title: row.title,
    state: row.state as CaseState,
    openedClinicDayId: row.openedClinicDayId,
    openedDate: row.openedDate,
    ...(row.completedClinicDayId ? { completedClinicDayId: row.completedClinicDayId } : {}),
    ...(row.completedDate ? { completedDate: row.completedDate } : {}),
    ...(row.completedBy ? { completedBy: row.completedBy as 'Doctor' } : {}),
    ...(row.activeVisitId ? { activeVisitId: row.activeVisitId } : {}),
  };
}

function mapVisitRow(row: typeof visits.$inferSelect): VisitRecord {
  return {
    id: row.id,
    caseId: row.caseId,
    patientId: row.patientId,
    clinicDayId: row.clinicDayId,
    date: row.date,
    time: row.time,
    visitType: 'Visit & Consultation',
    operationalStatus: row.operationalStatus as VisitRecord['operationalStatus'],
    caseStateSnapshot: row.caseStateSnapshot as CaseState,
    protectionState: row.protectionState as VisitRecord['protectionState'],
    arrivalCondition: row.arrivalCondition as ArrivalCondition,
    operationalContext: row.operationalContext,
    currentComplaint: row.currentComplaint,
    ...(row.vitals ? { vitals: row.vitals } : {}),
    ...(row.examinationNotes ? { examinationNotes: row.examinationNotes } : {}),
    investigations: row.investigations,
    preliminaryDiagnosis: row.preliminaryDiagnosis,
    finalDiagnosis: row.finalDiagnosis,
    treatmentAdvice: row.treatmentAdvice,
    prescription: row.prescription,
    followUp: row.followUp,
    ...(row.exitRecordedAt ? { exitRecordedAt: row.exitRecordedAt } : {}),
    ...(row.exitRecordedBy ? { exitRecordedBy: row.exitRecordedBy as ActorRole } : {}),
  };
}

async function readFullState(executor: DbExecutor, actorUid?: string): Promise<ClinicState> {
  await ensureSeeded(executor, actorUid);

  const [settingsRows, dayRows, patientRows, caseRows, visitRows] = await Promise.all([
    executor.select().from(clinicSettings).where(eq(clinicSettings.id, 'default')),
    executor.select().from(clinicDays).orderBy(asc(clinicDays.createdAt)),
    executor.select().from(patients).orderBy(asc(patients.createdAt)),
    executor.select().from(cases).orderBy(asc(cases.createdAt)),
    executor.select().from(visits).orderBy(asc(visits.createdAt)),
  ]);

  const settings = settingsRows[0];
  return {
    patients: patientRows.map(mapPatientRow),
    cases: caseRows.map(mapCaseRow),
    visits: visitRows.map(mapVisitRow),
    clinicDays: dayRows.map(mapClinicDayRow),
    currentClinicDayId: settings?.currentClinicDayId ?? INITIAL_CLINIC_DAY.id,
    nextCpnNumber: settings?.nextCpnNumber ?? 1004,
    actorRole: (settings?.actorRole as ActorRole) ?? 'Doctor',
    operatingMode: (settings?.operatingMode as OperatingMode) ?? 'DOCTOR_NURSE',
  };
}

function handleDbError(error: unknown): never {
  if (error instanceof ClinicDomainError) {
    throw error;
  }
  console.error('Database query failed:', error);
  throw new Error('Database query failed. Please try again later.', { cause: error });
}

export async function getClinicState(actorUid?: string): Promise<ClinicState> {
  try {
    return await db.transaction(async (tx) => readFullState(tx, actorUid));
  } catch (error) {
    return handleDbError(error);
  }
}

export async function registerPatientInDb(
  params: {
    name: string;
    dateOfBirth: string;
    profession?: string;
    phone: string;
    gender?: Gender;
    pastHistory?: Partial<PastHistory>;
  },
  actorUid: string
): Promise<PatientRecord> {
  const name = params.name?.trim();
  const dateOfBirth = params.dateOfBirth?.trim();
  const phone = params.phone?.trim();
  if (!name) throw new ClinicDomainError(400, 'Patient name is required');
  if (!dateOfBirth) throw new ClinicDomainError(400, 'Date of Birth is required');
  if (!phone) throw new ClinicDomainError(400, 'Phone number is required');

  const gender: Gender = params.gender === 'Female' ? 'Female' : 'Male';

  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx, actorUid);
      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      const currentSettings = settingsRows[0];
      const nextNum = currentSettings?.nextCpnNumber ?? 1004;
      const clinicPatientNumber = `CPN-${nextNum}`;

      await tx
        .update(clinicSettings)
        .set({ nextCpnNumber: nextNum + 1, updatedAt: new Date() })
        .where(eq(clinicSettings.id, 'default'));

      const patientId = crypto.randomUUID();
      const registeredAt = new Date().toISOString();
      const pastHistory: PastHistory = {
        chronicIllnesses: Array.isArray(params.pastHistory?.chronicIllnesses)
          ? params.pastHistory!.chronicIllnesses
          : [],
        knownAllergies: Array.isArray(params.pastHistory?.knownAllergies)
          ? params.pastHistory!.knownAllergies
          : [],
        surgicalHistory: Array.isArray(params.pastHistory?.surgicalHistory)
          ? params.pastHistory!.surgicalHistory
          : [],
        familyHistory: Array.isArray(params.pastHistory?.familyHistory)
          ? params.pastHistory!.familyHistory
          : [],
        lifestyleNotes:
          typeof params.pastHistory?.lifestyleNotes === 'string'
            ? params.pastHistory.lifestyleNotes
            : '',
      };

      const inserted = await tx
        .insert(patients)
        .values({
          patientId,
          clinicPatientNumber,
          name,
          dateOfBirth,
          profession: params.profession?.trim() || 'General',
          phone,
          gender,
          pastHistory,
          registeredAt,
          createdByUid: actorUid,
        })
        .returning();

      return mapPatientRow(inserted[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function recordArrivalAndVisitInDb(
  params: {
    patientId: string;
    caseId?: string;
    newCaseTitle?: string;
    currentComplaint?: string;
    arrivalCondition?: ArrivalCondition;
  },
  actorUid: string
): Promise<VisitRecord> {
  if (!params.patientId) {
    throw new ClinicDomainError(400, 'Patient ID is required');
  }

  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx, actorUid);

      const patientRows = await tx
        .select()
        .from(patients)
        .where(eq(patients.patientId, params.patientId));
      if (patientRows.length === 0) {
        throw new ClinicDomainError(404, 'Patient not found');
      }

      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      const currentDayId = settingsRows[0]?.currentClinicDayId ?? INITIAL_CLINIC_DAY.id;

      const dayRows = await tx
        .select()
        .from(clinicDays)
        .where(eq(clinicDays.id, currentDayId));
      const currentDay = dayRows[0];
      if (!currentDay) {
        throw new ClinicDomainError(404, 'Current clinic day not found');
      }
      if (currentDay.status === 'CLOSED') {
        throw new ClinicDomainError(409, 'Cannot record visit for a closed clinic day.');
      }

      let targetCaseId = params.caseId;
      if (targetCaseId) {
        const existingCases = await tx
          .select()
          .from(cases)
          .where(eq(cases.id, targetCaseId));
        if (existingCases.length === 0) {
          throw new ClinicDomainError(404, 'Selected case not found');
        }
        await tx
          .update(cases)
          .set({ state: 'Awaiting Doctor' })
          .where(eq(cases.id, targetCaseId));
      } else {
        const allCases = await tx.select({ id: cases.id }).from(cases);
        const caseCount = allCases.length + 1;
        targetCaseId = `C-${String(caseCount).padStart(3, '0')}`;
        await tx.insert(cases).values({
          id: targetCaseId,
          patientId: params.patientId,
          title: params.newCaseTitle?.trim() || `Clinical Case #${caseCount}`,
          state: 'Awaiting Doctor',
          openedClinicDayId: currentDay.id,
          openedDate: currentDay.workingDate,
          createdByUid: actorUid,
        });
      }

      const allVisits = await tx.select({ id: visits.id }).from(visits);
      const visitCount = allVisits.length + 1;
      const visitId = `V-${String(visitCount).padStart(3, '0')}`;
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      const emptyPrescription: Prescription = {
        id: `RX-${visitId}`,
        items: [],
        clinicalCounseling: '',
        patientInstructions: '',
        isAuthorized: false,
        authorizedAt: null,
        authorizedBy: null,
      };
      const defaultFollowUp: FollowUpDecision = {
        required: false,
      };

      const validConditions: ArrivalCondition[] = [
        'Normal',
        'Moderately Unwell',
        'Severely Unwell',
      ];
      const arrivalCondition: ArrivalCondition = validConditions.includes(
        params.arrivalCondition as ArrivalCondition
      )
        ? (params.arrivalCondition as ArrivalCondition)
        : 'Normal';

      const inserted = await tx
        .insert(visits)
        .values({
          id: visitId,
          caseId: targetCaseId,
          patientId: params.patientId,
          clinicDayId: currentDay.id,
          date: currentDay.workingDate,
          time: timeStr,
          visitType: 'Visit & Consultation',
          operationalStatus: 'AWAITING_DOCTOR',
          caseStateSnapshot: 'Awaiting Doctor',
          protectionState: 'OPEN',
          operationalContext: 'Arrival recorded — waiting for Doctor',
          arrivalCondition,
          currentComplaint: params.currentComplaint?.trim() || 'Consultation request',
          investigations: [],
          preliminaryDiagnosis: '',
          finalDiagnosis: '',
          treatmentAdvice: '',
          prescription: emptyPrescription,
          followUp: defaultFollowUp,
          createdByUid: actorUid,
        })
        .returning();

      await tx
        .update(cases)
        .set({ activeVisitId: visitId })
        .where(eq(cases.id, targetCaseId));

      await tx
        .update(clinicDays)
        .set({ counter: currentDay.counter + 1 })
        .where(eq(clinicDays.id, currentDay.id));

      return mapVisitRow(inserted[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function updateEncounterInDb(
  visitId: string,
  updates: {
    currentComplaint?: string;
    vitals?: VitalSigns;
    examinationNotes?: string;
    investigations?: InvestigationItem[];
    preliminaryDiagnosis?: string;
    finalDiagnosis?: string;
    treatmentAdvice?: string;
    prescription?: Prescription;
    followUp?: FollowUpDecision;
    operationalStatus?: VisitRecord['operationalStatus'];
  },
  actorRole: ActorRole
): Promise<VisitRecord> {
  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx);

      const visitRows = await tx
        .select()
        .from(visits)
        .where(eq(visits.id, visitId));
      const visit = visitRows[0];
      if (!visit) {
        throw new ClinicDomainError(404, 'Visit not found');
      }

      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      const effectiveRole = (settingsRows[0]?.actorRole as ActorRole) ?? actorRole;

      if (
        (updates.finalDiagnosis !== undefined ||
          updates.preliminaryDiagnosis !== undefined ||
          updates.investigations !== undefined ||
          updates.treatmentAdvice !== undefined ||
          updates.prescription !== undefined ||
          updates.followUp !== undefined) &&
        (actorRole !== 'Doctor' || effectiveRole !== 'Doctor')
      ) {
        throw new ClinicDomainError(
          403,
          'Clinical diagnoses, investigations, and treatment plans are Doctor authority only.'
        );
      }

      if (updates.prescription !== undefined) {
        const proposed = updates.prescription;
        const current = visit.prescription;

        if (
          current.isAuthorized &&
          JSON.stringify(proposed) !== JSON.stringify(current)
        ) {
          throw new ClinicDomainError(
            409,
            'Authorized prescription cannot be modified through encounter updates.'
          );
        }
        if (
          proposed.isAuthorized !== current.isAuthorized ||
          proposed.authorizedAt !== current.authorizedAt ||
          proposed.authorizedBy !== current.authorizedBy
        ) {
          throw new ClinicDomainError(
            403,
            'Prescription authorization cannot be changed through encounter updates.'
          );
        }
      }

      let nextCaseStateSnapshot = visit.caseStateSnapshot;
      let nextOperationalContext = visit.operationalContext;

      if (updates.operationalStatus !== undefined) {
        const validStatuses: VisitRecord['operationalStatus'][] = [
          'ARRIVED',
          'AWAITING_DOCTOR',
          'WITH_DOCTOR',
          'EXITED',
          'COMPLETED',
        ];
        if (!validStatuses.includes(updates.operationalStatus)) {
          throw new ClinicDomainError(400, 'Invalid visit operational status');
        }
        if (updates.operationalStatus === 'WITH_DOCTOR') {
          nextCaseStateSnapshot = 'With Doctor';
          nextOperationalContext = 'Doctor encounter in progress';
          await tx
            .update(cases)
            .set({ state: 'With Doctor' })
            .where(eq(cases.id, visit.caseId));
        } else if (updates.operationalStatus === 'EXITED') {
          nextCaseStateSnapshot = 'Exited — Follow-up Pending';
          nextOperationalContext = 'Visit exited — follow-up continuity pending';
          await tx
            .update(cases)
            .set({ state: 'Exited — Follow-up Pending' })
            .where(eq(cases.id, visit.caseId));
        }
      }

      const updated = await tx
        .update(visits)
        .set({
          ...(updates.currentComplaint !== undefined
            ? { currentComplaint: updates.currentComplaint }
            : {}),
          ...(updates.vitals !== undefined ? { vitals: updates.vitals } : {}),
          ...(updates.examinationNotes !== undefined
            ? { examinationNotes: updates.examinationNotes }
            : {}),
          ...(updates.investigations !== undefined
            ? { investigations: updates.investigations }
            : {}),
          ...(updates.preliminaryDiagnosis !== undefined
            ? { preliminaryDiagnosis: updates.preliminaryDiagnosis }
            : {}),
          ...(updates.finalDiagnosis !== undefined
            ? { finalDiagnosis: updates.finalDiagnosis }
            : {}),
          ...(updates.treatmentAdvice !== undefined
            ? { treatmentAdvice: updates.treatmentAdvice }
            : {}),
          ...(updates.prescription !== undefined
            ? { prescription: updates.prescription }
            : {}),
          ...(updates.followUp !== undefined ? { followUp: updates.followUp } : {}),
          ...(updates.operationalStatus !== undefined
            ? {
                operationalStatus: updates.operationalStatus,
                caseStateSnapshot: nextCaseStateSnapshot,
                operationalContext: nextOperationalContext,
              }
            : {}),
        })
        .where(eq(visits.id, visitId))
        .returning();

      return mapVisitRow(updated[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function authorizePrescriptionInDb(
  visitId: string,
  actorRole: ActorRole
): Promise<Prescription> {
  if (actorRole !== 'Doctor') {
    throw new ClinicDomainError(
      403,
      'Authorizing prescriptions is strictly reserved for the Doctor.'
    );
  }

  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx);
      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      if (settingsRows[0]?.actorRole !== 'Doctor') {
        throw new ClinicDomainError(
          403,
          'Authorizing prescriptions is strictly reserved for the Doctor.'
        );
      }
      const visitRows = await tx
        .select()
        .from(visits)
        .where(eq(visits.id, visitId));
      const visit = visitRows[0];
      if (!visit) {
        throw new ClinicDomainError(404, 'Visit not found');
      }

      const nextPrescription: Prescription = {
        ...visit.prescription,
        isAuthorized: true,
        authorizedAt: new Date().toISOString(),
        authorizedBy: 'Dr. Anas, MD (Attending Physician)',
      };

      await tx
        .update(visits)
        .set({ prescription: nextPrescription })
        .where(eq(visits.id, visitId));

      return nextPrescription;
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function recordVisitExitInDb(
  visitId: string,
  actorRole: ActorRole
): Promise<VisitRecord> {
  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx);
      const visitRows = await tx
        .select()
        .from(visits)
        .where(eq(visits.id, visitId));
      const visit = visitRows[0];
      if (!visit) {
        throw new ClinicDomainError(404, 'Visit not found');
      }

      const caseRows = await tx
        .select()
        .from(cases)
        .where(eq(cases.id, visit.caseId));
      const caseRow = caseRows[0];

      let nextCaseStateSnapshot = visit.caseStateSnapshot;
      if (caseRow && caseRow.state !== 'Completed') {
        nextCaseStateSnapshot = 'Exited — Follow-up Pending';
        await tx
          .update(cases)
          .set({ state: 'Exited — Follow-up Pending' })
          .where(eq(cases.id, visit.caseId));
      }

      const updated = await tx
        .update(visits)
        .set({
          operationalStatus: 'EXITED',
          protectionState: 'PROTECTED',
          exitRecordedAt: new Date().toISOString(),
          exitRecordedBy: actorRole,
          caseStateSnapshot: nextCaseStateSnapshot,
        })
        .where(eq(visits.id, visitId))
        .returning();

      return mapVisitRow(updated[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function completeCaseInDb(
  caseId: string,
  actorRole: ActorRole
): Promise<CaseRecord> {
  if (actorRole !== 'Doctor') {
    throw new ClinicDomainError(
      403,
      'Case completion is strictly reserved for the Doctor.'
    );
  }

  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx);
      const caseRows = await tx
        .select()
        .from(cases)
        .where(eq(cases.id, caseId));
      if (caseRows.length === 0) {
        throw new ClinicDomainError(404, 'Case not found');
      }

      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      if (settingsRows[0]?.actorRole !== 'Doctor') {
        throw new ClinicDomainError(
          403,
          'Case completion is strictly reserved for the Doctor.'
        );
      }
      const currentDayId = settingsRows[0]?.currentClinicDayId ?? INITIAL_CLINIC_DAY.id;
      const dayRows = await tx
        .select()
        .from(clinicDays)
        .where(eq(clinicDays.id, currentDayId));
      const currentDay = dayRows[0] ?? INITIAL_CLINIC_DAY;

      const updated = await tx
        .update(cases)
        .set({
          state: 'Completed',
          completedClinicDayId: currentDay.id,
          completedDate: currentDay.workingDate,
          completedBy: 'Doctor',
        })
        .where(eq(cases.id, caseId))
        .returning();

      return mapCaseRow(updated[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function closeClinicDayInDb(
  actorRole: ActorRole
): Promise<ClinicDayRecord> {
  if (actorRole !== 'Doctor') {
    throw new ClinicDomainError(
      403,
      'Closing the Clinic Day is strictly reserved for the Doctor.'
    );
  }

  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx);
      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      if (settingsRows[0]?.actorRole !== 'Doctor') {
        throw new ClinicDomainError(
          403,
          'Closing the Clinic Day is strictly reserved for the Doctor.'
        );
      }
      const currentDayId = settingsRows[0]?.currentClinicDayId ?? INITIAL_CLINIC_DAY.id;

      const updated = await tx
        .update(clinicDays)
        .set({
          status: 'CLOSED',
          lifecycle: 'CONCLUDED',
          closedAt: new Date().toISOString(),
          closedBy: 'Doctor',
        })
        .where(eq(clinicDays.id, currentDayId))
        .returning();

      if (updated.length === 0) {
        throw new ClinicDomainError(404, 'Clinic day not found');
      }

      await tx
        .update(visits)
        .set({ protectionState: 'PROTECTED' })
        .where(eq(visits.clinicDayId, currentDayId));

      return mapClinicDayRow(updated[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function openNewClinicDayInDb(
  actorRole: ActorRole,
  actorUid: string
): Promise<ClinicDayRecord> {
  if (actorRole !== 'Doctor') {
    throw new ClinicDomainError(
      403,
      'Opening a Clinic Day is strictly reserved for the Doctor.'
    );
  }

  try {
    return await db.transaction(async (tx) => {
      await ensureSeeded(tx, actorUid);
      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      if (settingsRows[0]?.actorRole !== 'Doctor') {
        throw new ClinicDomainError(
          403,
          'Opening a Clinic Day is strictly reserved for the Doctor.'
        );
      }
      const todayStr = new Date().toISOString().split('T')[0];
      const newId = `CD-${todayStr}-${Date.now().toString().slice(-4)}`;

      const inserted = await tx
        .insert(clinicDays)
        .values({
          id: newId,
          workingDate: todayStr,
          status: 'OPEN',
          lifecycle: 'WORKING',
          counter: 0,
          openedAt: new Date().toISOString(),
          createdByUid: actorUid,
        })
        .returning();

      await tx
        .update(clinicSettings)
        .set({ currentClinicDayId: newId, updatedAt: new Date() })
        .where(eq(clinicSettings.id, 'default'));

      return mapClinicDayRow(inserted[0]);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

export async function setActorRoleInDb(role: ActorRole): Promise<void> {
  if (role !== 'Doctor' && role !== 'Nurse') {
    throw new ClinicDomainError(400, 'Invalid actor role');
  }
  try {
    await db.transaction(async (tx) => {
      await ensureSeeded(tx);
      await tx
        .update(clinicSettings)
        .set({ actorRole: role, updatedAt: new Date() })
        .where(eq(clinicSettings.id, 'default'));
    });
  } catch (error) {
    handleDbError(error);
  }
}

export async function setOperatingModeInDb(mode: OperatingMode): Promise<void> {
  if (mode !== 'DOCTOR_ONLY' && mode !== 'DOCTOR_NURSE') {
    throw new ClinicDomainError(400, 'Invalid operating mode');
  }
  try {
    await db.transaction(async (tx) => {
      await ensureSeeded(tx);
      const settingsRows = await tx
        .select()
        .from(clinicSettings)
        .where(eq(clinicSettings.id, 'default'));
      if (settingsRows[0]?.actorRole !== 'Doctor') {
        throw new ClinicDomainError(
          403,
          'Changing operating mode is reserved for the Doctor.'
        );
      }
      await tx
        .update(clinicSettings)
        .set({ operatingMode: mode, updatedAt: new Date() })
        .where(eq(clinicSettings.id, 'default'));
    });
  } catch (error) {
    handleDbError(error);
  }
}

export async function resetToSeedInDb(actorUid: string): Promise<ClinicState> {
  try {
    return await db.transaction(async (tx) => {
      await tx.delete(visits);
      await tx.delete(cases);
      await tx.delete(patients);
      await tx.delete(clinicDays);
      await tx.delete(clinicSettings);
      return await readFullState(tx, actorUid);
    });
  } catch (error) {
    return handleDbError(error);
  }
}

