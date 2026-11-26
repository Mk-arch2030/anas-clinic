import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {PatientPersonalEdit,NursePersonalEdit} from './PatientPersonalEdit';
import {ConnectedPatientSession} from '../integration/connected-patient-session';
import {TEST_ORIGIN,type WebApi} from '../integration/web-api-client';
const dom=new JSDOM('<div id="root"></div>',{url:TEST_ORIGIN});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
Object.defineProperty(globalThis.navigator,'locks',{configurable:true,value:{request:async(_n:unknown,_o:unknown,f:()=>unknown)=>f()}});
const {createRoot}=await import('react-dom/client');
const U=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const CSRF='A'.repeat(43);
const patient={patientId:U(2),clinicPatientNumber:'CPN-7',name:'Synthetic Patient',dateOfBirth:'1990-02-01',profession:'Tester',phone:'01000000000',gender:'Male' as const,pastHistory:null,registeredAt:null};
const json=(o:unknown,status=200)=>new Response(JSON.stringify(o),{status,headers:{'Content-Type':'application/json'}});
async function mount(role:'Doctor'|'Nurse',saved:string[]=[]){
 const api={session:async()=>({actorIdentityReference:U(9),role,lifecycle:'ACTIVE',csrf:CSRF}),logout:async()=>{}} as unknown as WebApi;
 const model=new ConnectedPatientSession(api);await model.refresh();const root=createRoot(document.getElementById('root')!);
 await act(async()=>root.render(<PatientPersonalEdit patient={patient} model={model} language="en" onSaved={c=>saved.push(c)}/>));
 return {close:async()=>{await act(async()=>root.unmount());model.dispose();}};
}
const btn=(t:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent===t) as HTMLButtonElement|undefined;
async function click(t:string){const b=btn(t);assert.ok(b,t);await act(async()=>b.click());}
async function type(el:HTMLInputElement|HTMLTextAreaElement,value:string){
 const proto=el instanceof dom.window.HTMLTextAreaElement?dom.window.HTMLTextAreaElement.prototype:dom.window.HTMLInputElement.prototype;
 await act(async()=>{Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
}
const labelInput=(text:string)=>[...document.querySelectorAll('label')].find(l=>(l.textContent||'').startsWith(text))!.querySelector('input,textarea,select') as HTMLInputElement;
test('DOM only: a Nurse session renders nothing (no personal-edit control, no Nurse path)',async()=>{
 const h=await mount('Nurse');try{assert.equal(document.body.textContent,'');}finally{await h.close();}
});
test('DOM only: Doctor edit needs a change, a written reason and a confirmation; sends only the changed field with its old value, once; shows the kept-history message',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];const saved:string[]=[];let release!:()=>void;
 globalThis.fetch=async(url,o)=>{if(o?.method==='POST'){posts.push({url:String(url),body:JSON.parse(String(o.body))});await new Promise<void>(r=>{release=r;});
   return json({status:'COMMITTED',result:{patient:{patientId:U(2),clinicPatientNumber:'CPN-7',name:'Synthetic Patient',dateOfBirth:'1990-02-01',profession:'Engineer',phone:'01000000000',gender:'Male'},changedFields:['profession'],editedAt:'t'}});}
  return json({});};
 const h=await mount('Doctor',saved);try{
  await click('Edit personal information');
  assert.ok(btn('Save correction')!.disabled,'no change yet');
  await type(labelInput('Profession'),'Engineer');
  assert.ok(btn('Save correction')!.disabled,'no reason');
  await type(labelInput('Reason'),'Occupation forgotten at registration');
  assert.ok(btn('Save correction')!.disabled,'no confirmation');
  assert.ok(document.body.textContent!.includes('Profession: Tester → Engineer'));
  await act(async()=>labelInput('I confirm').click());
  await click('Save correction');await click('Save correction');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/patients/personal-edit');
  assert.deepEqual(Object.keys(posts[0].body).sort(),['changes','expected','operationId','patientId','reason']);
  assert.deepEqual(posts[0].body.changes,{profession:'Engineer'});assert.deepEqual(posts[0].body.expected,{profession:'Tester'});
  assert.equal(posts[0].body.patientId,U(2));assert.match(posts[0].body.operationId,/^[0-9a-f-]{36}$/);
  await act(async()=>release());
  assert.ok(document.body.textContent!.includes('nothing was deleted'));assert.deepEqual(saved,['CPN-7']);
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: a date-of-birth change shows the derived-age notice and no CPN or registration field is offered',async()=>{
 const h=await mount('Doctor');try{
  await click('Edit personal information');
  const labels=[...document.querySelectorAll('label')].map(l=>l.firstChild?.textContent);
  assert.deepEqual(labels.slice(0,5),['Name','Profession','Phone','Gender','Date of birth']);
  assert.ok(!document.body.textContent!.toLowerCase().includes('registeredat'));
  await type(labelInput('Date of birth'),'1991-02-01');
  assert.match(document.body.textContent!,/derived age will change from \d+ to \d+ years/);
 }finally{await h.close();}
});
test('DOM only: a 409 conflict shows the stale-data message and keeps the form; nothing else is sent',async()=>{
 const previous=globalThis.fetch;const posts:string[]=[];
 globalThis.fetch=async(url,o)=>{if(o?.method==='POST'){posts.push(String(url));return json({error:'x'},409);}return json({});};
 const h=await mount('Doctor');try{
  await click('Edit personal information');await type(labelInput('Phone'),'01011112222');await type(labelInput('Reason'),'typo');
  await act(async()=>labelInput('I confirm').click());await click('Save correction');
  assert.equal(posts.length,1);assert.ok(document.body.textContent!.includes('changed since you opened it'));assert.ok(btn('Save correction'));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: Doctor history button does one GET and lists old to new, reason and role; a Nurse never gets the button',async()=>{
 const previous=globalThis.fetch;const gets:string[]=[];
 globalThis.fetch=async(url,o)=>{gets.push((o?.method??'GET')+' '+String(url));return json({edits:[{operationId:U(5),editedAt:'2026-11-25T19:30:00.000Z',editedBy:U(9),editedByRole:'Doctor',reason:'Typo at registration',workingDate:'2026-11-25',changes:[{field:'profession',oldValue:'Tester',newValue:''}]}]});};
 const h=await mount('Doctor');try{
  await click('Personal-data edit history (Doctor only)');
  assert.deepEqual(gets,['GET /patients/'+U(2)+'/personal-edits']);
  const t=document.body.textContent||'';assert.ok(t.includes('Typo at registration')&&t.includes('Profession: Tester → (empty)')&&t.includes('Doctor'),t);
 }finally{await h.close();globalThis.fetch=previous;}
 const n=await mount('Nurse');try{assert.equal(btn('Personal-data edit history (Doctor only)'),undefined);}finally{await n.close();}
});

const fields={patientId:U(2),clinicPatientNumber:'CPN-7',name:'Synthetic Patient',dateOfBirth:'1990-02-01',profession:'Tester',phone:'01000000000',gender:'Male'};
async function mountNurse(){const root=createRoot(document.getElementById('root')!);
 await act(async()=>root.render(<NursePersonalEdit patientId={U(2)} csrf={CSRF} language="en"/>));
 return {close:async()=>{await act(async()=>root.unmount());}};}
test('DOM only: delegated Nurse sees the form only when the five-field read is allowed; 403 renders nothing',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=async()=>json({error:'x'},403);
 const h=await mountNurse();try{assert.equal(document.body.textContent,'');}finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: delegated Nurse edit sends the exact body, has no history button',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];const gets:string[]=[];
 globalThis.fetch=async(url,o)=>{if(o?.method==='POST'){posts.push({url:String(url),body:JSON.parse(String(o.body))});return json({status:'COMMITTED',result:{patient:{...fields,phone:'01011112222'},changedFields:['phone'],editedAt:'t'}});}
  gets.push(String(url));return json({patient:fields,editState:'OPEN'});};
 const h=await mountNurse();try{
  assert.deepEqual(gets,['/patients/'+U(2)+'/personal-fields']);
  assert.equal(btn('Personal-data edit history (Doctor only)'),undefined);
  await click('Edit personal information');await type(labelInput('Phone'),'01011112222');await type(labelInput('Reason'),'typo');
  await act(async()=>labelInput('I confirm').click());await click('Save correction');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/patients/personal-edit');
  assert.deepEqual(posts[0].body.changes,{phone:'01011112222'});assert.deepEqual(posts[0].body.expected,{phone:'01000000000'});
 }finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: Nurse screen shows the specific reason and disables edit/save while the consultation is in progress; a 409 refreshes to the real reason',async()=>{
 const previous=globalThis.fetch;let state='CONSULTATION_IN_PROGRESS';const posts:string[]=[];
 globalThis.fetch=async(url,o)=>{if(o?.method==='POST'){posts.push(String(url));return json({error:'x'},409);}return json({patient:fields,editState:state});};
 const h=await mountNurse();try{
  const t=document.body.textContent||'';assert.ok(t.includes('the consultation is in progress'),t);
  assert.ok(btn('Edit personal information')!.disabled);
  state='OPEN';window.dispatchEvent(new dom.window.Event('focus'));await act(async()=>{await new Promise(r=>setTimeout(r,10));});
  assert.ok(!btn('Edit personal information')!.disabled);assert.ok(!(document.body.textContent||'').includes('consultation is in progress'));
  await click('Edit personal information');await type(labelInput('Phone'),'01011112222');await type(labelInput('Reason'),'typo');
  await act(async()=>labelInput('I confirm').click());
  state='NO_OPEN_DAY';await click('Save correction');
  assert.equal(posts.length,1);const t2=document.body.textContent||'';assert.ok(t2.includes('no open clinic day'),t2);
  assert.ok(btn('Save correction')!.disabled,'save disabled once the state is known blocked');
  await click('Save correction').catch(()=>undefined);assert.equal(posts.length,1,'no second POST while blocked');
 }finally{await h.close();globalThis.fetch=previous;}
});
