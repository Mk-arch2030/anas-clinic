import { SessionCoordinator, type SessionView } from './session-coordinator';
import { ApiFailure, type FailureKind, type ServerClinicDay, type NurseDelegation, type NurseCapability, type StaffNurse, type StaffNurses, type CreatedNurse, type WebApi } from './web-api-client';
import type { Registration } from './basic-patient';
import type { RegistrationJournal } from './registration-uncertainty';

export interface PatientNotice { readonly operation: 'retrieve' | 'register'; readonly kind: FailureKind }
export interface ConnectedView { readonly session: SessionView; readonly notice: PatientNotice | null }

// Presentation state only. No clinicStore, remembered role or persisted patient cache.
export class ConnectedPatientSession {
  private readonly coordinator: SessionCoordinator;
  private readonly listeners = new Set<() => void>();
  private notice: PatientNotice | null = null;
  private actor: string | null = null;
  private value: ConnectedView;
  private unsubscribe: () => void;
  private day: ServerClinicDay | null = null;
  private dayFor: string | null = null;
  private dayFailure: string | null = null;
  private grants: NurseDelegation | null = null;
  private grantFailure: string | null = null;
  private grantsFor: string | null = null;
  private grantsLoading = false;
  private grantsNote: string | null = null;
  private readonly api: WebApi;
  constructor(api: WebApi, journal?: RegistrationJournal) {
    this.api = api;
    this.coordinator = new SessionCoordinator(api, journal);
    this.value = Object.freeze({ session: this.coordinator.getSnapshot(), notice: null });
    this.unsubscribe = this.coordinator.subscribe(() => this.publish());
  }
  private publish() {
    const session = this.coordinator.getSnapshot();
    const actor = session.session?.actorIdentityReference ?? null;
    if (session.state === 'unauthenticated' || session.state === 'unavailable' ||
        (actor && this.actor && actor !== this.actor)) this.notice = null;
    if (actor || session.state === 'unauthenticated' || session.state === 'unavailable') this.actor = actor;
    if (this.dayFor !== null && this.dayFor !== actor) { this.day = null; this.dayFor = null; this.dayFailure = null; }
    // Grants belong to the actor that loaded them; a session refresh (actor briefly null) must not erase them silently.
    if (this.grantsFor !== null && actor !== null && this.grantsFor !== actor) { this.grantsNote = 'actor-changed'; this.grants = null; this.grantFailure = null; this.grantsFor = null; }
    if (this.grantsFor !== null && (session.state === 'unauthenticated' || session.state === 'unavailable')) { this.grantsNote = 'session-' + session.state; this.grants = null; this.grantFailure = null; this.grantsFor = null; }
    this.value = Object.freeze({ session, notice: this.notice });
    this.listeners.forEach(listener => listener());
  }
  // Clinic Day is Doctor-only on the server; a Nurse session never loads or changes it.
  // Lazy: the first Clinic Day read from a Doctor session loads it. Other sessions and unrelated flows make no request.
  getClinicDay = () => {
    const v = this.coordinator.getSnapshot();
    if (v.state === 'authenticated' && v.session?.role === 'Doctor' && this.dayFor === null && this.api.clinicDay) void this.loadDay(v.session.actorIdentityReference);
    return this.day;
  };
  getClinicDayFailure = () => this.dayFailure;
  // Nurse grants: Doctor-only, explicit, one capability at a time. The model never grants anything by itself.
  // Lazy like the Clinic Day: a Doctor session that reads the grants while they are not loaded starts the load itself, once.
  getNurseGrants = () => {
    const v = this.coordinator.getSnapshot();
    if (v.state === 'authenticated' && v.session?.role === 'Doctor' && this.grants === null && this.grantFailure === null && !this.grantsLoading && this.api.nurseDelegation) void this.fetchGrants(v.session.actorIdentityReference);
    return this.grants;
  };
  getNurseGrantFailure = () => this.grantFailure;
  getNurseGrantNote = () => {
    if (this.grantsLoading) return 'loading';
    const v = this.coordinator.getSnapshot();
    if (!(v.state === 'authenticated' && v.session?.role === 'Doctor')) return 'waiting-session:' + v.state;
    // A note from an earlier lost session must not describe a fresh authenticated one.
    if (this.grantsNote && this.grantsNote.startsWith('session-')) return 'new-session-not-loaded-yet';
    return this.grantsNote ?? 'not-started';
  };
  private async fetchGrants(actor: string) {
    if (this.grantsLoading) return;
    this.grantsLoading = true;
    try {
      const loaded = await this.api.nurseDelegation!();
      if (this.coordinator.getSnapshot().session?.actorIdentityReference === actor) { this.grants = loaded; this.grantFailure = null; this.grantsFor = actor; this.grantsNote = 'loaded'; }
      else this.grantsNote = 'reply-dropped-during-session-check';
    } catch (e) {
      this.grants = null; this.grantFailure = e instanceof ApiFailure ? e.kind : 'unavailable'; this.grantsFor = actor; this.grantsNote = 'request-failed';
    } finally { this.grantsLoading = false; }
    this.publish();
  }
  // Stage A1: read-only view of the Nurse account. Nothing is cached, the Doctor session is required, failures keep only their kind.
  async loadStaffNurse(): Promise<StaffNurse> {
    this.doctor(); if (!this.api.staffNurse) throw new Error('Not connected.');
    return this.api.staffNurse();
  }
  // Stage B1: every Nurse of this Doctor (read only).
  async loadStaffNurses(): Promise<StaffNurses> {
    this.doctor(); if (!this.api.staffNurses) throw new Error('Not connected.');
    return this.api.staffNurses();
  }
  // Stage A2: one explicit Doctor action. The server reply is the only state we show; a failure never pretends the change happened.
  async setNurseSignIn(enabled: boolean): Promise<StaffNurse> {
    const session = this.doctor(); if (!this.api.setNurseSignIn) throw new Error('Not connected.');
    try { return await this.api.setNurseSignIn(enabled, session.csrf); }
    catch (e) { throw new Error('The change was not applied. Reload the Nurse account and try again.'); }
  }
  // Stage B2: per-Nurse sign-in switch and permissions. Nothing is cached here; the server reply is what the screen shows.
  // Stage B3: add a Nurse. The one-time password is returned to the caller and never kept in the model.
  async createNurse(loginLabel: string): Promise<CreatedNurse> {
    const session = this.doctor(); if (!this.api.createNurse) throw new Error('Not connected.');
    try { return await this.api.createNurse(loginLabel, session.csrf); }
    catch (e) { throw new Error(e instanceof ApiFailure && e.kind === 'conflict' ? 'conflict' : 'The Nurse was not added.'); }
  }
  async setNurseSignInFor(nurseId: string, enabled: boolean): Promise<StaffNurse> {
    const session = this.doctor(); if (!this.api.setNurseSignInFor) throw new Error('Not connected.');
    try { return await this.api.setNurseSignInFor(nurseId, enabled, session.csrf); }
    catch (e) { throw new Error('The change was not applied. Reload the Nurse account and try again.'); }
  }
  async loadGrantsFor(nurseId: string): Promise<NurseDelegation> {
    this.doctor(); if (!this.api.nurseDelegationFor) throw new Error('Not connected.');
    return this.api.nurseDelegationFor(nurseId);
  }
  async changeGrantFor(nurseId: string, action: 'grant' | 'revoke', capability: NurseCapability, expectedVersion: number): Promise<NurseDelegation> {
    const session = this.doctor(); if (!this.api.changeNurseGrantFor) throw new Error('Nurse grants are not available.');
    try { return await this.api.changeNurseGrantFor(nurseId, action, capability, expectedVersion, session.csrf); }
    catch (e) { throw new Error('The change was not applied. Reload the grants and try again.'); }
  }
  async loadNurseGrants() {
    const session = this.doctor(); if (!this.api.nurseDelegation) throw new Error('Not connected.');
    this.grantFailure = null;
    await this.fetchGrants(session.actorIdentityReference);
  }
  async changeGrant(action: 'grant' | 'revoke', capability: NurseCapability) {
    const session = this.doctor(); const current = this.grants;
    if (!current || current.mode !== 'LIMITED' || !this.api.changeNurseGrant) throw new Error('Nurse grants are not available.');
    try { this.grants = await this.api.changeNurseGrant(action, capability, current.version, session.csrf); this.grantFailure = null; }
    catch (e) { this.grantFailure = e instanceof ApiFailure ? e.kind : 'unavailable'; this.publish(); throw new Error('The change was not applied. Reload the grants and try again.'); }
    this.publish();
  }
  private async loadDay(actor: string) {
    this.dayFor = actor;
    try { this.day = (await this.api.clinicDay!()) ?? null; this.dayFailure = null; }
    catch (e) { this.day = null; this.dayFailure = e instanceof ApiFailure ? e.kind : 'unavailable'; }
    if (this.dayFor === actor) this.publish();
  }
  private doctor() {
    const view = this.coordinator.getSnapshot();
    if (view.state !== 'authenticated' || view.session?.role !== 'Doctor' || view.busy || view.mutationsBlocked) throw new Error('Clinic Day can only be changed by the Doctor.');
    return view.session;
  }
  private async changeDay(work: (csrf: string) => Promise<ServerClinicDay | null>) {
    const session = this.doctor();
    try { this.day = await work(session.csrf); this.dayFailure = null; }
    catch (e) {
      const kind = e instanceof ApiFailure ? e.kind : 'unavailable';
      this.dayFailure = kind; this.publish();
      if (e instanceof ApiFailure && e.unendedVisits) throw new Error(`The day cannot be closed: ${e.unendedVisits} visit(s) are not ended. Record each patient exit first. / لا يمكن قفل اليوم: ${e.unendedVisits} زيارة لم تنتهِ بعد. سجّل خروج كل مريض أولًا.`);
      throw new Error(kind === 'conflict' || (e instanceof ApiFailure && e.status === 409) ? 'The Clinic Day state changed. Refresh and try again.' : 'The Clinic Day change was not applied.');
    }
    this.publish();
  }
  async openDay(workingDate: string) { if (!this.api.openClinicDay) throw new Error('Not connected.'); await this.changeDay(csrf => this.api.openClinicDay!(workingDate, csrf)); }
  async closeDay() {
    const day = this.day; if (!day || day.status !== 'OPEN' || !this.api.closeClinicDay) throw new Error('No open Clinic Day.');
    await this.changeDay(csrf => this.api.closeClinicDay!(day.id, csrf));
  }
  getSnapshot = () => this.value;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  refresh = () => this.coordinator.refresh();
  async login(label: string, password: string) { this.notice = null; this.publish(); await this.coordinator.login(label, password); }
  async logout() { this.notice = null; this.publish(); await this.coordinator.logout(); }
  private allowed(operation: 'retrieve' | 'register') {
    const view = this.coordinator.getSnapshot();
    if (view.busy || view.state !== 'authenticated' || !view.session) return false;
    if (view.session.role !== 'Doctor') {
      this.notice = { operation, kind: 'forbidden' }; this.publish(); return false;
    }
    if (operation === 'register' && (view.mutationsBlocked || view.registrationUnconfirmed)) return false;
    this.notice = null; this.publish(); return true;
  }
  async search(mode: 'cpn' | 'name', value: string) {
    if (!this.allowed('retrieve')) return;
    await this.coordinator.search(mode,value);
    const failure = this.coordinator.getSnapshot().failure;
    if (failure) { this.notice = { operation:'retrieve',kind:failure }; this.publish(); }
  }
  async retrieve(id: string, full = false) {
    if (!this.allowed('retrieve')) return;
    await this.coordinator.retrieve(id, full);
    const failure = this.coordinator.getSnapshot().failure;
    if (failure) { this.notice = { operation: 'retrieve', kind: failure }; this.publish(); }
  }
  async register(input: Registration) {
    if (!this.allowed('register')) return null;
    await this.coordinator.register(input);
    const failure = this.coordinator.getSnapshot().failure;
    if (failure) { this.notice = { operation: 'register', kind: failure }; this.publish(); }
    return failure ? null : this.coordinator.getSnapshot().patient;
  }
  dispose() { this.unsubscribe(); this.coordinator.dispose(); this.listeners.clear(); }
}
