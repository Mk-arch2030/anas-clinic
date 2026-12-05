import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConnectedPatientSession } from '../integration/connected-patient-session';
import { DoctorSessionProvider } from '../integration/doctor-session-context';
import { createProtectedClinicBoundary, searchInput } from '../integration/clinic-boundary';
import { ClinicApplication } from '../ClinicApplication';
import { PatientDossier } from './PatientDossier';
import { ApiFailure, type WebApi, TEST_ORIGIN } from '../integration/web-api-client';
const id='55555555-5555-4555-8555-555555555555';
const other='66666666-6666-4666-8666-666666666666';
const history={chronicIllnesses:['Synthetic chronic'],knownAllergies:['Synthetic allergy'],surgicalHistory:['Synthetic surgery'],familyHistory:['Synthetic family'],lifestyleNotes:'Synthetic lifestyle'};
const patient={patientId:id,clinicPatientNumber:'CPN-7',name:'Synthetic Patient',dateOfBirth:'1990-02-01',profession:'',phone:'0000',gender:'Male' as const,age:36,pastHistory:history};
const session={actorIdentityReference:other,role:'Doctor' as const,lifecycle:'ACTIVE' as const,csrf:'A'.repeat(43)};
function api(overrides:Partial<WebApi>={}):WebApi {return {session:async()=>session,login:async()=>{},logout:async()=>{},retrieve:async()=>patient,retrieveIntake:async()=>patient,search:async()=>({patients:[patient],hasMore:false}),register:async()=>patient,...overrides};}
async function model(overrides:Partial<WebApi>={}) {const m=new ConnectedPatientSession(api(overrides));await m.refresh();return m;}
test('one original registration surface, all original navigation, no internal login or demo records',async()=>{
 const m=await model();const b=createProtectedClinicBoundary(m);
 const html=renderToStaticMarkup(<ClinicApplication boundary={b}/>);
 assert.equal((html.match(/type="date"/g)??[]).length,1);
 assert.ok(html.includes('Cholecystectomy'));assert.ok(html.includes('Penicillin'));assert.ok(html.includes('Engineer'));
 assert.ok(!html.includes('Server patients'));assert.ok(!html.includes('مرضى الخادم'));assert.ok(!html.includes('type="password"'));assert.ok(!html.includes('CPN-1001'));
 // The Doctor chose seven destinations against the server too, the day register first.
 for(const text of ['سجل اليوم والزيارات','استقبال وتسجيل المرضى','دليل المرضى الشامل'])assert.ok(html.includes(text));
 assert.ok(html.includes('01'),'the day register carries the number 01');
 assert.equal(b.getCurrentClinicDay(),null);assert.deepEqual(b.getState().patients,[]);m.dispose();
});
test('server lookup preserves identity and history, returns no wrong patient or invented registration date',async()=>{
 let requested='';const m=await model({retrieveIntake:async value=>{requested=value;return patient;}});const b=createProtectedClinicBoundary(m);
 await b.search!('CPN-7');const p=await b.retrieve!(id);
 assert.equal(requested,id);assert.deepEqual(p?.pastHistory,history);assert.equal(p?.registeredAt,null);assert.equal(b.getState().retrievedPatientId,id);
 assert.equal(await b.retrieve!(other),null);m.dispose();
 assert.deepEqual(searchInput('7'),['cpn','7']);assert.deepEqual(searchInput('Synthetic Patient'),['name','Synthetic Patient']);
});
test('missing, denied and unavailable retrieval clears authoritative data without local fallback',async()=>{
 for(const [status,kind] of [[404,'not-found'],[403,'forbidden'],[401,'unauthorized'],[503,'unavailable']] as const){
  let fail=false;const m=await model({retrieveIntake:async()=>{if(fail)throw new ApiFailure(status,kind);return patient;}});const b=createProtectedClinicBoundary(m);
  assert.ok(await b.retrieve!(id));fail=true;assert.equal(await b.retrieve!(id),null);assert.deepEqual(b.getState().patients,[]);m.dispose();
 }
});
test('Nurse cannot register or retrieve; unsupported clinical mutations cannot claim local success',async()=>{
 let calls=0;const m=await model({session:async()=>({...session,role:'Nurse'}),register:async()=>{calls++;return patient;},retrieveIntake:async()=>{calls++;return patient;}});
 const b=createProtectedClinicBoundary(m);assert.equal(b.blocked(),true);assert.equal(await b.retrieve!(id),null);
 assert.equal(await b.registerPatient({...patient,dateOfBirth:patient.dateOfBirth}),null);assert.equal(calls,0);
 for(const action of [()=>b.resetToSeed(),()=>b.setActorRole('Doctor'),()=>b.openNewClinicDay('Doctor'),()=>b.closeClinicDay('Doctor'),()=>b.recordArrivalAndVisit({}),()=>b.updateEncounter('x',{},'Doctor'),()=>b.authorizePrescription('x','Doctor'),()=>b.recordVisitExit('x','Doctor'),()=>b.completeCase('x','Doctor')])assert.throws(action,/not connected/);
 m.dispose();
});
test('unknown registration outcome blocks retry after refresh and clears exposed patient state',async()=>{
 let calls=0;const m=await model({register:async()=>{calls++;throw new ApiFailure(0,'unavailable');}});const b=createProtectedClinicBoundary(m);
 const input={name:'Synthetic',dateOfBirth:'1990-02-01',profession:'',phone:'0000',gender:'Male' as const,pastHistory:history};
 assert.equal(await b.registerPatient(input),null);await m.refresh();assert.equal(await b.registerPatient(input),null);assert.equal(calls,1);assert.deepEqual(b.getState().patients,[]);m.dispose();
});
test('dossier distinguishes uncaptured history from known empty fields and unavailable clinical counts',()=>{
 const props={cases:[],visits:[],actorRole:'Doctor' as const,language:'en' as const,onOpenConsultation:()=>{},onCompleteCase:()=>{},onStartNewVisitForCase:()=>{},onPrintPrescription:()=>{}};
 const unknown=renderToStaticMarkup(<PatientDossier {...props} clinicalUnavailable patient={{...patient,pastHistory:null,registeredAt:null,dateOfBirth:null}}/>);
 assert.ok(unknown.includes('Past history was not captured'));assert.ok(!unknown.includes('No known allergies'));assert.ok(unknown.includes('Not recorded'));
 const known=renderToStaticMarkup(<PatientDossier {...props} clinicalUnavailable patient={{...patient,registeredAt:null}}/>);
 for(const value of Object.values(history).flat())assert.ok(known.includes(value));
});
const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:TEST_ORIGIN,pretendToBeVisual:true});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true});
const {createRoot}=await import('react-dom/client');
async function mount(m:ConnectedPatientSession){
 const root=createRoot(document.getElementById('root')!);
 await act(async()=>{root.render(<DoctorSessionProvider model={m}><ClinicApplication boundary={createProtectedClinicBoundary(m)}/></DoctorSessionProvider>);});
 return async()=>{await act(async()=>root.unmount());m.dispose();};
}
async function fill(){
 const inputs=[...document.querySelectorAll<HTMLInputElement>('form input')];
 assert.equal(inputs.length,9);
 const values=['Synthetic Patient','0000','1990-02-01','','Synthetic chronic','Synthetic allergy','Synthetic surgery','Synthetic family','Synthetic lifestyle'];
 await act(async()=>{inputs.forEach((input,i)=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(input,values[i]);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});});
}
async function submit(){await act(async()=>{document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));});}
test('original form waits for full response, blocks duplicate submit and round-trips every history field',async()=>{
 let resolve!:(p:typeof patient)=>void;let calls=0;let submitted:unknown;
 const pending=new Promise<typeof patient>(yes=>{resolve=yes;});
 const m=await model({register:async input=>{calls++;submitted=input;return pending;}});const close=await mount(m);
 try{
  await fill();await submit();await submit();assert.equal(calls,1);assert.ok(document.querySelector('fieldset')!.disabled);
  assert.ok(!document.body.textContent!.includes('تم إنشاء ملف المريض بنجاح'));
  assert.deepEqual((submitted as {pastHistory:unknown}).pastHistory,history);
  assert.equal((submitted as {profession:string}).profession,'');
  await act(async()=>{resolve(patient);await pending;});
  assert.ok(document.body.textContent!.includes('CPN-7'));assert.ok(document.body.textContent!.includes('تم إنشاء ملف المريض بنجاح'));
 }finally{await close();}
});
test('original form retains draft on validation error; lookup mode retrieves server patient before dossier',async()=>{
 const m=await model({register:async()=>{throw new ApiFailure(400,'invalid');}});const close=await mount(m);
 try{
  await fill();await submit();assert.equal(document.querySelector<HTMLInputElement>('form input')!.value,'Synthetic Patient');assert.equal(document.querySelector('fieldset')!.disabled,false);
  const button=[...document.querySelectorAll('button')].find(b=>b.textContent!.includes('مريض مسجل'));
  // Original lookup label is kept; locate its icon-independent segmented second button.
  const lookup=button??document.querySelectorAll('.max-w-4xl > div:first-child button')[1];assert.ok(lookup);
  await act(async()=>lookup!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})));
  const input=document.querySelector<HTMLInputElement>('form input')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(input,'CPN-7');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
  await submit();assert.ok(document.body.textContent!.includes('Synthetic Patient'));
  const result=[...document.querySelectorAll('button')].find(b=>b.textContent!.includes('Synthetic Patient'));assert.ok(result);
  await act(async()=>result!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})));
  assert.ok(document.body.textContent!.includes('CPN-7'));assert.ok(document.querySelector('fieldset')!.disabled);
 }finally{await close();}
});
test('protected App never loads browser store and shared logout removes authoritative data',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');let access=0;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){access++;throw new Error('Protected mode accessed browser storage');}});
 const {default:App}=await import('../App');const m=await model();const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<DoctorSessionProvider model={m}><App/></DoctorSessionProvider>));
  assert.equal(access,0);const b=createProtectedClinicBoundary(m);await act(async()=>{await b.retrieve!(id);});assert.equal(b.getState().patients[0]?.patientId,id);
  await act(async()=>{await m.logout();});assert.deepEqual(b.getState().patients,[]);assert.equal(access,0);
 }finally{await act(async()=>root.unmount());m.dispose();if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else Reflect.deleteProperty(globalThis,'localStorage');}
});
test('real external gate renders entrance first, then original clinic, and locks on logout',async()=>{
 const {OuterDoctorGate}=await import('./OuterDoctorGate');const {default:App}=await import('../App');
 let authenticated=false;let loginCalls=0;const oldFetch=globalThis.fetch;
 globalThis.fetch=(async(url:unknown)=>{
  const path=String(url);
  if(path==='/auth/login'){authenticated=true;loginCalls++;return new Response('{"authenticated":true}',{headers:{'Content-Type':'application/json'}});}
  if(path==='/auth/logout'){authenticated=false;return new Response(null,{status:204});}
  if(path==='/auth/session')return authenticated?new Response(JSON.stringify(session),{headers:{'Content-Type':'application/json'}}):new Response('{}',{status:401});
  throw new Error('Unexpected gate request');
 }) as typeof fetch;
 const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>{root.render(<OuterDoctorGate><App/></OuterDoctorGate>);await new Promise(setImmediate);});
  assert.ok(document.querySelector('[data-roby-gate="outside"]'));assert.equal(document.querySelector('input[type="date"]'),null);
  const inputs=[...document.querySelectorAll<HTMLInputElement>('form input')];
  await act(async()=>{inputs.forEach((input,i)=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(input,i===0?'DR/MK_ROBY':'Synthetic-only-test-key');input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});});
  await submit();assert.equal(loginCalls,1);assert.ok(document.querySelector('[data-roby-gate="inside"]'));assert.ok(document.querySelector('input[type="date"]'));
  const lock=[...document.querySelectorAll('button')].find(b=>b.textContent!.includes('إغلاق العيادة'));assert.ok(lock);
  await act(async()=>lock!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})));
  const yes=[...document.querySelectorAll('button')].find(b=>b.textContent!.includes('نعم، اقفل'));assert.ok(yes,'exit asks for confirmation first');
  await act(async()=>{yes!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));await new Promise(setImmediate);});
  assert.ok(document.querySelector('[data-roby-gate="outside"]'));assert.equal(document.querySelector('input[type="date"]'),null);
 }finally{await act(async()=>root.unmount());globalThis.fetch=oldFetch;}
});
test('demo origin keeps original seeded workflows and local persistence without duplicate registration navigation',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage});
 const {default:DemoClinic}=await import('../DemoClinic');const root=createRoot(document.getElementById('root')!);
 try{
  await act(async()=>root.render(<DemoClinic/>));
  assert.ok(document.body.textContent!.includes('Ahmed Hassan'));assert.ok(!document.body.textContent!.includes('مرضى الخادم'));
  assert.ok([...document.querySelectorAll('button')].some(b=>b.textContent!.includes('Reset Data')));
  const intake=[...document.querySelectorAll('nav button')].find(b=>b.textContent!.includes('استقبال'));assert.ok(intake);
  await act(async()=>intake!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})));
  assert.equal(document.querySelectorAll('input[type="date"]').length,1);
  assert.equal(document.querySelector('fieldset')!.disabled,false);
 }finally{await act(async()=>root.unmount());if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});

test('SRR-01: verified browser resume preserves an unsaved clinic draft', async () => {
  const { OuterDoctorGate } = await import('./OuterDoctorGate');
  const { default: App } = await import('../App');
  const oldFetch = globalThis.fetch;
  let reads = 0;
  let release!: () => void;
  let pending = false;
  const held = new Promise<void>(resolve => { release = resolve; });

  globalThis.fetch = (async (url: unknown) => {
    const path = String(url);
    if (path === '/auth/session') {
      reads++;
      if (pending) await held;
      return new Response(JSON.stringify(session), {
        headers: { 'Content-Type': 'application/json' }
      });
    }
    throw new Error('Unexpected request: ' + path);
  }) as typeof fetch;

  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => {
      root.render(<OuterDoctorGate><App /></OuterDoctorGate>);
    });
    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    const draft = document.querySelector<HTMLInputElement>('form input')!;
    assert.ok(draft);
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!
        .set!.call(draft, 'Unsaved Resume Patient');
      draft.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.equal(draft.value, 'Unsaved Resume Patient');

    pending = true;
    const before = reads;
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event('focus'));
      await new Promise<void>(resolve => setImmediate(resolve));
    });
    assert.ok(reads > before, 'focus must trigger server reconciliation');
    // Approved change (Hamo, Dec 3 2026): a background re-check of an already verified session keeps the same screen and
    // draft; mutations stay blocked until the server confirms. A 401 or unreachable server still closes the clinic (below).
    assert.ok(
      document.querySelector('[data-roby-gate="inside"]'),
      'clinic stays mounted during a background re-check of a verified session'
    );
    assert.equal(document.querySelector<HTMLInputElement>('form input')?.value, 'Unsaved Resume Patient');

    await act(async () => { release(); await held; });
    assert.ok(document.querySelector('[data-roby-gate="inside"]'));
    assert.equal(
      document.querySelector<HTMLInputElement>('form input')?.value,
      'Unsaved Resume Patient',
      'verified resume must preserve the unsaved draft'
    );
  } finally {
    release();
    await act(async () => root.unmount());
    globalThis.fetch = oldFetch;
  }
});

test('SRR-01: changed verified doctor cannot recover previous doctor draft', async () => {
  const { OuterDoctorGate } = await import('./OuterDoctorGate');
  const { default: App } = await import('../App');
  const oldFetch = globalThis.fetch;
  let currentActor = session.actorIdentityReference;

  globalThis.fetch = (async (url: unknown) => {
    if (String(url) === '/auth/session') {
      return new Response(
        JSON.stringify({ ...session, actorIdentityReference: currentActor }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }
    throw new Error('Unexpected request: ' + String(url));
  }) as typeof fetch;

  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => {
      root.render(<OuterDoctorGate><App /></OuterDoctorGate>);
    });

    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    const draft = document.querySelector<HTMLInputElement>('form input')!;
    assert.ok(draft);

    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype, 'value'
      )!.set!.call(draft, 'Private Doctor A Draft');

      draft.dispatchEvent(
        new dom.window.Event('input', { bubbles: true })
      );
    });

    assert.equal(draft.value, 'Private Doctor A Draft');

    currentActor = '77777777-7777-4777-8777-777777777777';

    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event('focus'));
      await new Promise<void>(resolve => setImmediate(resolve));
    });

    assert.ok(
      document.querySelector('[data-roby-gate="inside"]'),
      'new doctor must be independently verified'
    );

    assert.equal(
      document.querySelector<HTMLInputElement>('form input')?.value,
      '',
      'previous doctor draft must not appear for a different doctor'
    );
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = oldFetch;
  }
});

test('SRR-01: 401 destroys draft before same doctor returns', async () => {
  const { OuterDoctorGate } = await import('./OuterDoctorGate');
  const { default: App } = await import('../App');
  const oldFetch = globalThis.fetch;
  let authorized = true;

  globalThis.fetch = (async (url: unknown) => {
    if (String(url) === '/auth/session') {
      return authorized
        ? new Response(JSON.stringify(session), {
            headers: { 'Content-Type': 'application/json' }
          })
        : new Response('{}', { status: 401 });
    }
    throw new Error('Unexpected request: ' + String(url));
  }) as typeof fetch;

  const root = createRoot(document.getElementById('root')!);

  try {
    await act(async () => {
      root.render(<OuterDoctorGate><App /></OuterDoctorGate>);
    });

    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    const draft = document.querySelector<HTMLInputElement>('form input')!;
    assert.ok(draft);

    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype, 'value'
      )!.set!.call(draft, 'Draft Before 401');

      draft.dispatchEvent(
        new dom.window.Event('input', { bubbles: true })
      );
    });

    assert.equal(draft.value, 'Draft Before 401');

    authorized = false;

    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event('focus'));
      await new Promise<void>(resolve => setImmediate(resolve));
    });

    assert.ok(
      document.querySelector('[data-roby-gate="outside"]'),
      '401 must lock the clinic'
    );

    assert.equal(
      document.querySelector('[data-roby-gate="inside"]'),
      null,
      'clinic must be absent after 401'
    );

    authorized = true;

    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event('focus'));
      await new Promise<void>(resolve => setImmediate(resolve));
    });

    assert.ok(
      document.querySelector('[data-roby-gate="inside"]'),
      'same doctor must be verified again'
    );

    assert.equal(
      document.querySelector<HTMLInputElement>('form input')?.value,
      '',
      '401 must permanently invalidate the previous draft'
    );
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = oldFetch;
  }
});

test('SRR-01: explicit logout destroys draft before same doctor logs in again', async () => {
  const { OuterDoctorGate } = await import('./OuterDoctorGate');
  const { default: App } = await import('../App');
  const oldFetch = globalThis.fetch;
  let authenticated = false;
  let logoutCalls = 0;

  globalThis.fetch = (async (url: unknown) => {
    const path = String(url);

    if (path === '/auth/login') {
      authenticated = true;
      return new Response('{"authenticated":true}', {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (path === '/auth/logout') {
      logoutCalls++;
      authenticated = false;
      return new Response(null, { status: 204 });
    }

    if (path === '/auth/session') {
      return authenticated
        ? new Response(JSON.stringify(session), {
            headers: { 'Content-Type': 'application/json' }
          })
        : new Response('{}', { status: 401 });
    }

    throw new Error('Unexpected request: ' + path);
  }) as typeof fetch;

  const root = createRoot(document.getElementById('root')!);

  const login = async () => {
    const inputs = [...document.querySelectorAll<HTMLInputElement>('form input')];

    assert.ok(inputs.length >= 2, 'login inputs must exist');

    await act(async () => {
      inputs.forEach((input, i) => {
        Object.getOwnPropertyDescriptor(
          dom.window.HTMLInputElement.prototype, 'value'
        )!.set!.call(
          input,
          i === 0 ? 'DR/MK_ROBY' : 'Synthetic-only-test-key'
        );
        input.dispatchEvent(
          new dom.window.Event('input', { bubbles: true })
        );
      });
    });

    await submit();
    assert.ok(document.querySelector('[data-roby-gate="inside"]'));
  };

  try {
    await act(async () => {
      root.render(<OuterDoctorGate><App /></OuterDoctorGate>);
      await new Promise<void>(resolve => setImmediate(resolve));
    });

    assert.ok(document.querySelector('[data-roby-gate="outside"]'));

    await login();

    const draft = document.querySelector<HTMLInputElement>('form input')!;
    assert.ok(draft);

    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype, 'value'
      )!.set!.call(draft, 'Draft Before Explicit Logout');

      draft.dispatchEvent(
        new dom.window.Event('input', { bubbles: true })
      );
    });

    assert.equal(draft.value, 'Draft Before Explicit Logout');

    const lock = [...document.querySelectorAll('button')].find(
      button => button.textContent!.includes('إغلاق العيادة')
    );

    assert.ok(lock);

    await act(async () => {
      lock!.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true })
      );
    });
    const confirmYes = [...document.querySelectorAll('button')].find(b => b.textContent!.includes('نعم، اقفل'));
    assert.ok(confirmYes, 'exit asks for confirmation first');
    await act(async () => {
      confirmYes!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    });

    assert.equal(logoutCalls, 1);
    assert.ok(document.querySelector('[data-roby-gate="outside"]'));

    await login();

    assert.equal(
      document.querySelector<HTMLInputElement>('form input')?.value,
      '',
      'explicit logout must invalidate the previous draft'
    );
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = oldFetch;
  }
});

test('SRR-01: batched input changes preserve every draft field on resume', async () => {
  const { OuterDoctorGate } = await import('./OuterDoctorGate');
  const { default: App } = await import('../App');
  const oldFetch = globalThis.fetch;

  globalThis.fetch = (async (url: unknown) => {
    if (String(url) === '/auth/session') {
      return new Response(JSON.stringify(session), {
        headers: { 'Content-Type': 'application/json' }
      });
    }
    throw new Error('Unexpected request: ' + String(url));
  }) as typeof fetch;

  const root = createRoot(document.getElementById('root')!);

  try {
    await act(async () => {
      root.render(<OuterDoctorGate><App /></OuterDoctorGate>);
    });

    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    const inputs = [...document.querySelectorAll<HTMLInputElement>('form input')];
    const name = inputs[0];
    const phone = inputs[1];

    assert.ok(name, 'name input must exist');
    assert.ok(phone, 'phone input must exist');

    await act(async () => {
      for (const [input, value] of [
        [name, 'Batched Draft Patient'],
        [phone, '01012345678']
      ] as const) {
        Object.getOwnPropertyDescriptor(
          dom.window.HTMLInputElement.prototype, 'value'
        )!.set!.call(input, value);

        input.dispatchEvent(
          new dom.window.Event('input', { bubbles: true })
        );
      }
    });

    assert.equal(name.value, 'Batched Draft Patient');
    assert.equal(phone.value, '01012345678');

    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event('focus'));
      await new Promise<void>(resolve => setImmediate(resolve));
    });

    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    const restored = [...document.querySelectorAll<HTMLInputElement>('form input')];

    assert.equal(
      restored[0]?.value,
      'Batched Draft Patient',
      'batched name must survive session verification'
    );

    assert.equal(
      restored[1]?.value,
      '01012345678',
      'batched phone must survive session verification'
    );
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = oldFetch;
  }
});


test('SRR-01: successful registration isolates the next patient draft', async () => {
  const { OuterDoctorGate } = await import('./OuterDoctorGate');
  const { default: App } = await import('../App');
  const oldFetch = globalThis.fetch;
  let registrationCalls = 0;

  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    const path = String(url);

    if (path === '/auth/session') {
      return new Response(JSON.stringify(session), {
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (path === '/patients/intake' && init?.method === 'POST') {
      registrationCalls++;
      const request = JSON.parse(String(init.body));
      assert.equal(request.name, 'First Synthetic Patient');
      assert.equal(request.phone, '01011111111');

      return new Response(JSON.stringify({
        patient_id: id,
        clinic_patient_number: 'CPN-7',
        name: request.name,
        date_of_birth: request.dateOfBirth,
        profession: request.profession,
        phone: request.phone,
        gender: request.gender,
        age: 36,
        pastHistory: request.pastHistory
      }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    throw new Error('Unexpected request: ' + path);
  }) as typeof fetch;

  const root = createRoot(document.getElementById('root')!);

  const change = (input: HTMLInputElement, value: string) => {
    Object.getOwnPropertyDescriptor(
      dom.window.HTMLInputElement.prototype, 'value'
    )!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };

  try {
    await act(async () => {
      root.render(<OuterDoctorGate><App /></OuterDoctorGate>);
    });

    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    let inputs = [...document.querySelectorAll<HTMLInputElement>('form input')];
    assert.ok(inputs.length >= 9);

    await act(async () => {
      change(inputs[0], 'First Synthetic Patient');
      change(inputs[1], '01011111111');
      change(inputs[2], '1990-02-01');
      change(inputs[4], 'First synthetic chronic history');
    });

    await submit();

    assert.equal(registrationCalls, 1, 'registration must complete once');

    assert.ok(
      document.body.textContent!.includes('CPN-7'),
      'successful registration must show the patient receipt'
    );
    assert.equal(
      document.querySelectorAll('form input').length,
      0,
      'registration success replaces the input form'
    );

    const newPatientButton = document.querySelector<HTMLButtonElement>(
      '.max-w-4xl > div:first-child button'
    );
    assert.ok(newPatientButton, 'new-patient mode button must exist');

    await act(async () => {
      newPatientButton.dispatchEvent(
        new dom.window.MouseEvent('click', { bubbles: true })
      );
    });

    inputs = [...document.querySelectorAll<HTMLInputElement>('form input')];
    assert.ok(inputs.length >= 9, 'new-patient form must reopen');
    assert.equal(inputs[0].value, '', 'successful registration clears name');
    assert.equal(inputs[1].value, '', 'successful registration clears phone');
    assert.equal(inputs[4].value, '', 'successful registration clears history');

    await act(async () => {
      change(inputs[0], 'Second Synthetic Patient');
    });

    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event('focus'));
      await new Promise<void>(resolve => setImmediate(resolve));
    });

    assert.ok(document.querySelector('[data-roby-gate="inside"]'));

    const restored = [
      ...document.querySelectorAll<HTMLInputElement>('form input')
    ];

    assert.equal(restored[0]?.value, 'Second Synthetic Patient');
    assert.equal(restored[1]?.value, '', 'previous phone must not return');
    assert.equal(restored[2]?.value, '', 'previous birth date must not return');
    assert.equal(restored[4]?.value, '', 'previous history must not return');
  } finally {
    await act(async () => root.unmount());
    globalThis.fetch = oldFetch;
  }
});
test('connected case and arrival panels render in the patient file tab only; reminder stays global', async () => {
  const m = await model();
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => {
      root.render(<DoctorSessionProvider model={m}><ClinicApplication boundary={createProtectedClinicBoundary(m)} sessionNotice={() => <div data-testid="session-notice">SN</div>} casePanel={() => <div data-testid="case-panel">CP</div>} /></DoctorSessionProvider>);
    });
    const tab = (label: string) => {
      const found = [...document.querySelectorAll('button')].find(b => b.textContent!.includes(label));
      assert.ok(found, 'tab button: ' + label);
      return found;
    };
    const click = async (label: string) => act(async () => tab(label).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    // Default tab (daily census): no case panel, no grants box, reminder visible.
    assert.equal(document.querySelector('[data-testid="case-panel"]'), null);
    assert.equal(document.querySelector('[aria-label="صلاحيات الممرض"]'), null);
    assert.ok(document.querySelector('[data-testid="session-notice"]'));
    assert.ok(!document.body.textContent!.includes('المتصل بالخادم:'), 'long capabilities text must not sit above every tab');
    // Patient file tab: panels appear.
    await click('الملف الطبي السريري');
    assert.ok(document.querySelector('[data-testid="case-panel"]'));
    assert.ok(document.querySelector('[data-testid="session-notice"]'));
    assert.ok(!document.body.textContent!.includes('المتصل بالخادم:'), 'capabilities text does not belong in the dossier');
    // Consultation tab only points to the system tab now; panels stay in the dossier.
    await click('جلسة الكشف والروشتة');
    assert.equal(document.querySelector('[data-testid="case-panel"]'), null);
    assert.ok(!document.body.textContent!.includes('المتصل بالخادم:'), 'capabilities text moved to the system tab');
    assert.equal(document.querySelector('[aria-label="صلاحيات الممرض"]'), null);
    // System instructions tab is last in the bar and holds the capabilities text, instructions and grants box.
    const navButtons = [...document.querySelectorAll('nav button')];
    assert.ok(navButtons.at(-1)!.textContent!.includes('تعليمات النظام'), 'system tab stays last');
    await click('تعليمات النظام');
    assert.equal(document.querySelector('[data-testid="case-panel"]'), null);
    assert.ok(document.body.textContent!.includes('المتصل بالخادم:'), 'capabilities text lives in the system tab');
    assert.ok(document.body.textContent!.includes('لا توجد نسخة احتياطية'), 'clarifications are rendered');
    assert.equal(document.querySelector('[aria-label="صلاحيات الممرض"]'), null, 'grants box moved to the staff tab');
    // Staff tab: Doctor-only, sits before the system tab, holds the grants box.
    assert.ok(navButtons.at(-2)!.textContent!.includes('إدارة العيادة والطاقم'), 'staff tab sits just before system tab');
    await click('إدارة العيادة والطاقم');
    assert.ok(document.querySelector('[data-testid="staff-management"]'));
    assert.ok(document.querySelector('[aria-label="صلاحيات الممرض"]'), 'grants box lives in the staff tab');
    assert.ok(document.body.textContent!.includes('سلطات سيادية'), 'sovereign limits shown');
    // Destination 01 is the day register, offered against the server as well. It has no server read for the
    // day's visits yet, so every counter renders a dash: never a zero the screen cannot stand behind.
    assert.equal(navButtons.length, 7, 'seven destinations against the server');
    assert.ok(navButtons[0].textContent!.startsWith('01'), 'the day register is destination 01');
    assert.ok(navButtons[0].textContent!.includes('سجل اليوم والزيارات'));
    assert.ok(navButtons[6].textContent!.startsWith('07'), 'the system instructions are destination 07');
    await click('سجل اليوم والزيارات');
    assert.ok(document.body.textContent!.includes('بيانات الزيارات غير متاحة من الخادم بعد'), 'the day register says the visits are not on the server yet');
    assert.ok(!document.body.textContent!.includes('0 الزيارات المسجلة'), 'the day register never shows a zero it cannot stand behind');
    for (const label of ['استقبال وتسجيل المرضى', 'دليل المرضى الشامل']) {
      await click(label);
      assert.equal(document.querySelector('[data-testid="case-panel"]'), null, label);
      assert.equal(document.querySelector('[aria-label="صلاحيات الممرض"]'), null, label);
      assert.ok(document.querySelector('[data-testid="session-notice"]'), label);
      assert.ok(!document.body.textContent!.includes('المتصل بالخادم:'), label);
    }
  } finally {
    await act(async () => root.unmount());
    m.dispose();
  }
});

test('grants box shows a retry button and the failure kind when permissions cannot load', async () => {
  const { NurseGrantsPanel } = await import('./NurseGrantsPanel');
  let loads = 0;
  const boundary: any = { nurseGrants: { get: () => null, failure: () => 'unavailable', load: async () => { loads++; }, change: async () => {} } };
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<NurseGrantsPanel boundary={boundary} language="ar" />); });
    assert.ok(document.body.textContent!.includes('تعذر تحميل الصلاحيات'));
    assert.ok(document.querySelector('[data-testid="grants-failure-kind"]')!.textContent!.includes('الخادم غير متاح'));
    const retry = [...document.querySelectorAll('button')].find(b => b.textContent!.includes('إعادة المحاولة'));
    assert.ok(retry);
    const before = loads;
    await act(async () => retry!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    assert.equal(loads, before + 1);
  } finally { await act(async () => root.unmount()); }
});

test('A1: staff tab shows the Nurse card with label and status, and a retry button when loading fails', async () => {
  const { StaffManagement } = await import('./StaffManagement');
  let calls = 0;
  const ok: any = { staff: { loadNurses: async () => ({ nurses: [{ nurseId: '11111111-1111-4111-8111-111111111111', loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true }], limit: 2 }) }, nurseGrants: { get: () => null, load: async () => {}, change: async () => {} } };
  const bad: any = { staff: { loadNurses: async () => { calls++; throw new Error('x'); } }, nurseGrants: { get: () => null, load: async () => {}, change: async () => {} } };
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StaffManagement boundary={ok} language="ar" />); await new Promise(r => setTimeout(r, 20)); });
    assert.ok(document.querySelector('[data-testid="nurse-card"]')!.textContent!.includes('MR_ROBY'));
    assert.equal(document.querySelector('[data-testid="nurse-status"]')!.textContent, 'نشط');
    await act(async () => { root.render(<StaffManagement key="bad" boundary={bad} language="ar" />); await new Promise(r => setTimeout(r, 20)); });
    assert.ok(document.querySelector('[data-testid="nurse-card"]')!.textContent!.includes('تعذر تحميل حساب الممرض'));
    const retry = [...document.querySelectorAll('[data-testid="nurse-card"] button')].find(b => b.textContent!.includes('إعادة المحاولة'));
    assert.ok(retry, 'retry button');
    await act(async () => { retry!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 20)); });
    assert.equal(calls, 3, 'retry asks again (the Add nurse button also reads the list once on load)');
  } finally { await act(async () => root.unmount()); }
});

test('A2: turning Nurse sign-in off needs a confirm click, on is one click, a failure shows an error and keeps the old state', async () => {
  const { StaffManagement } = await import('./StaffManagement');
  const calls: boolean[] = []; let fail = false;
  const b: any = { staff: { loadNurses: async () => ({ nurses: [{ nurseId: '11111111-1111-4111-8111-111111111111', loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true }], limit: 2 }),
    setNurseSignIn: async (e: boolean) => { calls.push(e); if (fail) throw new Error('x'); return { loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: e }; } },
    nurseGrants: { get: () => null, load: async () => {}, change: async () => {} } };
  const click = async (el: Element | undefined) => { assert.ok(el); await act(async () => { el!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 20)); }); };
  const btn = (t: string) => [...document.querySelectorAll('[data-testid="nurse-card"] button')].find(x => x.textContent!.includes(t));
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StaffManagement boundary={b} language="ar" />); await new Promise(r => setTimeout(r, 20)); });
    await click(btn('إيقاف دخول الممرض'));
    assert.deepEqual(calls, [], 'first click only asks to confirm');
    await click(btn('إلغاء')); assert.deepEqual(calls, []);
    await click(btn('إيقاف دخول الممرض')); fail = true; await click(btn('تأكيد الإيقاف'));
    assert.deepEqual(calls, [false]);
    assert.ok(document.querySelector('[data-testid="nurse-card"]')!.textContent!.includes('لم يتم التغيير'));
    assert.equal(document.querySelector('[data-testid="nurse-status"]')!.textContent, 'نشط', 'old state kept on failure');
    fail = false; await click(btn('تأكيد الإيقاف'));
    assert.equal(document.querySelector('[data-testid="nurse-status"]')!.textContent, 'معطّل');
    await click(btn('تشغيل دخول الممرض'));
    assert.deepEqual(calls, [false, false, true]);
    assert.equal(document.querySelector('[data-testid="nurse-status"]')!.textContent, 'نشط');
  } finally { await act(async () => root.unmount()); }
});

test('B1/B2: with two nurses the staff tab lists both; with none it says so', async () => {
  const { StaffManagement } = await import('./StaffManagement');
  const mk = (nurses: any[]): any => ({ staff: { loadNurses: async () => ({ nurses, limit: 2 }), setNurseSignIn: async () => { throw new Error('single-nurse switch must not be called'); } }, nurseGrants: { get: () => null, load: async () => {}, change: async () => {} } });
  const two = [{ nurseId: '11111111-1111-4111-8111-111111111111', loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true },
    { nurseId: '22222222-2222-4222-8222-222222222222', loginLabel: 'MS_NOUR', lifecycle: 'ACTIVE', signInEnabled: false }];
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StaffManagement boundary={mk(two)} language="ar" />); await new Promise(r => setTimeout(r, 20)); });
    const list = document.querySelector('[data-testid="nurse-list"]')!;
    assert.ok(list.textContent!.includes('MR_ROBY') && list.textContent!.includes('MS_NOUR') && list.textContent!.includes('2 من 2'));
    assert.equal(document.querySelector('[data-testid="nurse-signin-toggle"]'), null);
    await act(async () => { root.render(<StaffManagement key="none" boundary={mk([])} language="ar" />); await new Promise(r => setTimeout(r, 20)); });
    assert.ok(document.querySelector('[data-testid="nurse-card"]')!.textContent!.includes('لا يوجد ممرض بعد'));
  } finally { await act(async () => root.unmount()); }
});

test('B2: each nurse row has its own switch (confirm to disable) and its own permissions, using that nurse id', async () => {
  const { StaffManagement } = await import('./StaffManagement');
  const calls: string[] = [];
  const two = [{ nurseId: '11111111-1111-4111-8111-111111111111', loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true },
    { nurseId: '22222222-2222-4222-8222-222222222222', loginLabel: 'MS_NOUR', lifecycle: 'ACTIVE', signInEnabled: false }];
  const b: any = { staff: { loadNurses: async () => ({ nurses: two, limit: 2 }), setNurseSignIn: async () => { throw new Error('no'); },
    setNurseSignInFor: async (id: string, enabled: boolean) => { calls.push('signin:' + id.slice(0, 1) + ':' + enabled); return { loginLabel: 'MS_NOUR', lifecycle: 'ACTIVE', signInEnabled: enabled }; },
    loadGrantsFor: async (id: string) => { calls.push('load:' + id.slice(0, 1)); return { mode: 'LIMITED', capabilities: ['EXIT'], version: 5 }; },
    changeGrantFor: async (id: string, a: string, c: string, v: number) => { calls.push(`grant:${id.slice(0, 1)}:${a}:${c}:${v}`); return { mode: 'LIMITED', capabilities: ['EXIT', c], version: v + 1 }; } },
    nurseGrants: { get: () => null, load: async () => {}, change: async () => {} } };
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StaffManagement boundary={b} language="en" />); await new Promise(r => setTimeout(r, 20)); });
    const rows = document.querySelectorAll('[data-testid="nurse-row"]'); assert.equal(rows.length, 2);
    // second nurse is off: turning on is one click, calls only that nurse
    await act(async () => { (rows[1].querySelector('[data-testid="nurse-row-toggle"]') as HTMLElement).click(); await new Promise(r => setTimeout(r, 20)); });
    assert.deepEqual(calls, ['signin:2:true']);
    // first nurse is on: turning off needs a confirm
    await act(async () => { (rows[0].querySelector('[data-testid="nurse-row-toggle"]') as HTMLElement).click(); });
    assert.deepEqual(calls, ['signin:2:true']); assert.ok(rows[0].querySelector('[role="alertdialog"]'));
    // permissions of the first nurse
    await act(async () => { (rows[0].querySelector('[data-testid="nurse-row-perms"]') as HTMLElement).click(); await new Promise(r => setTimeout(r, 20)); });
    assert.equal(calls[1], 'load:1');
    const grantBtn = Array.from(rows[0].querySelectorAll('[data-testid="nurse-row-grants"] button')).find(x => x.textContent === 'Grant') as HTMLElement;
    await act(async () => { grantBtn.click(); await new Promise(r => setTimeout(r, 20)); });
    assert.ok(calls[2].startsWith('grant:1:grant:') && calls[2].endsWith(':5'));
  } finally { await act(async () => root.unmount()); }
});

test('B3: Add nurse form calls the boundary once, shows the password once, then clears it; disabled at the limit', async () => {
  const { StaffManagement } = await import('./StaffManagement');
  const calls: string[] = [];
  const one = [{ nurseId: '11111111-1111-4111-8111-111111111111', loginLabel: 'MR_ROBY', lifecycle: 'ACTIVE', signInEnabled: true }];
  const mk = (nurses: any[]): any => ({ staff: { loadNurses: async () => ({ nurses, limit: 2 }), setNurseSignIn: async () => { throw new Error('no'); },
    createNurse: async (l: string) => { calls.push(l); return { nurseId: '22222222-2222-4222-8222-222222222222', loginLabel: l.toUpperCase(), lifecycle: 'ACTIVE', signInEnabled: true, password: 'Abcdefgh234567' }; } },
    nurseGrants: { get: () => null, load: async () => {}, change: async () => {} } });
  const root = createRoot(document.getElementById('root')!);
  try {
    await act(async () => { root.render(<StaffManagement boundary={mk(one)} language="en" />); await new Promise(r => setTimeout(r, 20)); });
    const add = document.querySelector('[data-testid="add-nurse"]') as HTMLButtonElement; assert.equal(add.disabled, false);
    await act(async () => { add.click(); });
    const input = document.querySelector('[data-testid="add-nurse-label"]') as HTMLInputElement;
    const submit = document.querySelector('[data-testid="add-nurse-submit"]') as HTMLButtonElement; assert.equal(submit.disabled, true);
    await act(async () => { const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!; set.call(input, 'ms_nour'); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); });
    await act(async () => { (document.querySelector('[data-testid="add-nurse-submit"]') as HTMLButtonElement).click(); await new Promise(r => setTimeout(r, 30)); });
    assert.deepEqual(calls, ['ms_nour']);
    assert.equal(document.querySelector('[data-testid="nurse-password"]')!.textContent, 'Abcdefgh234567');
    await act(async () => { (document.querySelector('[data-testid="nurse-password-done"]') as HTMLElement).click(); });
    assert.equal(document.querySelector('[data-testid="nurse-password"]'), null); assert.ok(!document.body.textContent!.includes('Abcdefgh234567'));
    await act(async () => { root.render(<StaffManagement key="full" boundary={mk([...one, { ...one[0], nurseId: '33333333-3333-4333-8333-333333333333', loginLabel: 'X_ONE' }])} language="en" />); await new Promise(r => setTimeout(r, 20)); });
    assert.equal((document.querySelector('[data-testid="add-nurse"]') as HTMLButtonElement).disabled, true);
  } finally { await act(async () => root.unmount()); }
});
