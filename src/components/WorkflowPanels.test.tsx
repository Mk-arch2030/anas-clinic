import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {JSDOM} from 'jsdom';
import {ArrivalVisitPanel} from './ArrivalVisitPanel';
import {NurseWorkSurface} from './NurseWorkSurface';
import {ConnectedPatientSession} from '../integration/connected-patient-session';
import {TEST_ORIGIN,type WebApi} from '../integration/web-api-client';
const dom=new JSDOM('<div id="root"></div>',{url:TEST_ORIGIN});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
Object.defineProperty(globalThis.navigator,'locks',{configurable:true,value:{request:async(_n:unknown,_o:unknown,f:()=>unknown)=>f()}});
const {createRoot}=await import('react-dom/client');
const U=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const CSRF='A'.repeat(43);
const patient={patientId:U(2),clinicPatientNumber:'CPN-7',name:'Synthetic',dateOfBirth:null,profession:'',phone:'000',gender:'Male' as const,pastHistory:null,registeredAt:null};
const json=(o:unknown)=>new Response(JSON.stringify(o),{headers:{'Content-Type':'application/json'}});
const visit={visitId:U(4),encounterStatus:'AWAITING_DOCTOR',blocksReplacement:true,startedBy:U(5),arrivalCondition:'Normal',patientWords:'cough',startedAt:'t'};
async function mountDoctor(role:'Doctor'|'Nurse'){
 const api={session:async()=>({actorIdentityReference:U(9),role,lifecycle:'ACTIVE',csrf:CSRF}),logout:async()=>{}} as unknown as WebApi;
 const model=new ConnectedPatientSession(api);await model.refresh();const root=createRoot(document.getElementById('root')!);
 await act(async()=>root.render(<ArrivalVisitPanel patient={patient} model={model} language="en"/>));
 return {close:async()=>{await act(async()=>root.unmount());model.dispose();}};
}
async function click(text:string){const b=[...document.querySelectorAll('button')].find(b=>b.textContent===text);assert.ok(b,text);await act(async()=>b.click());}
test('DOM only: a Visit that exited without an authorized prescription frees the day slot, so a replacement Visit can start from a new arrival',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];
 const exitedNoRx={...visit,encounterStatus:'EXITED',blocksReplacement:false};
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});
   return json({status:'COMMITTED',result:{visitId:U(6),caseId:U(3),clinicDayId:'D',encounterStatus:'AWAITING_DOCTOR',startedBy:U(9),startedAt:'t'}});}
  if(u==='/arrivals/pending')return json({arrivals:[{arrivalId:U(7),patientId:U(2),patientName:'Synthetic',patientNumber:'CPN-7',arrivalCondition:'Normal',patientWords:'cough',recordedAt:'t'}]});
  if(u.endsWith('/consultation'))return new Response('{}',{status:404,headers:{'Content-Type':'application/json'}});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:exitedNoRx}]});};
 const h=await mountDoctor('Doctor');try{
  const sel=document.querySelector('select')!;
  assert.ok([...sel.options].some(o=>o.textContent!.includes('exited without an authorized prescription')));
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,'value')!.set!.call(sel,U(3));sel.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
  await click('Start visit');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/visits/start');
  assert.equal(posts[0].body.caseId,U(3));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: a Visit that exited WITH an authorized prescription keeps the day slot and Start visit stays locked',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];
 const exitedWithRx={...visit,encounterStatus:'EXITED',blocksReplacement:true};
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});return json({status:'COMMITTED',result:{}});}
  if(u==='/arrivals/pending')return json({arrivals:[{arrivalId:U(7),patientId:U(2),patientName:'Synthetic',patientNumber:'CPN-7',arrivalCondition:'Normal',patientWords:'cough',recordedAt:'t'}]});
  if(u.endsWith('/consultation'))return new Response('{}',{status:404,headers:{'Content-Type':'application/json'}});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:exitedWithRx}]});};
 const h=await mountDoctor('Doctor');try{
  const sel=document.querySelector('select')!;
  assert.ok([...sel.options].some(o=>o.textContent!.includes('visit today')));
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,'value')!.set!.call(sel,U(3));sel.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
  const b=[...document.querySelectorAll('button')].find(b=>b.textContent==='Start visit') as HTMLButtonElement;
  assert.equal(b.disabled,true);
  await act(async()=>b.click());
  assert.equal(posts.length,0);
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: Doctor panel starts the encounter once on a double click, sends a UUID operation id and records no clinical content',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];let release!:()=>void;
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});await new Promise<void>(r=>{release=r;});
   return json({status:'COMMITTED',result:{visitId:U(4),caseId:U(3),clinicDayId:'D',encounterStatus:'WITH_DOCTOR',startedBy:U(5),startedAt:'t'}});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:visit}]});};
 const h=await mountDoctor('Doctor');try{
  assert.ok(document.body.textContent!.includes('This case has a visit today'));
  await click('Start encounter (Doctor)');await click('Start encounter (Doctor)');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/visits/encounter-start');
  assert.deepEqual(Object.keys(posts[0].body).sort(),['operationId','visitId']);assert.match(posts[0].body.operationId,/^[0-9a-f-]{36}$/);
  await act(async()=>release());
  assert.ok(document.body.textContent!.includes('No clinical content was recorded'));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: Doctor panel hides the encounter button once WITH_DOCTOR and renders nothing for a Nurse session',async()=>{
 const previous=globalThis.fetch;let calls=0;
 globalThis.fetch=async url=>{calls++;const u=String(url);if(u==='/arrivals/pending')return json({arrivals:[]});
  return json({cases:[{caseId:U(3),problemSummary:'S',createdAt:'t',visitToday:{...visit,encounterStatus:'WITH_DOCTOR'}}]});};
 let h=await mountDoctor('Doctor');try{
  assert.ok(document.body.textContent!.includes('With the Doctor'));
  assert.ok(![...document.querySelectorAll('button')].some(b=>b.textContent==='Start encounter (Doctor)'));
  await h.close();calls=0;h=await mountDoctor('Nurse');assert.equal(document.body.textContent,'');assert.equal(calls,0);
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: Nurse surface only calls operational and arrival/visit paths, shows no clinical fields, and surfaces a 403 without detail',async()=>{
 const previous=globalThis.fetch;const urls:string[]=[];
 globalThis.fetch=async(url,o)=>{const u=String(url);urls.push((o?.method??'GET')+' '+u);
  if(u==='/operational/arrivals/pending')return json({arrivals:[]});
  if(u.startsWith('/operational/patients?'))return json({patients:[{patientId:U(2),name:'Synthetic',patientNumber:'CPN-7'}],hasMore:false});
  if(u.endsWith('/cases'))return json({cases:[{caseId:U(3),title:'Synthetic case',openedAt:'2026-11-25T10:00:00Z'}]});
  if(u==='/arrivals')return new Response('{"detail":"secret"}',{status:403,headers:{'Content-Type':'application/json'}});
  return new Response('x',{status:500});};
 const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<NurseWorkSurface view={{session:{role:'Nurse',csrf:CSRF}} as any} onSignOut={()=>{}} language="en"/>));
  await act(async()=>{const i=document.querySelector('input')!;Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(i,'Syn');i.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await act(async()=>{document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});
  await click('Synthetic — CPN-7');
  await act(async()=>{const t=document.querySelector('textarea')!;Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(t,'headache');t.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await click('Record arrival only');
  const text=document.body.textContent!;
  assert.ok(!/diagnos(is|e)\b.*:|medication|prescription|history:/i.test(text.replace(/No diagnosis, treatment or medical history\./,'')));
  assert.ok(!text.includes('secret'));assert.ok(document.querySelector('[role="alert"]')===null||!document.querySelector('[role="alert"]')!.textContent!.includes('secret'));
  assert.ok(urls.every(x=>/\/operational\/|\/arrivals$|\/visits\/start$|\/visits\/exitable$|\/me\/capabilities$|\/me\/capabilities$|\/patients\/[0-9a-f-]{36}\/personal-fields$/.test(x)),urls.join('|'));
  assert.ok(urls.includes('POST /arrivals'),urls.join('|'));assert.ok(!urls.some(x=>x.includes('/clinical/')));
 }finally{await act(async()=>root.unmount());globalThis.fetch=previous;}
});
test('DOM only: consultation panel saves once on a double click, sends no medication or Rx fields, then shows the saved view (edit only by revision)',async()=>{
 const previous=globalThis.fetch;const posts:any[]=[];let release!:()=>void;let savedContent:any=null;
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push(JSON.parse(String(o.body)));savedContent=posts[0].consultation;await new Promise<void>(r=>{release=r;});
   return json({status:'COMMITTED',result:{consultationId:U(8),visitId:U(4),caseId:U(3),clinicDayId:'D',savedBy:U(5),savedAt:'t'}});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation'))return savedContent?json({consultationId:U(8),visitId:U(4),savedBy:U(5),savedAt:'t',content:savedContent,revisionNo:0,editPeriod:'OPEN'}):new Response('{}',{status:404,headers:{'Content-Type':'application/json'}});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:{...visit,encounterStatus:'WITH_DOCTOR'}}]});};
 const h=await mountDoctor('Doctor');try{
  await act(async()=>{});
  const area=document.querySelector('section[aria-label="Consultation"] textarea')!;assert.ok(area);
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(area,'Cough');area.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await click('Save consultation');await click('Save consultation');
  assert.equal(posts.length,1);assert.deepEqual(Object.keys(posts[0]).sort(),['consultation','operationId','visitId']);assert.deepEqual(posts[0].consultation,{complaint:'Cough'});
  assert.ok(!JSON.stringify(posts[0]).match(/medic|rx|counsel/i));
  await act(async()=>release());await act(async()=>{});
  assert.ok(document.body.textContent!.includes('Saved (revision 0)'));
  assert.ok(![...document.querySelectorAll('button')].some(b=>/save consultation/i.test(b.textContent!)));assert.ok([...document.querySelectorAll('button')].some(b=>/edit consultation/i.test(b.textContent!)));
 }finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: revising needs a reason and confirmation; a treatment change also needs the second confirmation; the request carries the reviewed strong fields',async()=>{
 const previous=globalThis.fetch;const posts:any[]=[];
 const base={complaint:'Cough',treatmentAdvice:'Rest'};
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push(JSON.parse(String(o.body)));return json({status:'COMMITTED',result:{revisionId:U(9),consultationId:U(8),visitId:U(4),revisionNo:1,changedFields:['treatmentAdvice'],strongReview:true,revisedBy:U(5),revisedAt:'t'}});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation'))return json({consultationId:U(8),visitId:U(4),savedBy:U(5),savedAt:'t',content:base,revisionNo:0,editPeriod:'OPEN'});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:{...visit,encounterStatus:'WITH_DOCTOR'}}]});};
 const h=await mountDoctor('Doctor');try{
  await act(async()=>{});
  await click('Edit consultation');
  const areas=[...document.querySelectorAll('section[aria-label="Consultation"] textarea')] as HTMLTextAreaElement[];
  const treat=areas.find(a=>a.value==='Rest')!;assert.ok(treat,'form is prefilled with the saved content');
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(treat,'Rest and fluids');treat.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await click('Review changes');
  const save=()=>[...document.querySelectorAll('button')].find(b=>/save as new revision/i.test(b.textContent!))! as HTMLButtonElement;
  assert.ok(document.body.textContent!.includes('Rest → Rest and fluids'));assert.ok(save().disabled);
  const reason=document.querySelector('[aria-label="Review of changes"] textarea')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(reason,'Added fluids');reason.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  const boxes=[...document.querySelectorAll('[aria-label="Review of changes"] input[type=checkbox]')] as HTMLInputElement[];assert.equal(boxes.length,2);
  await act(async()=>{boxes[0].click();});assert.ok(save().disabled,'one confirmation is not enough for a treatment change');
  await act(async()=>{boxes[1].click();});assert.ok(!save().disabled);
  await act(async()=>{save().click();});await act(async()=>{});
  assert.equal(posts.length,1);assert.equal(posts[0].expectedRevision,0);assert.equal(posts[0].reason,'Added fluids');assert.equal(posts[0].confirm,true);assert.equal(posts[0].strongConfirm,true);assert.deepEqual(posts[0].reviewedStrongFields,['treatmentAdvice']);
  assert.ok(!JSON.stringify(posts[0]).match(/medic|rx|counsel|password/i));
 }finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: when the server says the edit period is EXPIRED the exceptional path needs necessity and the typed sentence, and posts to the exception route',async()=>{
 const previous=globalThis.fetch;const posts:{u:string;b:any}[]=[];
 const base={complaint:'Cough',treatmentAdvice:'Rest'};
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({u,b:JSON.parse(String(o.body))});if(u.endsWith('/revise'))return new Response('{}',{status:409,headers:{'Content-Type':'application/json'}});return json({status:'COMMITTED',result:{revisionId:U(9),consultationId:U(8),visitId:U(4),revisionNo:1,changedFields:['complaint'],strongReview:false,exception:true,revisedBy:U(5),revisedAt:'t'}});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation'))return json({consultationId:U(8),visitId:U(4),savedBy:U(5),savedAt:'t',content:base,revisionNo:0,editPeriod:'EXPIRED'});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:{...visit,encounterStatus:'WITH_DOCTOR'}}]});};
 const h=await mountDoctor('Doctor');try{
  await act(async()=>{});
  await click('Edit consultation');
  const set=async(el:Element,v:string,proto:any)=>act(async()=>{Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(el,v);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  const areas=[...document.querySelectorAll('section[aria-label="Consultation"] textarea')] as HTMLTextAreaElement[];
  await set(areas.find(a=>a.value==='Cough')!,'Cough 3 days',dom.window.HTMLTextAreaElement.prototype);
  await click('Review changes');
  await set(document.querySelector('[aria-label="Review of changes"] textarea')!,'late fix',dom.window.HTMLTextAreaElement.prototype);
  await act(async()=>{(document.querySelector('[aria-label="Review of changes"] input[type=checkbox]') as HTMLInputElement).click();});
  assert.ok(![...document.querySelectorAll('button')].some(x=>/save as new revision/i.test(x.textContent!)),'the normal save is not offered once expired');
  const save=()=>[...document.querySelectorAll('button')].find(b=>/save as exceptional revision/i.test(b.textContent!))! as HTMLButtonElement;
  assert.ok(save().disabled,'needs necessity and the typed sentence');
  const ex=document.querySelector('[aria-label="Exceptional correction after the period"]')!;
  await set(ex.querySelector('textarea')!,'Result arrived late',dom.window.HTMLTextAreaElement.prototype);assert.ok(save().disabled);
  await set(ex.querySelector('input')!,'wrong sentence',dom.window.HTMLInputElement.prototype);assert.ok(save().disabled,'a wrong sentence is not accepted');
  await set(ex.querySelector('input')!,'I reviewed the changes and confirm this exceptional correction after the edit period',dom.window.HTMLInputElement.prototype);assert.ok(!save().disabled);
  await act(async()=>{save().click();});await act(async()=>{});
  assert.equal(posts.length,1);assert.ok(posts[0].u.endsWith('/revise-exception'));assert.equal(posts[0].b.necessity,'Result arrived late');assert.ok(posts[0].b.acknowledgement.startsWith('I reviewed'));
  assert.ok(!JSON.stringify(posts[0].b).match(/medic|rx|counsel|password/i));
 }finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: a refused revision with a NEWER revision is shown as stale, never as period expiry, and offers no exception',async()=>{
 const previous=globalThis.fetch;let gets=0;
 const base={complaint:'Cough'};
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST')return new Response('{}',{status:409,headers:{'Content-Type':'application/json'}});
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation')){gets++;return json({consultationId:U(8),visitId:U(4),savedBy:U(5),savedAt:'t',content:base,revisionNo:gets>1?1:0,editPeriod:'WITHIN_72H'});}
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:{...visit,encounterStatus:'WITH_DOCTOR'}}]});};
 const h=await mountDoctor('Doctor');try{
  await act(async()=>{});await click('Edit consultation');
  const set=async(el:Element,v:string)=>act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(el,v);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await set([...document.querySelectorAll('section[aria-label="Consultation"] textarea')].find(a=>(a as HTMLTextAreaElement).value==='Cough')!,'Cough 3 days');
  await click('Review changes');await set(document.querySelector('[aria-label="Review of changes"] textarea')!,'fix');
  await act(async()=>{(document.querySelector('[aria-label="Review of changes"] input[type=checkbox]') as HTMLInputElement).click();});
  await click('Save as new revision');await act(async()=>{});
  const txt=document.body.textContent!;
  assert.ok(/changed by another revision after you opened it/.test(txt));assert.ok(!/period is over/.test(txt));
  assert.ok(![...document.querySelectorAll('button')].some(x=>/exceptional/i.test(x.textContent!)));assert.equal(document.querySelector('[aria-label="Exceptional correction after the period"]'),null);
 }finally{await h.close();globalThis.fetch=previous;}
});
const withDoc={...visit,encounterStatus:'WITH_DOCTOR'};
const savedC={consultationId:U(20),visitId:U(4),savedBy:U(9),savedAt:'2026-11-25T10:00:00.000Z',content:{complaint:'Cough'},revisionNo:0,editPeriod:'OPEN'};
test('DOM only: Exit is refused in the UI with a clear message and NO exit request while no consultation is saved',async()=>{
 const previous=globalThis.fetch;const posts:string[]=[];
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push(u);return json({});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation'))return new Response('{}',{status:404,headers:{'Content-Type':'application/json'}});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:withDoc}]});};
 const h=await mountDoctor('Doctor');try{
  await click('Record patient exit');
  assert.deepEqual(posts,[]);
  assert.ok(document.body.textContent!.includes('cannot be recorded before the consultation is saved'));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: with a saved consultation Exit posts once to /visits/exit with only operationId and visitId, then shows the ended status and keeps the correction note',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];let exited=false;
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});exited=true;
   return json({status:'COMMITTED',result:{visitId:U(4),caseId:U(3),clinicDayId:'D',encounterStatus:'EXITED',exitedBy:U(9),exitedAt:'t',authority:'DOCTOR'}});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation/history'))return json({visitId:U(4),consultationId:U(20),revisions:[]});
  if(u.endsWith('/consultation'))return json(savedC);
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:exited?{...withDoc,encounterStatus:'EXITED'}:withDoc}]});};
 const h=await mountDoctor('Doctor');try{
  await click('Record patient exit');await click('Record patient exit').catch(()=>{});
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/visits/exit');
  assert.deepEqual(Object.keys(posts[0].body).sort(),['operationId','visitId']);
  assert.ok(document.body.textContent!.includes('Patient exit recorded'));
  assert.ok(document.body.textContent!.includes('Exited'));
  assert.ok(![...document.querySelectorAll('button')].some(b=>b.textContent==='Record patient exit'));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: Cancel visit needs a written reason, is refused with no request when a consultation is saved, and sends nothing until confirmed',async()=>{
 const previous=globalThis.fetch;const posts:string[]=[];
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push(u);return json({});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation/history'))return json({visitId:U(4),consultationId:U(20),revisions:[]});
  if(u.endsWith('/consultation'))return json(savedC);
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:withDoc}]});};
 const h=await mountDoctor('Doctor');try{
  await click('Cancel visit (Doctor)');
  const confirm=()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Confirm cancel visit') as HTMLButtonElement;
  assert.equal(confirm().disabled,true);
  const ta=[...document.querySelectorAll('label')].find(l=>(l.firstChild?.textContent||'').includes('Reason for cancelling'))!.querySelector('textarea')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(ta,'Entered by mistake');ta.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  assert.equal(confirm().disabled,false);
  await click('Confirm cancel visit');
  assert.deepEqual(posts,[]);
  assert.ok(document.body.textContent!.includes('cannot be cancelled'));
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: with no saved consultation Cancel posts once to /visits/cancel with operationId, visitId and reason, then shows Cancelled and offers no further actions',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];let cancelled=false;
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});cancelled=true;
   return json({status:'COMMITTED',result:{visitId:U(4),caseId:U(3),clinicDayId:'D',encounterStatus:'CANCELLED',cancelledBy:U(9),cancelledAt:'t',reason:'Entered by mistake'}});}
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/consultation'))return new Response('{}',{status:404,headers:{'Content-Type':'application/json'}});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:cancelled?{...withDoc,encounterStatus:'CANCELLED'}:withDoc}]});};
 const h=await mountDoctor('Doctor');try{
  await click('Cancel visit (Doctor)');
  const ta=[...document.querySelectorAll('label')].find(l=>(l.firstChild?.textContent||'').includes('Reason for cancelling'))!.querySelector('textarea')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(ta,'Entered by mistake');ta.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await click('Confirm cancel visit');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/visits/cancel');
  assert.deepEqual(Object.keys(posts[0].body).sort(),['operationId','reason','visitId']);assert.equal(posts[0].body.reason,'Entered by mistake');
  assert.ok(document.body.textContent!.includes('Visit cancelled'));assert.ok(document.body.textContent!.includes('Cancelled'));
  assert.ok(![...document.querySelectorAll('button')].some(b=>/Cancel visit|Record patient exit/.test(b.textContent!)));
 }finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: a case whose only visit today is CANCELLED lets the Doctor start a replacement visit with a new arrival; an active visit still blocks the Start button',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];let status='CANCELLED';
 const arrival={arrivalId:U(6),patientId:U(2),patientName:'Synthetic',patientNumber:'CPN-7',arrivalCondition:'Normal',patientWords:'cough',recordedAt:'t'};
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});status='AWAITING_DOCTOR';
   return json({status:'COMMITTED',result:{visitId:U(7),caseId:U(3),clinicDayId:'D',arrivalId:U(6),arrivalCondition:'Normal',currentComplaint:'cough',encounterStatus:'AWAITING_DOCTOR',protectionState:'OPEN',startedBy:U(9),startedAt:'t'}});}
  if(u==='/arrivals/pending')return json({arrivals:[arrival]});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:{...visit,encounterStatus:status}}]});};
 const h=await mountDoctor('Doctor');try{
  const sel=document.querySelector('select')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype,'value')!.set!.call(sel,U(3));sel.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
  assert.ok(document.body.textContent!.includes('cancelled visit today'));
  const btn=()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Start visit') as HTMLButtonElement;
  assert.equal(btn().disabled,false);
  await click('Start visit');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/visits/start');assert.deepEqual(Object.keys(posts[0].body).sort(),['arrivalId','caseId','operationId']);
  await act(async()=>{});assert.ok(document.body.textContent!.includes('Visit started'));
  assert.equal(btn()?.disabled??true,true);
 }finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: a cancelled visit shows the Doctor-only cancellation record (reason, who, when) read from the server; a failed read shows a plain message',async()=>{
 const previous=globalThis.fetch;let fail=false;const gets:string[]=[];
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/cancellation')){gets.push(u);return fail?new Response('x',{status:404}):json({visitId:U(4),cancelledBy:U(9),cancelledAt:'2026-11-25T17:00:00.000Z',reason:'Entered by mistake',statusBefore:'AWAITING_DOCTOR'});}
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:{...visit,encounterStatus:'CANCELLED'}}]});};
 const h=await mountDoctor('Doctor');try{
  await act(async()=>{});
  assert.deepEqual(gets,['/visits/'+U(4)+'/cancellation']);
  const t=document.body.textContent!;assert.ok(t.includes('Cancellation record (Doctor only)')&&t.includes('Entered by mistake')&&t.includes('25 Nov 2026, 19:00 (Africa/Cairo)'));
 }finally{await h.close();}
 fail=true;const h2=await mountDoctor('Doctor');try{await act(async()=>{});assert.ok(document.body.textContent!.includes('could not be loaded'));}finally{await h2.close();globalThis.fetch=previous;}
});

test('DOM only: the Doctor lists every cancelled visit (repeated cancels, other days) with reason, role, audit reference and Africa/Cairo time',async()=>{
 const previous=globalThis.fetch;
 const row=(i:number,reason:string,at:string)=>({visitId:U(i),caseId:U(3),caseSummary:'Synthetic case',workingDate:'2026-11-2'+i,cancelledBy:U(9),cancelledByRole:'Doctor',cancelledAt:at,reason,statusBefore:'AWAITING_DOCTOR'});
 globalThis.fetch=async(url)=>{const u=String(url);
  if(u==='/arrivals/pending')return json({arrivals:[]});
  if(u.endsWith('/cancelled-visits'))return json({cancelledVisits:[row(5,'Second mistake','2026-11-25T17:00:00.000Z'),row(4,'Entered by mistake','2026-11-24T10:30:00.000Z')]});
  return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:visit}]});};
 const h=await mountDoctor('Doctor');try{
  await act(async()=>{});
  const sec=document.querySelector('section[aria-label="Cancelled visits (Doctor only)"]')!;assert.ok(sec);
  const t=sec.textContent!;assert.ok(t.includes('Second mistake')&&t.includes('Entered by mistake'));
  assert.equal(sec.querySelectorAll('details').length,2);
  assert.ok(t.includes('(Africa/Cairo)')&&t.includes('audit reference: '+U(9))&&t.includes('Cancelled by: Doctor'));
  assert.ok(/19:00|7:00/.test(t),'17:00Z shows as 19:00 Cairo');
 }finally{await h.close();globalThis.fetch=previous;}
});
test('DOM only: Nurse panel never requests the cancelled-visits list',async()=>{
 const previous=globalThis.fetch;const urls:string[]=[];globalThis.fetch=async(url)=>{urls.push(String(url));return json({arrivals:[],cases:[]});};
 const h=await mountDoctor('Nurse');try{await act(async()=>{});assert.ok(!urls.some(u=>/cancel/.test(u)));assert.ok(!document.body.textContent!.includes('Cancelled visits'));}finally{await h.close();globalThis.fetch=previous;}
});

test('DOM only: Nurse exit list shows only name and CPN, exits once with operationId and visitId, then reloads; a 403 shows no exit section',async()=>{
 const previous=globalThis.fetch;const posts:{url:string;body:any}[]=[];let gone=false;
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(o?.method==='POST'){posts.push({url:u,body:JSON.parse(String(o.body))});gone=true;return json({status:'COMMITTED',result:{visitId:U(4),caseId:U(3),clinicDayId:'D',encounterStatus:'EXITED',exitedBy:U(9),exitedAt:'t',authority:'NURSE_EXIT_GRANT'}});}
  if(u==='/operational/arrivals/pending')return json({arrivals:[]});
  if(u==='/visits/exitable')return json({visits:gone?[]:[{visitId:U(4),patientName:'Synthetic Patient',patientNumber:'CPN-9'}]});
  return new Response('x',{status:500});};
 const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<NurseWorkSurface view={{session:{role:'Nurse',csrf:CSRF}} as any} onSignOut={()=>{}} language="en"/>));
  await act(async()=>{});
  assert.ok(document.body.textContent!.includes('Synthetic Patient')&&document.body.textContent!.includes('CPN-9'));
  assert.ok(!/complaint|diagnos(is|e)\b.*:|saved/i.test(document.querySelector('section[aria-label="Patient exit"]')!.textContent!.replace(/Visits whose consultation the Doctor has saved\. No consultation details are shown\./,'')));
  await click('Record patient exit');
  assert.equal(posts.length,1);assert.equal(posts[0].url,'/visits/exit');assert.deepEqual(Object.keys(posts[0].body).sort(),['operationId','visitId']);
  assert.ok(document.body.textContent!.includes('Patient exit recorded'));assert.ok(document.body.textContent!.includes('No visit is ready to exit'));
 }finally{await act(async()=>root.unmount());globalThis.fetch=previous;}
 globalThis.fetch=async(url)=>{const u=String(url);if(u==='/operational/arrivals/pending')return json({arrivals:[]});return new Response('{}',{status:403,headers:{'Content-Type':'application/json'}});};
 const root2=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root2.render(<NurseWorkSurface view={{session:{role:'Nurse',csrf:CSRF}} as any} onSignOut={()=>{}} language="en"/>));await act(async()=>{});
  assert.equal(document.querySelector('section[aria-label="Patient exit"]'),null);
 }finally{await act(async()=>root2.unmount());globalThis.fetch=previous;}
});

// Stage C1: the counter follows the nurse's own grants. Hiding is a convenience; with unreadable grants nothing is hidden.
async function mountCounter(caps:string[]|'unreadable',opts:{pending?:any[];exitable?:any[]|'403';counter?:any|'409'}={}){
 const previous=globalThis.fetch;const pend=opts.pending??[{arrivalId:U(6),patientId:U(2),patientName:'Synthetic',patientNumber:'CPN-7',arrivalCondition:'Moderately Unwell',patientWords:'cough',recordedAt:new Date(Date.now()-7*60000).toISOString()}];
 globalThis.fetch=async(url,o)=>{const u=String(url);
  if(u==='/me/capabilities')return caps==='unreadable'?new Response('x',{status:500}):json({role:'Nurse',capabilities:caps});
  if(u==='/operational/arrivals/pending')return json({arrivals:pend});
  if(u==='/operational/counter')return opts.counter==='409'||opts.counter===undefined?new Response('{}',{status:409,headers:{'Content-Type':'application/json'}}):json(opts.counter);
  if(u==='/visits/exitable')return opts.exitable==='403'||(caps!=='unreadable'&&!caps.includes('EXIT'))?new Response('{}',{status:403,headers:{'Content-Type':'application/json'}}):json({visits:opts.exitable??[{visitId:U(4),patientName:'Exit Person',patientNumber:'CPN-9'}]});
  if(u.endsWith('/cases'))return json({cases:[{caseId:U(3),title:'Synthetic case',openedAt:'2026-11-25T10:00:00Z'}]});
  if(u.includes('/personal-fields'))return new Response('x',{status:500});
  return new Response('x',{status:500});};
 const root=createRoot(document.getElementById('root')!);
 await act(async()=>root.render(<NurseWorkSurface view={{session:{role:'Nurse',csrf:CSRF}} as any} onSignOut={()=>{}} language="en"/>));await act(async()=>{});await act(async()=>{});
 return {close:async()=>{await act(async()=>root.unmount());globalThis.fetch=previous;}};
}
const ALL=['ARRIVAL','PATIENT_DATA_RECORDING','EXIT','DOCTOR_NOTIFICATION','VISIT_START','OPERATIONAL_VIEW','PATIENT_PERSONAL_EDIT'];
test('C1: fully delegated nurse sees waiting and ready-to-exit numbers, tabs, arrival cards with wait minutes and severity',async()=>{
 const h=await mountCounter(ALL);try{
  assert.equal(document.querySelector('[data-testid="tile-waiting"]')!.textContent!.startsWith('1'),true);
  assert.ok(document.querySelector('[data-testid="tile-exit"]')!.textContent!.startsWith('1'));
  assert.ok(document.querySelector('[data-testid="tab-exit"]'));
  const card=document.querySelector('[data-testid="arrival-card"]')!;assert.ok(/7 min wait/.test(card.textContent!)&&card.textContent!.includes('Moderately Unwell'));
  await act(async()=>(card as HTMLElement).click());
  assert.ok(document.querySelector('[data-testid="patient-sheet"]'));assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Record arrival only'));
  assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Start visit'));
 }finally{await h.close();}
});
test('C1: with only the base view grant: no arrival form, no start button, no exit tab or number, read-only notes shown',async()=>{
 const h=await mountCounter(['OPERATIONAL_VIEW']);try{
  assert.equal(document.querySelector('[data-testid="tab-exit"]'),null);assert.equal(document.querySelector('[data-testid="tile-exit"]'),null);
  await act(async()=>(document.querySelector('[data-testid="arrival-card"]') as HTMLElement).click());
  assert.ok(![...document.querySelectorAll('button')].some(b=>b.textContent==='Record arrival only'||b.textContent==='Start visit'));
  assert.ok(document.querySelector('[data-testid="arrival-not-delegated"]'));assert.ok(document.querySelector('[data-testid="start-not-delegated"]'));
  assert.equal(document.querySelector('[data-testid="panel-exit"]'),null);
 }finally{await h.close();}
});
test('C1: only one of arrival or patient-data grants keeps the arrival form hidden; start follows its own grant',async()=>{
 const h=await mountCounter(['OPERATIONAL_VIEW','ARRIVAL','VISIT_START']);try{
  await act(async()=>(document.querySelector('[data-testid="arrival-card"]') as HTMLElement).click());
  assert.ok(document.querySelector('[data-testid="arrival-not-delegated"]'));assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Start visit'));
 }finally{await h.close();}
});
test('C1: without the view grant the counter is an empty "not delegated" page; with unreadable grants nothing is hidden',async()=>{
 let h=await mountCounter(['ARRIVAL','PATIENT_DATA_RECORDING','EXIT']);try{
  assert.ok(document.querySelector('[data-testid="no-view"]'));assert.equal(document.querySelector('[data-testid="counter-strip"]'),null);assert.equal(document.querySelector('input'),null);
 }finally{await h.close();}
 h=await mountCounter('unreadable');try{
  assert.equal(document.querySelector('[data-testid="no-view"]'),null);assert.ok(document.querySelector('[data-testid="tab-exit"]'));
  await act(async()=>(document.querySelector('[data-testid="arrival-card"]') as HTMLElement).click());
  assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent==='Record arrival only'));
 }finally{await h.close();}
});
test('C1: "Me" lists the seven grants as delegated or not delegated',async()=>{
 const h=await mountCounter(['OPERATIONAL_VIEW','EXIT']);try{
  await act(async()=>(document.querySelector('[data-testid="nav-me"]') as HTMLElement).click());
  const t=document.querySelector('[data-testid="me-sheet"]')!.textContent!;
  assert.ok(/Today's view.*Delegated/.test(t)&&/Record patient arrival.*Not delegated/.test(t)&&/Notify the Doctor.*Not delegated/.test(t));
 }finally{await h.close();}
});

test('C1: the counter header has a Light/Dark button that calls the theme toggle (label shows the other theme)',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=async()=>new Response('x',{status:500});let n=0;
 const root=createRoot(document.getElementById('root')!);
 await act(async()=>root.render(<NurseWorkSurface view={{session:{role:'Nurse',csrf:CSRF}} as any} onSignOut={()=>{}} language="en" theme="light" onToggleTheme={()=>{n++;}}/>));await act(async()=>{});
 try{const b=document.querySelector('[data-testid="theme-toggle"]') as HTMLElement;assert.equal(b.textContent,'Dark');await act(async()=>b.click());assert.equal(n,1);}
 finally{await act(async()=>root.unmount());globalThis.fetch=previous;}
});

test('C2: In exam tab and Done today tile show names, CPN and a two-value status; a 409 (no open day) shows neither',async()=>{
 const counter={dayOpen:true,inExam:[{visitId:U(8),patientName:'In Room',patientNumber:'CPN-9',status:'WITH_DOCTOR'},{visitId:U(9),patientName:'Waiting Room',patientNumber:'CPN-10',status:'AWAITING_DOCTOR'}],doneToday:4};
 const h=await mountCounter(ALL,{counter});try{
  assert.ok(document.querySelector('[data-testid="tile-inexam"]')!.textContent!.startsWith('2'));assert.ok(document.querySelector('[data-testid="tile-done"]')!.textContent!.startsWith('4'));
  const panel=document.querySelector('[data-testid="panel-inexam"]')!.textContent!;assert.ok(panel.includes('In Room')&&panel.includes('With the Doctor')&&panel.includes('Awaiting the Doctor')&&panel.includes('CPN-10'));
  assert.ok(document.querySelector('[data-testid="tab-inexam"]'));
 }finally{await h.close();}
 const h2=await mountCounter(ALL);try{assert.equal(document.querySelector('[data-testid="tile-inexam"]'),null);assert.equal(document.querySelector('[data-testid="tile-done"]'),null);assert.equal(document.querySelector('[data-testid="tab-inexam"]'),null);}finally{await h2.close();}
});
test('DOM only: a Case created in the panel above reloads the arrival case list instead of staying on no open case',async()=>{
 const previous=globalThis.fetch;let caseCalls=0;
 globalThis.fetch=async url=>{const u=String(url);
  if(u==='/arrivals/pending')return json({arrivals:[{arrivalId:U(6),patientId:patient.patientId,patientName:'Synthetic',patientNumber:'CPN-7',arrivalCondition:'Normal',patientWords:'cough',recordedAt:'t'}]});
  if(u.includes('/open-cases')){caseCalls++;return json({cases:caseCalls===1?[]:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:null}]});}
  return new Response('x',{status:500});};
 const api={session:async()=>({actorIdentityReference:U(9),role:'Doctor',lifecycle:'ACTIVE',csrf:CSRF}),logout:async()=>{}} as unknown as WebApi;
 const model=new ConnectedPatientSession(api);await model.refresh();const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<ArrivalVisitPanel patient={patient} model={model} language="en" refresh={0}/>));
  assert.ok(document.body.textContent!.includes('No open case. Create the case first.'));
  await act(async()=>root.render(<ArrivalVisitPanel patient={patient} model={model} language="en" refresh={1}/>));
  assert.ok(!document.body.textContent!.includes('No open case. Create the case first.'));
  assert.ok(document.body.textContent!.includes('Synthetic case'));
  const start=[...document.querySelectorAll('button')].find(b=>b.textContent==='Start visit');
  assert.ok(start,'start visit appears once a case is selectable');
  assert.equal(start!.hasAttribute('disabled'),false,'the visit can start now that the case is listed');
 }finally{await act(async()=>root.unmount());model.dispose();globalThis.fetch=previous;}
});
test('DOM only: a live action looks live and a locked one looks locked',async()=>{
 const previous=globalThis.fetch;
 globalThis.fetch=async url=>{const u=String(url);
  if(u==='/arrivals/pending')return json({arrivals:[{arrivalId:U(6),patientId:patient.patientId,patientName:'Synthetic',patientNumber:'CPN-7',arrivalCondition:'Normal',patientWords:'cough',recordedAt:'t'}]});
  if(u.includes('/open-cases'))return json({cases:[{caseId:U(3),problemSummary:'Synthetic case',createdAt:'t',visitToday:null}]});
  return new Response('x',{status:500});};
 const api={session:async()=>({actorIdentityReference:U(9),role:'Doctor',lifecycle:'ACTIVE',csrf:CSRF}),logout:async()=>{}} as unknown as WebApi;
 const model=new ConnectedPatientSession(api);await model.refresh();const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<ArrivalVisitPanel patient={patient} model={model} language="en"/>));
  const start=[...document.querySelectorAll('button')].find(b=>b.textContent==='Start visit')!;
  assert.ok(start,'start visit renders');
  assert.equal(start.hasAttribute('disabled'),false);
  assert.ok(start.className.includes('bg-[color:var(--theme-action-primary)]'),'an enabled action is filled, not a bare border');
  assert.ok(start.className.includes('disabled:opacity-40'),'and it fades when it is locked');
  const record=[...document.querySelectorAll('button')].find(b=>b.textContent==='Record arrival only')!;
  assert.equal(record.hasAttribute('disabled'),true,'no words yet, so arrival stays locked');
 }finally{await act(async()=>root.unmount());model.dispose();globalThis.fetch=previous;}
});
