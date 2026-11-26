import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {CorrectionReminder} from './CorrectionReminder';
import {ConnectedPatientSession} from '../integration/connected-patient-session';
import {TEST_ORIGIN,type WebApi} from '../integration/web-api-client';
const dom=new JSDOM('<div id="root"></div>',{url:TEST_ORIGIN});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
Object.defineProperty(globalThis.navigator,'locks',{configurable:true,value:{request:async(_n:unknown,_o:unknown,f:()=>unknown)=>f()}});
const {createRoot}=await import('react-dom/client');
const U=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const json=(o:unknown)=>new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json'}});
const row={visitId:U(4),patientId:U(2),patientNumber:'CPN-7',caseSummary:'Synthetic case',workingDate:'2026-11-20',version:2,exceptionStarted:false,expiredAt:'2026-11-23T20:00:00.000Z'};
async function mount(role:'Doctor'|'Nurse',payload:unknown,lang:'en'|'ar'='en'){
 const calls:string[]=[];const previous=globalThis.fetch;globalThis.fetch=(async(u:any)=>{calls.push(String(u));return json(payload);}) as any;
 const api={session:async()=>({actorIdentityReference:U(9),role,lifecycle:'ACTIVE',csrf:'A'.repeat(43)}),logout:async()=>{}} as unknown as WebApi;
 const model=new ConnectedPatientSession(api);await model.refresh();const root=createRoot(document.getElementById('root')!);
 await act(async()=>root.render(<CorrectionReminder model={model} language={lang}/>));await act(async()=>{});
 return {calls,close:async()=>{await act(async()=>root.unmount());globalThis.fetch=previous;}};
}
test('DOM only: the Doctor sees the reminder with the rows, the information-only wording and the initial-draft exclusion',async()=>{
 const h=await mount('Doctor',{pendingCorrections:[row,{...row,visitId:U(5),exceptionStarted:true}],initialDraftsNotCovered:2});
 const t=document.body.textContent!;
 assert.deepEqual(h.calls,['/visits/prescription/pending-corrections']);
 assert.ok(t.includes('Doctor reminder'));assert.ok(t.includes('CPN-7'));assert.ok(t.includes('draft version 2'));assert.ok(t.includes('exceptional procedure started'));
 assert.ok(t.includes('information only'));assert.ok(t.includes('Not covered by this reminder'));assert.ok(t.includes('currently 2'));
 assert.equal(document.querySelectorAll('button').length,0);
 await h.close();
});
test('DOM only: nothing is shown or requested for a Nurse, and nothing is shown for an empty list',async()=>{
 let h=await mount('Nurse',{pendingCorrections:[row],initialDraftsNotCovered:0});assert.equal(h.calls.length,0);assert.equal(document.body.textContent,'');await h.close();
 h=await mount('Doctor',{pendingCorrections:[],initialDraftsNotCovered:3});assert.equal(document.body.textContent,'');await h.close();
 h=await mount('Doctor',{pendingCorrections:[row],initialDraftsNotCovered:0,extra:1});assert.equal(document.body.textContent,'');await h.close();
});
test('DOM only: Arabic wording',async()=>{
 const h=await mount('Doctor',{pendingCorrections:[row],initialDraftsNotCovered:0},'ar');
 assert.ok(document.body.textContent!.includes('تنبيه للطبيب'));assert.ok(document.body.textContent!.includes('مفيش اعتماد أو إنهاء تلقائي'));await h.close();
});
