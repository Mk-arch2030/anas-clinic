import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { CertifiedPrescriptionModal } from './CertifiedPrescriptionModal';
import { TEST_ORIGIN } from '../integration/web-api-client';
import type { RxView, RxAuthorized } from '../integration/workflow-api';

const dom = new JSDOM('<div id="root"></div>', { url: TEST_ORIGIN });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
const { createRoot } = await import('react-dom/client');
const U = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const PT = { patientId: U(2), clinicPatientNumber: 'CPN-1006', name: 'Ahmed Mahmoud', dateOfBirth: '1990-02-01', profession: 'Engineer', phone: '0100 123 4567', gender: 'Male' };
const V1: RxAuthorized = { exception: false, prescriptionId: U(20), version: 1, revision: 2, authorizedBy: U(5), authorizedAt: '2026-12-05T14:40:00.000Z', contentFingerprint: 'a'.repeat(64),
  content: { items: [{ medication: 'Amoxicillin', dose: '500 mg', frequency: 'every 8 hours', duration: '7 days', route: 'oral', notes: 'after food' }], redFlags: 'Stop and call if a rash appears', counseling: 'Finish the whole course', patientInstructions: 'Keep in a cool place' },
  issuance: { patient: PT, ageYears: 36 } };
const V2: RxAuthorized = { ...V1, version: 2, authorizedAt: '2026-12-05T16:05:00.000Z', contentFingerprint: 'b'.repeat(64),
  content: { items: [{ medication: 'Azithromycin', dose: '250 mg', frequency: 'once daily', duration: '3 days' }], redFlags: 'Chest pain needs review' } };
const view = (status: 'DRAFT' | 'AUTHORIZED', history: RxAuthorized[]): RxView => ({ prescriptionId: U(20), visitId: U(4), version: history.length ? history[history.length - 1].version : 1, status, revision: 1,
  content: history.length ? history[history.length - 1].content : {}, history, editPeriod: 'OPEN', exception: false });
async function render(rx: RxView | null, versionNumber: number) {
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<CertifiedPrescriptionModal open onClose={() => undefined} rx={rx} versionNumber={versionNumber} language="en" />));
  await act(async () => {});
  return { text: document.body.textContent ?? '', close: async () => { await act(async () => root.unmount()); } };
}
const FORBIDDEN = /signature|licen[cs]e|credential|attending physician|توقيع|ترخيص|مؤهل|بيانات الاعتماد/i;

test('a draft cannot open the certified sheet, and neither can a version that is not an authorized one', async () => {
  const draft = await render(view('DRAFT', []), 1);
  assert.equal(draft.text, '', 'nothing is rendered for a draft');
  assert.equal(document.querySelector('#printable-prescription'), null);
  await draft.close();
  const missing = await render(view('AUTHORIZED', [V1]), 9);
  assert.equal(missing.text, '', 'a version number with no authorized record renders nothing');
  await missing.close();
});

test('the sheet prints the stored authorized content, its own fingerprint and the authorization record, and carries no signature or credentials', async () => {
  const h = await render(view('AUTHORIZED', [V1]), 1);
  try {
    assert.ok(document.querySelector('#printable-prescription'), 'the printable sheet is rendered');
    for (const value of ['Amoxicillin', '500 mg', 'every 8 hours', '7 days', 'oral', 'after food', 'Stop and call if a rash appears', 'Finish the whole course', 'Keep in a cool place', 'CPN-1006', 'Ahmed Mahmoud', '1990-02-01', '36'])
      assert.ok(h.text.includes(value), 'missing from the sheet: ' + value);
    assert.ok(h.text.includes('Pharmacist instructions'), 'the item note is labelled for the pharmacist');
    assert.ok(h.text.includes('Red-flag warnings'));
    assert.ok(h.text.includes('a'.repeat(64)), 'the full content fingerprint of that version is printed');
    assert.ok(h.text.includes('Dr. Anas') && h.text.includes('Doctor'), 'the physician and the role are printed');
    assert.ok(!FORBIDDEN.test(h.text), 'no signature, licence or credential wording anywhere: ' + FORBIDDEN.exec(h.text));
  } finally { await h.close(); }
});

test('a superseded version prints its own content and its own fingerprint, never the newest one', async () => {
  const h = await render(view('AUTHORIZED', [V1, V2]), 1);
  try {
    assert.ok(h.text.includes('Amoxicillin') && h.text.includes('a'.repeat(64)));
    assert.ok(!h.text.includes('Azithromycin'), 'the newer version is not mixed in');
    assert.ok(!h.text.includes('b'.repeat(64)), 'the newer fingerprint is not printed');
    assert.ok(!h.text.includes('Chest pain needs review'));
  } finally { await h.close(); }
  const newest = await render(view('AUTHORIZED', [V1, V2]), 2);
  try {
    assert.ok(newest.text.includes('Azithromycin') && newest.text.includes('b'.repeat(64)));
    assert.ok(!newest.text.includes('a'.repeat(64)));
  } finally { await newest.close(); }
});
