const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {chromium,expect} = require('@playwright/test');
const {fixture,core:C} = require('./helpers.cjs');
let server,browser,url;
before(async()=>{
  server=http.createServer((req,res)=>{
    const relative=decodeURIComponent(req.url.split('?')[0]).replace(/^\//,'') || 'index.html';
    if(!/^(index\.html|trip-(core|sync)\.js|entradas\/[\w/-]+\.pdf|pasajes\/[\w-]+\.pdf)$/.test(relative)){
      res.writeHead(404); res.end(); return;
    }
    const file=path.join(__dirname,'..',relative);
    if(!fs.existsSync(file)){res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',relative.endsWith('.js')?'application/javascript':relative.endsWith('.pdf')?'application/pdf':'text/html; charset=utf-8');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  url=`http://127.0.0.1:${server.address().port}/`;
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}: {})});
});
after(async()=>{ if(browser) await browser.close(); if(server) await new Promise(resolve=>server.close(resolve)); });
async function setup(options={},sharedStore){
  const context=await browser.newContext({viewport:{width:390,height:844},...options});
  await context.addInitScript(()=>{window.EventSource=undefined;});
  const store=sharedStore || {state:fixture(),version:1,offline:false,conflict:false,writes:0};
  const errors=[];
  await context.route('**/*',async route=>{
    const request=route.request();
    if(request.url().startsWith(url)){await route.continue();return;}
    if(request.url().includes('firebaseio.com/cuentas/estado.json')){
      if(store.offline){await route.abort('internetdisconnected');return;}
      const headers={'access-control-allow-origin':'*','access-control-expose-headers':'ETag',ETag:`"${store.version}"`};
      if(request.method()==='PUT'){
        if(store.conflict){
          store.conflict=false;store.version++;
          store.state.extras.push({id:'concurrent',payer:'santi',parts:['julian'],amount:700,cur:'ARS',mode:'equal',name:'Otro celular'});
        }
        if(request.headers()['if-match']!==`"${store.version}"`){await route.fulfill({status:412,headers,body:JSON.stringify(store.state)});return;}
        store.state=request.postDataJSON();store.version++;store.writes++;
      }
      await route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(store.state)});return;
    }
    await route.abort(); // All external services are mocked; never write to production.
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'#nico');
  await expect(page.locator('#sync-status')).toHaveText('Todo actualizado con el grupo.');
  return {page,context,store,errors};
}
async function expense(page,note,amount='12000'){
  await page.locator('#put-note').fill(note);
  await page.locator('#put-amt').fill(amount);
}
async function save(page){await page.getByRole('button',{name:'Guardar gasto',exact:true}).click();}
async function selectOnly(page,ids){
  await page.locator('#put-for').selectOption('all');
  for(const id of ['nico','luca','valen','lucho','julian','santi']){
    if(!ids.includes(id)) await page.locator(`[data-act="putpart"][data-p="${id}"]`).click();
  }
}
test('mobile: choose subset, inspect both personal sheets, repay and undo, tickets and calendar',async()=>{
  const {page,context,store,errors}=await setup();
  try {
    await expense(page,'Cena de tres'); await selectOnly(page,['luca','valen']);
    await expect(page.locator('#put-preview')).toContainText('$ 6.000');
    await save(page);
    await expect.poll(()=>store.state.extras.length).toBe(1);
    assert.deepEqual(store.state.extras[0].parts,['luca','valen']);
    await expect(page.locator('#me')).toContainText('Te pasa Luca');
    await expect(page.locator('#me')).toContainText('Te pasa Valen');
    await page.locator('#views a[href="#valen"]').click();
    await expect(page.locator('#me')).toContainText('A Nico');
    const pay=page.locator('[data-act="mark"][data-to="nico"]');
    await expect(pay).toHaveAttribute('data-ars','6000'); await pay.click();await pay.click();
    await expect.poll(()=>store.state.settles.length).toBe(1);
    await expect(page.locator('#me')).toContainText('Estás al día');
    const undo=page.locator('[data-act="unmark"][data-kind="settle"]');await undo.click();await undo.click();
    await expect.poll(()=>store.state.settles.length).toBe(0);
    await expect(page.locator('[data-act="mark"][data-to="nico"]')).toHaveAttribute('data-ars','6000');
    await page.locator('[data-act="calday"][data-d="19"]').click();
    await expect(page.locator('#day-detail')).toContainText('23:30');
    await expect(page.locator('#day-detail')).toContainText('Nico, Luca, Valen y Lucho');
    await expect(page.locator('[data-act="calday"][data-d="19"]')).not.toHaveClass(/mega|prime/);
    await expect(page.locator('#day-detail .panel')).toHaveCount(0);
    await expect(page.locator('#me-more .me-ticket a[href="entradas/2027-01-19/valen.pdf"]')).toHaveCount(1);
    await page.locator('#views a[href="#santi"]').click();
    await expect(page.locator('#me-more a[href^="entradas/"]')).toHaveCount(1);
    await expect(page.locator('#me-more a[href="entradas/2027-01-19/santi.pdf"]')).toHaveCount(0);
    await page.locator('[data-act="calday"][data-d="26"]').click();
    await expect(page.locator('#day-detail')).toContainText('Nico, Luca, Valen, Lucho, Julián y Santi');
    await expect(page.locator('[data-act="calday"][data-d="26"]')).not.toHaveClass(/mega|prime/);
    await expect(page.locator('#me-more .me-ticket a[href="entradas/2027-01-26/santi.pdf"]')).toHaveCount(1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.locator('#views a[href="#nico"]').click();
    await expect(page.locator('#me-more > .me-ticket')).toHaveCount(3);
    await expect(page.locator('#sec-entradas, .ticket-grid, .event-ticket, .debt-summary')).toHaveCount(0);
    await expect(page.locator('#res thead')).toContainText('Saldo');
    fs.mkdirSync('.work',{recursive:true}); await page.screenshot({path:'.work/mobile.png',fullPage:true});
    await page.locator('#me-more > .me-ticket').nth(1).screenshot({path:'.work/tickets-mobile.png'});
    await page.locator('#sec-cal').screenshot({path:'.work/calendar-mobile.png'});
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});
test('everyone, one person, self only, empty selection, decimal validation, preserved form while syncing',async()=>{
  const {page,context,store,errors}=await setup({viewport:{width:1440,height:1000}});
  try {
    await expense(page,'Todos','60');await save(page);await expect.poll(()=>store.state.extras.length).toBe(1);
    assert.equal(store.state.extras[0].parts.length,6);
    await expense(page,'Sólo Valen','100');await selectOnly(page,['valen']);await save(page);
    await expect.poll(()=>store.state.extras.length).toBe(2);assert.deepEqual(store.state.extras[1].parts,['valen']);
    await expense(page,'Sólo yo','100');await page.locator('#put-for').selectOption('self');await save(page);
    await expect.poll(()=>store.state.extras.length).toBe(3);assert.deepEqual(store.state.extras[2].parts,['nico']);
    await expense(page,'No guardar','100');await selectOnly(page,[]);await save(page);
    await expect(page.locator('#put-err')).toContainText('Elegí al menos una');assert.equal(store.state.extras.length,3);
    await page.locator('#put-for').selectOption('all');await page.locator('#put-amt').fill('1.001');await save(page);
    await expect(page.locator('#put-err')).toContainText('dos decimales');assert.equal(store.state.extras.length,3);
    await page.locator('#put-note').fill('Borrador sin perder');
    store.state.extras.push({id:'other',payer:'santi',parts:['luca'],amount:200,cur:'ARS',mode:'equal',name:'Remoto'});store.version++;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await expect(page.locator('#put-note')).toHaveValue('Borrador sin perder');
    await page.locator('h1').click();await expect(page.locator('#sync-status')).toHaveText('Todo actualizado con el grupo.');
    await expect(page.locator('#put-note')).toHaveValue('Borrador sin perder');
    await page.screenshot({path:'.work/desktop.png',fullPage:true});assert.deepEqual(errors,[]);
  } finally {await context.close();}
});
test('conflicting write retries and retains another person’s expense',async()=>{
  const {page,context,store,errors}=await setup();
  try {
    store.conflict=true;await expense(page,'Mi gasto','600');await save(page);
    await expect.poll(()=>store.state.extras.length).toBe(2);
    assert.ok(store.state.extras.some(e=>e.id==='concurrent'));
    assert.ok(store.state.extras.some(e=>e.name==='Mi gasto'));
    await expect(page.locator('#sync-status')).toHaveText('Guardado y compartido con el grupo.');
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});
test('offline queue survives reload, merges remote additions and clears only after acknowledgment',async()=>{
  const {page,context,store,errors}=await setup();
  try {
    store.offline=true;await expense(page,'Sin señal','600');await save(page);
    await expect(page.locator('#sync-status')).toContainText('Sin sincronizar');
    assert.equal(store.state.extras.length,0);
    assert.ok(await page.evaluate(()=>localStorage.getItem('cuentas-alquiler-v3-pending')));
    // Simulate closing between the queue write and the convenience cache write.
    await page.evaluate(state=>localStorage.setItem('cuentas-alquiler-v3',JSON.stringify(state)),fixture());
    await page.reload();await expect(page.locator('#put-list')).toContainText('Sin señal');
    store.state.extras.push({id:'outside',payer:'luca',parts:['valen'],amount:300,cur:'ARS',mode:'equal',name:'Mientras tanto'});store.version++;
    store.offline=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await expect.poll(()=>store.state.extras.length).toBe(2);
    await expect(page.locator('#sync-status')).toHaveText('Guardado y compartido con el grupo.');
    assert.equal(await page.evaluate(()=>localStorage.getItem('cuentas-alquiler-v3-pending')),null);
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});
test('two devices add expenses together and see both after syncing',async()=>{
  const first=await setup();const second=await setup({},first.store);
  try {
    await second.page.locator('#views a[href="#luca"]').click();
    await expect(second.page.locator('#put-payer')).toContainText('Lo pagó Luca');
    await expense(first.page,'Del primer celular','600');await expense(second.page,'Del segundo celular','1200');
    await Promise.all([save(first.page),save(second.page)]);
    await expect.poll(()=>first.store.state.extras.length).toBe(2);
    assert.deepEqual(new Set(first.store.state.extras.map(e=>e.payer)),new Set(['nico','luca']));
    await Promise.all([first.page.evaluate(()=>window.dispatchEvent(new Event('online'))),second.page.evaluate(()=>window.dispatchEvent(new Event('online')))]);
    await expect(first.page.locator('#me')).toContainText('A Luca');
    await expect(second.page.locator('#me')).toContainText('Te pasa Nico');
    assert.deepEqual(first.errors,[]);assert.deepEqual(second.errors,[]);
  } finally {await first.context.close();await second.context.close();}
});
test('opposite currency debts stay visible in personal and general views even at zero net',async()=>{
  const {page,context,store,errors}=await setup();
  try {
    store.state.extras=[
      {id:'pesos',payer:'nico',parts:['luca'],amount:10000,cur:'ARS',mode:'equal',name:'Pesos'},
      {id:'dollars',payer:'luca',parts:['nico'],amount:10,cur:'USD',mode:'equal',name:'Dólares'}
    ];store.version++;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await expect(page.locator('#me')).toContainText('A Luca');
    await expect(page.locator('#me')).toContainText('Te pasa Luca');
    await expect(page.locator('#me .me-label')).toHaveText('Tenés pagos y cobros pendientes');
    await expect(page.locator('#me .me-big')).toHaveText('$ 0');
    await page.locator('#views a[href="#"]').click();
    const row=page.locator('#res tbody tr').first();
    await expect(row.locator('td').nth(4)).toContainText('US$ 10,00Debe');
    await expect(row.locator('td').nth(4)).toContainText('$ 10.000Le deben');
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
});
