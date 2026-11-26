import { relations } from 'drizzle-orm';
import { integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import type {
  FollowUpDecision,
  InvestigationItem,
  PastHistory,
  Prescription,
  VitalSigns,
} from '../domain/types.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('Doctor'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clinicSettings = pgTable('clinic_settings', {
  id: text('id').primaryKey(),
  currentClinicDayId: text('current_clinic_day_id').notNull(),
  nextCpnNumber: integer('next_cpn_number').notNull().default(1004),
  actorRole: text('actor_role').notNull().default('Doctor'),
  operatingMode: text('operating_mode').notNull().default('DOCTOR_NURSE'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const clinicDays = pgTable('clinic_days', {
  id: text('id').primaryKey(),
  workingDate: text('working_date').notNull(),
  status: text('status').notNull().default('OPEN'),
  lifecycle: text('lifecycle').notNull().default('WORKING'),
  counter: integer('counter').notNull().default(0),
  openedAt: text('opened_at').notNull(),
  closedAt: text('closed_at'),
  closedBy: text('closed_by'),
  createdByUid: text('created_by_uid').references(() => users.uid),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const patients = pgTable('patients', {
  patientId: text('patient_id').primaryKey(),
  clinicPatientNumber: text('clinic_patient_number').notNull().unique(),
  name: text('name').notNull(),
  dateOfBirth: text('date_of_birth').notNull(),
  profession: text('profession').notNull().default('General'),
  phone: text('phone').notNull(),
  gender: text('gender').notNull().default('Male'),
  pastHistory: jsonb('past_history').$type<PastHistory>().notNull(),
  registeredAt: text('registered_at').notNull(),
  createdByUid: text('created_by_uid').references(() => users.uid),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cases = pgTable('cases', {
  id: text('id').primaryKey(),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.patientId, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  state: text('state').notNull(),
  openedClinicDayId: text('opened_clinic_day_id')
    .notNull()
    .references(() => clinicDays.id),
  openedDate: text('opened_date').notNull(),
  completedClinicDayId: text('completed_clinic_day_id'),
  completedDate: text('completed_date'),
  completedBy: text('completed_by'),
  activeVisitId: text('active_visit_id'),
  createdByUid: text('created_by_uid').references(() => users.uid),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const visits = pgTable('visits', {
  id: text('id').primaryKey(),
  caseId: text('case_id')
    .notNull()
    .references(() => cases.id, { onDelete: 'cascade' }),
  patientId: text('patient_id')
    .notNull()
    .references(() => patients.patientId, { onDelete: 'cascade' }),
  clinicDayId: text('clinic_day_id')
    .notNull()
    .references(() => clinicDays.id),
  date: text('date').notNull(),
  time: text('time').notNull(),
  visitType: text('visit_type').notNull().default('Visit & Consultation'),
  operationalStatus: text('operational_status').notNull(),
  caseStateSnapshot: text('case_state_snapshot').notNull(),
  protectionState: text('protection_state').notNull().default('OPEN'),
  arrivalCondition: text('arrival_condition').notNull(),
  operationalContext: text('operational_context').notNull(),
  currentComplaint: text('current_complaint').notNull(),
  vitals: jsonb('vitals').$type<VitalSigns | null>(),
  examinationNotes: text('examination_notes'),
  investigations: jsonb('investigations').$type<InvestigationItem[]>().notNull(),
  preliminaryDiagnosis: text('preliminary_diagnosis').notNull().default(''),
  finalDiagnosis: text('final_diagnosis').notNull().default(''),
  treatmentAdvice: text('treatment_advice').notNull().default(''),
  prescription: jsonb('prescription').$type<Prescription>().notNull(),
  followUp: jsonb('follow_up').$type<FollowUpDecision>().notNull(),
  exitRecordedAt: text('exit_recorded_at'),
  exitRecordedBy: text('exit_recorded_by'),
  createdByUid: text('created_by_uid').references(() => users.uid),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  patients: many(patients),
  cases: many(cases),
  visits: many(visits),
  clinicDays: many(clinicDays),
}));

export const clinicDaysRelations = relations(clinicDays, ({ one, many }) => ({
  creator: one(users, {
    fields: [clinicDays.createdByUid],
    references: [users.uid],
  }),
  cases: many(cases),
  visits: many(visits),
}));

export const patientsRelations = relations(patients, ({ one, many }) => ({
  creator: one(users, {
    fields: [patients.createdByUid],
    references: [users.uid],
  }),
  cases: many(cases),
  visits: many(visits),
}));

export const casesRelations = relations(cases, ({ one, many }) => ({
  patient: one(patients, {
    fields: [cases.patientId],
    references: [patients.patientId],
  }),
  openedDay: one(clinicDays, {
    fields: [cases.openedClinicDayId],
    references: [clinicDays.id],
  }),
  creator: one(users, {
    fields: [cases.createdByUid],
    references: [users.uid],
  }),
  visits: many(visits),
}));

export const visitsRelations = relations(visits, ({ one }) => ({
  patient: one(patients, {
    fields: [visits.patientId],
    references: [patients.patientId],
  }),
  caseRecord: one(cases, {
    fields: [visits.caseId],
    references: [cases.id],
  }),
  clinicDay: one(clinicDays, {
    fields: [visits.clinicDayId],
    references: [clinicDays.id],
  }),
  creator: one(users, {
    fields: [visits.createdByUid],
    references: [users.uid],
  }),
}));

