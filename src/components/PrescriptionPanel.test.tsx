import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {PrescriptionPanel} from './PrescriptionPanel';
import {TEST_ORIGIN} from '../integration/web-api-client';
const dom=new JSDOM('<div id="root"></div>',{url:TEST_ORIGIN});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
const {createRoot}=await import('react-dom/client');
const U=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const json=(o:unknown,status=200)=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json'}});
const PT={patientId:U(2),clinicPatientNumber:'CPN-7',name:'Name At Issue',dateOfBirth:'1990-02-01',profession:'Tester',phone:'0100',gender:'Male'};
const btn=(t:string|RegExp)=>[...document.querySelectorAll('button')].find(b=>typeof t==='string'?b.textContent===t:t.test(b.textContent!));
const click=async(t:string|RegExp)=>{const b=btn(t);assert.ok(b,String(t));await act(async()=>b.click());};
const typeIn=async(el:Element,v:string)=>{const proto=el.tagName==='TEXTAREA'?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype;await act(async()=>{Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,v);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});};
const FOUR=async()=>{await typeIn(inputByLabel('Dose'),'5 ml');await typeIn(inputByLabel('Frequency'),'twice daily');await typeIn(inputByLabel('Duration'),'5 days');};
const inputByLabel=(l:string)=>[...document.querySelectorAll('label')].find(x=>x.textContent!.startsWith(l))!.querySelector('input,textarea')!;
const text=()=>document.body.textContent!;
// Stateful fake of the three Doctor-only routes: versions are kept, an authorized version never changes.
function server(){
 const versions:any[]=[];const posts:{url:string;body:any}[]=[];
 const latest=()=>versions[versions.length-1];
 const hist=()=>versions.filter(v=>v.auth).map(v=>({exception:!!v.exc,prescriptionId:v.id,version:v.version,revision:v.revision,content:v.content,authorizedBy:U(5),authorizedAt:'2026-11-25T20:00:00.000Z',contentFingerprint:'a'.repeat(64),issuance:{patient:v.auth.patient,ageYears:v.auth.age}}));
 const view=()=>{const l=latest();return l.auth?{...hist().at(-1),visitId:U(4),status:'AUTHORIZED',editPeriod:PERIOD,exception:!!l.exc,history:hist()}:{prescriptionId:l.id,visitId:U(4),version:l.version,status:'DRAFT',revision:l.revision,content:l.content,updatedAt:'2026-11-25T20:00:00.000Z',editPeriod:PERIOD,exception:!!l.exc,history:hist()};};
 const f=async(url:any,o?:any)=>{const u=String(url);
  if(o?.method==='POST'){const body=JSON.parse(String(o.body));posts.push({url:u,body});
   if(u==='/visits/prescription/draft'){if(!versions.length)versions.push({id:U(20),version:1,revision:1,content:body.prescription});else{const l=latest();if(l.auth||body.expectedVersion!==l.version||body.expectedRevision!==l.revision)return json({error:'x'},409);l.content=body.prescription;l.revision++;}
    return json({status:'COMMITTED',result:{prescriptionId:latest().id,visitId:U(4),version:latest().version,revision:latest().revision,status:'DRAFT'}});}
   if(u==='/visits/prescription/authorize'){const l=latest();if(l.auth||body.expectedVersion!==l.version||body.expectedRevision!==l.revision||body.confirm!==true)return json({error:'x'},409);l.auth={patient:{...PT,name:'Name At Issue v'+l.version},age:36};
    return json({status:'COMMITTED',result:{prescriptionId:l.id,visitId:U(4),version:l.version,revision:l.revision,status:'AUTHORIZED'}});}
   if(u==='/visits/prescription/continue-exception'){const l=latest();if(PERIOD!=='EXPIRED'||!l||l.auth||l.version<2||l.exc||body.expectedVersion!==l.version||body.expectedRevision!==l.revision||!body.reason||!body.necessity||!body.acknowledgement)return json({error:'x'},409);l.exc=true;l.revision+=1;return json({status:'COMMITTED',result:{prescriptionId:l.id,visitId:U(4),version:l.version,revision:l.revision,status:'DRAFT'}});}
   if(u==='/visits/prescription/new-version-exception'){const l=latest();if(PERIOD!=='EXPIRED'||!l?.auth||body.expectedVersion!==l.version||!body.reason||!body.necessity||!body.acknowledgement)return json({error:'x'},409);versions.push({id:U(20+versions.length),version:l.version+1,revision:1,content:body.prescription,exc:true});return json({status:'COMMITTED',result:{prescriptionId:latest().id,visitId:U(4),version:latest().version,revision:1,status:'DRAFT',exception:true}});}
   if(u==='/visits/prescription/new-version'){if(PERIOD==='EXPIRED')return json({error:'x'},409);const l=latest();if(!l?.auth||body.expectedVersion!==l.version)return json({error:'x'},409);if(JSON.stringify(l.content)===JSON.stringify(body.prescription))return json({error:'x'},400);
    versions.push({id:U(20+versions.length),version:l.version+1,revision:1,content:body.prescription});return json({status:'COMMITTED',result:{prescriptionId:latest().id,visitId:U(4),version:latest().version,revision:1,status:'DRAFT'}});}
  }
  if(u.endsWith('/prescription'))return versions.length?json(view()):new Response('{}',{status:404,headers:{'Content-Type':'application/json'}});
  return new Response('{}',{status:404});};
 return {f,posts,versions};
}
let PERIOD:'OPEN'|'WITHIN_72H'|'EXPIRED'='OPEN';
async function mount(canEdit=true,status:'WITH_DOCTOR'|'EXITED'|null=null){const root=createRoot(document.getElementById('root')!);await act(async()=>root.render(<PrescriptionPanel visitId={U(4)} csrf={'A'.repeat(43)} language="en" visitStatus={status??(canEdit?'WITH_DOCTOR':'EXITED')}/>));await act(async()=>{});return {close:async()=>{await act(async()=>root.unmount());}};}
test('DOM only: draft needs a medication name, saves once, authorization needs a saved draft and a confirmation, then shows the issuance snapshot and no edit',async()=>{
 const previous=globalThis.fetch;const s=server();globalThis.fetch=s.f as any;const h=await mount();try{
  assert.ok(text().includes('A draft saves with only a medication name, but authorization needs medication, dose, frequency and duration'));assert.ok(text().includes('No draft saved yet'));assert.ok(!btn('Authorize prescription'));
  await typeIn(inputByLabel('Dose'),'5 ml');await click('Save draft');
  assert.equal(s.posts.length,0);assert.ok(text().includes('Every medication line needs a name'));
  await typeIn(inputByLabel('Medication name'),'Item A');await click('Save draft');await click('Save draft');
  assert.equal(s.posts.length,1);assert.deepEqual(Object.keys(s.posts[0].body).sort(),['operationId','prescription','visitId']);assert.match(s.posts[0].body.operationId,/^[0-9a-f-]{36}$/);
  assert.deepEqual(s.posts[0].body.prescription,{items:[{medication:'Item A',dose:'5 ml'}]});
  assert.ok(text().includes('Draft of version 1 saved'));
  const auth=btn('Authorize prescription')!;assert.ok(auth.disabled);
  await typeIn(inputByLabel('Counseling'),'Counsel');assert.ok(text().includes('Save the draft before authorizing'));await click('Save draft');
  assert.equal(s.posts[1].body.expectedVersion,1);assert.equal(s.posts[1].body.expectedRevision,1);
  const cb=document.querySelector('input[type=checkbox]') as HTMLInputElement;assert.ok(btn('Authorize prescription')!.disabled);
  await act(async()=>cb.click());assert.ok(btn('Authorize prescription')!.disabled,'name and dose only: frequency and duration are missing');assert.ok(text().includes('Cannot authorize: every medication needs a name, dose, frequency and duration'));
  const before=s.posts.length;await click('Authorize prescription');assert.equal(s.posts.length,before,'no authorize request is sent while incomplete');
  await typeIn(inputByLabel('Frequency'),'twice daily');await typeIn(inputByLabel('Duration'),'5 days');await click('Save draft');assert.equal(s.posts.at(-1)!.body.prescription.items[0].duration,'5 days');
  await act(async()=>(document.querySelector('input[type=checkbox]') as HTMLInputElement).click());assert.ok(!btn('Authorize prescription')!.disabled);assert.ok(!text().includes('Cannot authorize'));
  await click('Authorize prescription');
  const a=s.posts.at(-1)!;assert.equal(a.url,'/visits/prescription/authorize');assert.deepEqual(a.body,{operationId:a.body.operationId,visitId:U(4),expectedVersion:1,expectedRevision:3,confirm:true});
  assert.ok(text().includes('Authorized by the Doctor'));assert.ok(text().includes('Name at authorizationName At Issue v1'));assert.ok(text().includes('Content fingerprint'));
  assert.ok(!btn('Save draft'));assert.ok(!document.querySelector('input'));assert.ok(btn('Correct (new version)'));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: correcting an authorized version makes a NEW unauthorized version, rejects no-change, keeps the original listed unchanged, and the new version needs its own authorization',async()=>{
 const previous=globalThis.fetch;const s=server();globalThis.fetch=s.f as any;const h=await mount();try{
  await typeIn(inputByLabel('Medication name'),'Item A');await FOUR();await click('Save draft');await act(async()=>(document.querySelector('input[type=checkbox]') as HTMLInputElement).click());await click('Authorize prescription');
  await click('Correct (new version)');assert.ok(text().includes('New version (2) based on authorized version 1'));assert.equal((inputByLabel('Medication name') as HTMLInputElement).value,'Item A');
  await click('Save as new version');assert.ok(text().includes('No change from the authorized version'));assert.equal(s.versions.length,1);
  await typeIn(inputByLabel('Medication name'),'Item B');await click('Save as new version');
  const nv=s.posts.at(-1)!;assert.equal(nv.url,'/visits/prescription/new-version');assert.equal(nv.body.expectedVersion,1);assert.deepEqual(nv.body.prescription,{items:[{medication:'Item B',dose:'5 ml',frequency:'twice daily',duration:'5 days'}]});
  assert.equal(s.versions.length,2);assert.ok(s.versions[0].auth&&!s.versions[1].auth);assert.deepEqual(s.versions[0].content,{items:[{medication:'Item A',dose:'5 ml',frequency:'twice daily',duration:'5 days'}]});
  assert.ok(text().includes('Draft of version 2 saved'));assert.ok(text().includes('Not authorized'));
  assert.ok(text().includes('Authorized versions (retained unchanged)'));assert.ok(text().includes('Version 1'));assert.ok(text().includes('Name at authorization: Name At Issue v1'));
  await act(async()=>(document.querySelector('input[type=checkbox]') as HTMLInputElement).click());await click('Authorize prescription');
  assert.equal(s.posts.at(-1)!.body.expectedVersion,2);assert.ok(text().includes('Authorized by the Doctor'));assert.ok(text().includes('version 2'));
  assert.ok(text().includes('Name at authorizationName At Issue v2'));assert.deepEqual(s.versions[0].content,{items:[{medication:'Item A',dose:'5 ml',frequency:'twice daily',duration:'5 days'}]});
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: when the Visit is no longer with the Doctor, an authorized prescription is shown with the correction offered (EXITED) but no inputs until it is pressed, and no prescription says so',async()=>{
 const previous=globalThis.fetch;let s=server();globalThis.fetch=s.f as any;let h=await mount(false);try{
  assert.ok(text().includes('There is no prescription for this Visit'));assert.ok(!document.querySelector('input'));
 }finally{await h.close();}
 s=server();s.versions.push({id:U(20),version:1,revision:1,content:{items:[{medication:'Item A'}]},auth:{patient:PT,age:36}});globalThis.fetch=s.f as any;h=await mount(false);
 try{assert.ok(text().includes('Authorized by the Doctor'));assert.ok(btn('Correct (new version)'));assert.ok(!document.querySelector('input'));}finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: EXITED visit, normal period: Correct is offered and posts to the normal route; after the period it needs reason, necessity and the typed sentence and posts to the exception route; no first prescription on an EXITED visit',async()=>{
 const previous=globalThis.fetch;try{
  PERIOD='WITHIN_72H';let s=server();globalThis.fetch=s.f as any;let h=await mount(false,'EXITED');
  assert.ok(text().includes('There is no prescription for this Visit'));assert.ok(!document.querySelector('input'));await h.close();
  s=server();s.versions.push({id:U(20),version:1,revision:1,content:{items:[{medication:'Item A'}]},auth:{patient:PT,age:36}});globalThis.fetch=s.f as any;h=await mount(false,'EXITED');
  assert.ok(btn('Correct (new version)'));assert.ok(!btn(/Exceptional correction/));
  await click('Correct (new version)');await typeIn(inputByLabel('Medication name'),'Item A2');await click('Save as new version');
  assert.equal(s.posts.at(-1)!.url,'/visits/prescription/new-version');assert.ok(text().includes('Draft of version 2'));await h.close();
  PERIOD='EXPIRED';s=server();s.versions.push({id:U(20),version:1,revision:1,content:{items:[{medication:'Item A'}]},auth:{patient:PT,age:36}});globalThis.fetch=s.f as any;h=await mount(false,'EXITED');
  assert.ok(!btn('Correct (new version)'));await click('Exceptional correction (new version)');
  assert.ok(document.querySelector('[aria-label="Exceptional correction after the period"]'));
  await typeIn(inputByLabel('Medication name'),'Item A3');const save=()=>btn('Save as new version')! as HTMLButtonElement;assert.ok(save().disabled);
  await typeIn(inputByLabel('Reason'),'Dose error found');await typeIn(inputByLabel('Necessity'),'Patient still on treatment');assert.ok(save().disabled);
  await typeIn(inputByLabel('Type the confirmation sentence'),'I reviewed the changes and confirm this exceptional correction after the edit period');assert.ok(!save().disabled);
  await act(async()=>save().click());await act(async()=>{});
  const x=s.posts.at(-1)!;assert.equal(x.url,'/visits/prescription/new-version-exception');assert.equal(x.body.reason,'Dose error found');assert.equal(x.body.necessity,'Patient still on treatment');assert.ok(String(x.body.acknowledgement).startsWith('I reviewed'));
  assert.ok(text().includes('Draft of version 2'));assert.ok(btn('Authorize prescription'));
 }finally{PERIOD='OPEN';globalThis.fetch=previous;}
});

test('DOM only: a pending correction draft after the period is continued through the exceptional procedure (same draft, nothing authorized automatically)',async()=>{
 const previous=globalThis.fetch;
 try{
  PERIOD='EXPIRED';const s=server();s.versions.push({id:U(20),version:1,revision:1,content:{items:[{medication:'Item A'}]},auth:{patient:PT,age:36}});s.versions.push({id:U(21),version:2,revision:1,content:{items:[{medication:'Item P'}]}});globalThis.fetch=s.f as any;const h=await mount(false,'EXITED');
  assert.ok(document.querySelector('[aria-label="Continue the draft through the exceptional procedure"]'));assert.ok(!btn('Authorize prescription'));assert.ok(!text().includes('no longer with the Doctor'));
  const go=()=>btn('Continue the draft (exceptional)')! as HTMLButtonElement;assert.ok(go().disabled);
  await typeIn(inputByLabel('Reason'),'Pending draft crossed the period');await typeIn(inputByLabel('Necessity'),'Patient still on treatment');assert.ok(go().disabled);
  await typeIn(inputByLabel('Type the confirmation sentence'),'I reviewed the changes and confirm this exceptional correction after the edit period');assert.ok(!go().disabled);
  await act(async()=>go().click());await act(async()=>{});
  const x=s.posts.at(-1)!;assert.equal(x.url,'/visits/prescription/continue-exception');assert.equal(x.body.expectedVersion,2);assert.equal(x.body.expectedRevision,1);assert.equal(x.body.reason,'Pending draft crossed the period');
  assert.equal(s.versions.length,2);assert.ok(!s.versions[1].auth);assert.ok(!document.querySelector('[aria-label="Continue the draft through the exceptional procedure"]'));assert.ok(btn('Authorize prescription'));
  await h.close();
 }finally{PERIOD='OPEN';globalThis.fetch=previous;}
});
