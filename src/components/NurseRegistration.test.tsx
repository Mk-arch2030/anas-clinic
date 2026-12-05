import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { NurseWorkSurface } from './NurseWorkSurface';
import { TEST_ORIGIN } from '../integration/web-api-client';
const dom = new JSDOM('<div id="root"></div>', { url: TEST_ORIGIN });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import('react-dom/client');
const U = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
const view = { state: 'authenticated', session: { actorIdentityReference: U(9), role: 'Nurse', lifecycle: 'ACTIVE', csrf: 'A'.repeat(43) },
  patient: null, searchResults: [], searchHasMore: false, busy: false, failure: null, mutationsBlocked: false, logoutUnconfirmed: false, registrationUnconfirmed: false } as any;
const btn = (t: string | RegExp) => [...document.querySelectorAll('button')].find(b => typeof t === 'string' ? b.textContent === t : t.test(b.textContent!));
const text = () => document.body.textContent!;
const inputByLabel = (l: string) => [...document.querySelectorAll('label')].find(x => x.textContent!.startsWith(l))!.querySelector('input,select,textarea')!;
const typeIn = async (el: Element, v: string) => {
  const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v); el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
};
// Fake of the routes the counter reads plus the one route C3 adds. Every POST body is recorded so the test can check what actually left the screen.
function server(capabilities: string[], { dayOpen = true, refuseRegistration = false } = {}) {
  const posts: { url: string; body: any }[] = [];
  const f = async (url: any, o?: any) => {
    const u = String(url);
    if (o?.method === 'POST') {
      const body = JSON.parse(String(o.body)); posts.push({ url: u, body });
      if (u === '/patients') {
        // Stage C3b: the server refuses a Nurse registration with no open Clinic Day, and never writes the patient.
        if (refuseRegistration) return json({ error: 'Invalid request' }, 409);
        if (Object.keys(body).length !== 5) return json({ error: 'invalid' }, 400);
        return json({ patient_id: U(1), clinic_patient_number: 'CPN-1001', name: body.name, date_of_birth: body.dateOfBirth, profession: body.profession, phone: body.phone, gender: body.gender, age: 40 }, 201);
      }
      return json({ error: 'x' }, 404);
    }
    if (u === '/me/capabilities') return json({ role: 'Nurse', capabilities });
    if (u === '/operational/arrivals/pending') return dayOpen ? json({ arrivals: [] }) : json({ error: 'x' }, 409);
    if (u === '/visits/exitable') return dayOpen ? json({ visits: [] }) : json({ error: 'x' }, 409);
    if (u === '/operational/counter') return dayOpen ? json({ dayOpen: true, inExam: [], doneToday: 0 }) : json({ error: 'x' }, 409);
    return json({ error: 'x' }, 404);
  };
  return { f, posts };
}
async function mount(capabilities: string[], options?: { dayOpen?: boolean; refuseRegistration?: boolean }) {
  const s = server(capabilities, options); const previous = globalThis.fetch; globalThis.fetch = s.f as any;
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<NurseWorkSurface view={view} onSignOut={() => {}} language="en" />));
  await act(async () => {});
  return { ...s, close: async () => { await act(async () => root.unmount()); globalThis.fetch = previous; } };
}
test('DOM only: the registration entry appears only with the PATIENT_REGISTER grant, and it sends basic data only', async () => {
  const without = await mount(['OPERATIONAL_VIEW', 'ARRIVAL', 'PATIENT_DATA_RECORDING']);
  try { assert.equal(btn('Register a new patient'), undefined); assert.ok(!text().includes('Register a new patient')); }
  finally { await without.close(); }
  const h = await mount(['OPERATIONAL_VIEW', 'PATIENT_REGISTER']);
  try {
    assert.ok(btn('Register a new patient'));
    await act(async () => btn('Register a new patient')!.click());
    assert.ok(text().includes('Basic data only; the Doctor completes the past history.'));
    await typeIn(inputByLabel('Name'), 'Real Patient');
    await typeIn(inputByLabel('Phone'), '01000000000');
    await typeIn(inputByLabel('Date of birth'), '1985-04-12');
    await typeIn(inputByLabel('Profession'), 'Teacher');
    const submit = [...document.querySelectorAll('button')].find(b => b.textContent === 'Register the patient') as HTMLButtonElement;
    assert.equal(submit.disabled, false);
    await act(async () => submit.click());
    assert.equal(h.posts.length, 1);
    assert.equal(h.posts[0].url, '/patients');
    assert.deepEqual(Object.keys(h.posts[0].body).sort(), ['dateOfBirth', 'gender', 'name', 'phone', 'profession']);
    assert.equal(h.posts[0].body.pastHistory, undefined);
    assert.ok(text().includes('Registered · CPN-1001'));
    // The arrival is a separate step: selecting the patient opens the counter sheet, nothing is recorded yet.
    await act(async () => btn('Select the patient (arrival is a separate step)')!.click());
    assert.ok(text().includes('Real Patient'));
    assert.equal(h.posts.length, 1);
  } finally { await h.close(); }
});

test('DOM only: with no open clinic day the counter says so before he types, and a refusal keeps every field', async () => {
  // Day already closed: the state is stated up front and the entry cannot be opened.
  const closed = await mount(['OPERATIONAL_VIEW', 'PATIENT_REGISTER'], { dayOpen: false });
  try {
    assert.ok(text().includes('Registering a new patient needs an open clinic day'));
    const b = btn('Register a new patient') as HTMLButtonElement;
    assert.ok(b); assert.equal(b.disabled, true);
    assert.equal(closed.posts.length, 0);
  } finally { await closed.close(); }
  // Day open when the sheet opened, closed by the time he saved: the refusal keeps what he typed.
  const h = await mount(['OPERATIONAL_VIEW', 'PATIENT_REGISTER'], { refuseRegistration: true });
  try {
    await act(async () => btn('Register a new patient')!.click());
    await typeIn(inputByLabel('Name'), 'Real Patient');
    await typeIn(inputByLabel('Phone'), '01000000000');
    await typeIn(inputByLabel('Date of birth'), '1985-04-12');
    await typeIn(inputByLabel('Profession'), 'Teacher');
    const submit = [...document.querySelectorAll('button')].find(b => b.textContent === 'Register the patient') as HTMLButtonElement;
    await act(async () => submit.click());
    assert.equal(h.posts.length, 1);
    assert.ok(text().includes('No clinic day is open, so the registration was refused'));
    assert.equal((inputByLabel('Name') as HTMLInputElement).value, 'Real Patient');
    assert.equal((inputByLabel('Phone') as HTMLInputElement).value, '01000000000');
    assert.equal((inputByLabel('Profession') as HTMLInputElement).value, 'Teacher');
    assert.equal((inputByLabel('Date of birth') as HTMLInputElement).value, '1985-04-12');
  } finally { await h.close(); }
});
