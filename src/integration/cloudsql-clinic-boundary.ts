import type {
  ActorRole,
  CaseRecord,
  ClinicDayRecord,
  OperatingMode,
  PatientRecord,
  Prescription,
  VisitRecord,
} from '../domain/types';
import type { ClinicState } from '../services/clinicStore';
import type { Registration } from './basic-patient';
import type { ClinicBoundary, ClinicPatient } from './clinic-boundary';

export class CloudSqlClinicBoundary implements ClinicBoundary {
  public readonly protectedMode = false;
  private state: ClinicState;
  private listeners = new Set<() => void>();
  private syncFailure: string | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    initialState: ClinicState,
    private readonly getToken: () => Promise<string | null>
  ) {
    this.state = initialState;
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  private async apiRequest<T>(path: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown): Promise<T> {
    const token = await this.getToken();
    if (!token) {
      throw new Error('Authentication required. Please sign in again.');
    }

    const response = await fetch(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const msg =
        data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
          ? data.error
          : 'Request failed. Please try again.';
      throw new Error(msg);
    }
    return data as T;
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async refreshFromServer(): Promise<void> {
    try {
      const latest = await this.apiRequest<ClinicState>('/api/clinic-state', 'GET');
      this.state = latest;
      this.notify();
    } catch {
      // Keep current state if refresh itself fails
    }
  }

  public getState = (): ClinicState => this.state;

  public getCurrentClinicDay = (): ClinicDayRecord | null => {
    return (
      this.state.clinicDays.find((d) => d.id === this.state.currentClinicDayId) ??
      this.state.clinicDays[0] ??
      null
    );
  };

  public blocked = (): boolean => false;
  public failure = (): string | null => this.syncFailure;
  public hasMore = (): boolean => false;

  public registerPatient = async (input: Registration): Promise<ClinicPatient | null> => {
    this.syncFailure = null;
    const created = await this.enqueue(() =>
      this.apiRequest<PatientRecord>('/api/patients', 'POST', input)
    );
    await this.enqueue(() => this.refreshFromServer());
    return created;
  };

  public setActorRole = async (role: ActorRole): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest('/api/settings/actor-role', 'POST', { role });
      this.state = { ...this.state, actorRole: role };
      this.notify();
    });
  };

  public setOperatingMode = async (mode: OperatingMode): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest('/api/settings/operating-mode', 'POST', { mode });
      this.state = { ...this.state, operatingMode: mode };
      this.notify();
    });
  };

  public closeClinicDay = async (role: ActorRole): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest<ClinicDayRecord>('/api/clinic-days/close', 'POST', { actorRole: role });
      await this.refreshFromServer();
    });
  };

  public openNewClinicDay = async (role: ActorRole): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest<ClinicDayRecord>('/api/clinic-days/open', 'POST', { actorRole: role });
      await this.refreshFromServer();
    });
  };

  public recordArrivalAndVisit = async (input: unknown): Promise<VisitRecord> => {
    this.syncFailure = null;
    const created = await this.enqueue(() =>
      this.apiRequest<VisitRecord>('/api/visits/arrival', 'POST', input)
    );
    await this.enqueue(() => this.refreshFromServer());
    return created;
  };

  public recordVisitExit = async (id: string, role: ActorRole): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest<VisitRecord>(`/api/visits/${encodeURIComponent(id)}/exit`, 'POST', {
        actorRole: role,
      });
      await this.refreshFromServer();
    });
  };

  public updateEncounter = (id: string, updates: unknown, role: ActorRole): void => {
    const visit = this.state.visits.find((v) => v.id === id);
    if (!visit) throw new Error('Visit not found');

    const u = (updates ?? {}) as Partial<VisitRecord>;
    if (
      (u.finalDiagnosis !== undefined ||
        u.preliminaryDiagnosis !== undefined ||
        u.investigations !== undefined ||
        u.treatmentAdvice !== undefined ||
        u.prescription !== undefined ||
        u.followUp !== undefined) &&
      role !== 'Doctor'
    ) {
      throw new Error(
        'Clinical diagnoses, investigations, and treatment plans are Doctor authority only.'
      );
    }

    if (u.prescription !== undefined) {
      const current = visit.prescription;
      const proposed = u.prescription;
      if (current.isAuthorized && JSON.stringify(proposed) !== JSON.stringify(current)) {
        throw new Error('Authorized prescription cannot be modified through encounter updates.');
      }
      if (
        proposed.isAuthorized !== current.isAuthorized ||
        proposed.authorizedAt !== current.authorizedAt ||
        proposed.authorizedBy !== current.authorizedBy
      ) {
        throw new Error('Prescription authorization cannot be changed through encounter updates.');
      }
    }

    this.syncFailure = null;
    const nextVisit: VisitRecord = {
      ...visit,
      ...(u.currentComplaint !== undefined ? { currentComplaint: u.currentComplaint } : {}),
      ...(u.vitals !== undefined ? { vitals: u.vitals } : {}),
      ...(u.examinationNotes !== undefined ? { examinationNotes: u.examinationNotes } : {}),
      ...(u.investigations !== undefined ? { investigations: u.investigations } : {}),
      ...(u.preliminaryDiagnosis !== undefined ? { preliminaryDiagnosis: u.preliminaryDiagnosis } : {}),
      ...(u.finalDiagnosis !== undefined ? { finalDiagnosis: u.finalDiagnosis } : {}),
      ...(u.treatmentAdvice !== undefined ? { treatmentAdvice: u.treatmentAdvice } : {}),
      ...(u.prescription !== undefined ? { prescription: u.prescription } : {}),
      ...(u.followUp !== undefined ? { followUp: u.followUp } : {}),
      ...(u.operationalStatus !== undefined ? { operationalStatus: u.operationalStatus } : {}),
    };

    let nextCases = this.state.cases;
    if (u.operationalStatus === 'WITH_DOCTOR' || u.operationalStatus === 'EXITED') {
      const nextCaseState =
        u.operationalStatus === 'WITH_DOCTOR' ? 'With Doctor' : 'Exited — Follow-up Pending';
      nextVisit.caseStateSnapshot = nextCaseState;
      nextVisit.operationalContext =
        u.operationalStatus === 'WITH_DOCTOR'
          ? 'Doctor encounter in progress'
          : 'Visit exited — follow-up continuity pending';
      nextCases = this.state.cases.map((c) =>
        c.id === visit.caseId ? { ...c, state: nextCaseState } : c
      );
    }

    this.state = {
      ...this.state,
      visits: this.state.visits.map((v) => (v.id === id ? nextVisit : v)),
      cases: nextCases,
    };
    this.notify();

    void this.enqueue(async () => {
      try {
        const persisted = await this.apiRequest<VisitRecord>(
          `/api/visits/${encodeURIComponent(id)}`,
          'PATCH',
          { updates, actorRole: role }
        );
        this.state = {
          ...this.state,
          visits: this.state.visits.map((v) => (v.id === id ? persisted : v)),
        };
        this.notify();
      } catch (error) {
        this.syncFailure =
          error instanceof Error ? error.message : 'Unable to save encounter changes.';
        await this.refreshFromServer();
      }
    });
  };

  public authorizePrescription = async (id: string, role: ActorRole): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest<Prescription>(
        `/api/visits/${encodeURIComponent(id)}/authorize-rx`,
        'POST',
        { actorRole: role }
      );
      await this.refreshFromServer();
    });
  };

  public completeCase = async (id: string, role: ActorRole): Promise<void> => {
    this.syncFailure = null;
    await this.enqueue(async () => {
      await this.apiRequest<CaseRecord>(
        `/api/cases/${encodeURIComponent(id)}/complete`,
        'POST',
        { actorRole: role }
      );
      await this.refreshFromServer();
    });
  };

  public resetToSeed = async (): Promise<void> => {
    this.syncFailure = null;
    const latest = await this.enqueue(() =>
      this.apiRequest<ClinicState>('/api/reset', 'POST', {})
    );
    this.state = latest;
    this.notify();
  };
}

