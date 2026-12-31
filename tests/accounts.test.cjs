const {test} = require('node:test');
const assert = require('node:assert/strict');
const {app,fixture,core:C} = require('./helpers.cjs');
function calculate(state){ const a=app(); a.setState(state); return a.compute(); }
function expense(payer,parts,amount=12000,cur='ARS'){
  return {id:Math.random().toString(),payer,parts,amount,cur,mode:'equal',name:'Prueba',rate:1000};
}
function pairs(c){ return JSON.parse(JSON.stringify(c.tr.map(t=>[t.f,t.t,t.ars,t.usd]))); }

test('existing rent, deposits and nights remain intact',()=>{
  const a=app(), c=a.compute();
  assert.equal(c.res.length,6); assert.equal(c.N,52); assert.equal(c.R,1500);
  assert.ok(Math.abs(c.P-450)<.001);
  assert.ok(Math.abs(c.res.reduce((s,r)=>s+r.rent,0)-1500)<1e-8);
  assert.deepEqual(c.res.map(r=>r.n).join(','),'10,10,10,10,8,4');
  assert.ok(Math.abs(c.res.reduce((s,r)=>s+r.pend,0)-1050)<.001);
});
test('selected subset owes the actual payer, excluded people owe nothing',()=>{
  const s=fixture(); s.extras=[expense('nico',['luca','valen'])];
  assert.deepEqual(pairs(calculate(s)),[['luca','nico',6000,0],['valen','nico',6000,0]]);
});
test('everyone includes all six even a person with no nights',()=>{
  const s=fixture(); s.people[5].nights.fill(false); s.extras=[expense('nico',s.people.map(p=>p.id))];
  const c=calculate(s); assert.equal(c.tr.length,5);
  assert.ok(c.tr.every(t=>t.ars===2000 && t.t==='nico'));
});
test('one person and self-only expenses',()=>{
  const s=fixture(); s.extras=[expense('nico',['valen'])];
  assert.deepEqual(pairs(calculate(s)),[['valen','nico',12000,0]]);
  s.extras=[expense('nico',['nico'])]; assert.deepEqual(pairs(calculate(s)),[]);
});
test('independent expenses do not redirect the creditor through a third person',()=>{
  const s=fixture(); s.extras=[expense('nico',['luca']),expense('luca',['valen'])];
  assert.deepEqual(pairs(calculate(s)),[['luca','nico',12000,0],['valen','luca',12000,0]]);
});
test('mutual debts offset, reimbursements settle and undo restores',()=>{
  const s=fixture(); s.extras=[expense('nico',['luca']),expense('luca',['nico'],2000)];
  assert.deepEqual(pairs(calculate(s)),[['luca','nico',10000,0]]);
  s.settles.push({id:'returned',from:'luca',to:'nico',ars:10000,usd:0});
  const c=calculate(s); assert.deepEqual(pairs(c),[]); assert.ok(c.res.every(r=>r.bA===0));
  s.settles=[]; assert.deepEqual(pairs(calculate(s)),[['luca','nico',10000,0]]);
});
test('ARS and USD remain separate even when the exchange rate changes',()=>{
  const s=fixture(); s.extras=[expense('nico',['luca'],10000),expense('luca',['nico'],10,'USD')];
  const before=pairs(calculate(s)); s.rateNow=2000;
  assert.deepEqual(pairs(calculate(s)),before);
  assert.deepEqual(before,[['nico','luca',0,10],['luca','nico',10000,0]]);
});
test('cent rounding preserves the total and does not leave debts after payment',()=>{
  assert.deepEqual(C.split(100,[1,1,1]),[33.34,33.33,33.33]);
  const s=fixture(); s.extras=[expense('nico',['luca','valen','lucho'],100)];
  const c=calculate(s); assert.equal(c.tr.reduce((n,t)=>n+Math.round(t.ars*100),0),10000);
  s.settles=c.tr.map((t,i)=>({id:String(i),from:t.f,to:t.t,ars:t.ars,usd:t.usd}));
  assert.deepEqual(pairs(calculate(s)),[]);
});
test('unpaid extras cannot be marked as rent owed to the owner',()=>{
  const s=fixture(); s.total=600; s.extras=[expense('',['nico'],10000)];
  const r=calculate(s).res.find(r=>r.id==='nico'); assert.equal(r.rentPend,100); assert.equal(r.pend,110);
});
test('empty and duplicate participants do not introduce phantom debts',()=>{
  const s=fixture(); s.extras=[expense('nico',[])]; assert.equal(calculate(s).extraWarn.length,1);
  s.extras=[expense('nico',['luca','luca','missing'])]; assert.deepEqual(pairs(calculate(s)),[['luca','nico',12000,0]]);
});
test('each event has the exact attendees and ten distinct ticket IDs',()=>{
  const events=app().EVENTS;
  assert.equal(events[0].people.join(','),'nico,luca,valen,lucho');
  assert.equal(events[1].people.join(','),'nico,luca,valen,lucho,julian,santi');
  assert.equal(new Set(events.flatMap(e=>Array.from(e.ids))).size,10);
  for(const e of events) for(const id of e.people) assert.ok(require('node:fs').existsSync(`entradas/${e.date}/${id}.pdf`));
});
test('simultaneous additions, edits and deletion merge by record ID',()=>{
  const base=fixture(); base.extras=[expense('nico',['luca'])]; base.extras[0].id='old';
  const local=C.clone(base), remote=C.clone(base);
  local.extras.push({...expense('luca',['valen']),id:'local'});
  remote.extras.push({...expense('valen',['santi']),id:'remote'});
  remote.rateNow=1800; local.people[0].name='Nicolás';
  const merged=C.merge(base,local,remote);
  assert.equal(merged.rateNow,1800); assert.equal(merged.people[0].name,'Nicolás');
  assert.deepEqual(merged.extras.map(e=>e.id),['old','remote','local']);
  local.extras=local.extras.filter(e=>e.id!=='old');
  assert.deepEqual(C.merge(base,local,remote).extras.map(e=>e.id),['remote','local']);
  remote.extras=[]; local.extras=[{...base.extras[0],amount:20}];
  assert.deepEqual(C.merge(base,local,remote).extras,[]);
});
