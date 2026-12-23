const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const lib=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=lib('playwright');
const sharp=lib('sharp');
const dir=path.join(__dirname,'sim');fs.mkdirSync(dir,{recursive:true});
const mode=process.argv[2]||'desktop',mobile=['phone','wide','small'].includes(mode),offline=mode==='offline',dry=mode==='fallback';
const viewport=mode==='phone'?{width:390,height:844}:mode==='wide'?{width:844,height:390}:mode==='small'?{width:667,height:320}:mode==='tour'?{width:1920,height:1080}:{width:1440,height:900};
const errors=[],warnings=[],http=[],badRequests=[],measures=[],results={mode,viewport,passed:false,errors,http,badRequests,warnings,measures};
const write=()=>fs.writeFileSync(path.join(dir,mode+'.json'),JSON.stringify(results,null,2));
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const p=await browser.newPage(mobile?{...devices['iPhone 13'],viewport,screen:viewport,isMobile:true,hasTouch:true,locale:'ko-KR'}:{viewport,deviceScaleFactor:1});
 try{
 p.on('pageerror',e=>{errors.push(e.message.slice(0,1100));console.log('PAGEERROR',e.message.slice(0,1100));});
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,1500));console.log('ERROR',m.text().slice(0,1250));}else if(m.type()==='warning')warnings.push(m.text().slice(0,300));});
 p.on('response',r=>{if(r.status()>=400)http.push(r.url().slice(0,120));});
 p.on('requestfailed',r=>badRequests.push(r.url().slice(0,130)));
 p.setDefaultTimeout(18000);
 p.setDefaultNavigationTimeout(60000);
 if(offline)await p.context().setOffline(true);
 if(dry)await p.route('**/assets/maps/*',r=>r.fulfill({status:200,contentType:'image/jpeg',body:'intentionally invalid texture'}));
 await p.goto(offline?pathToFileURL(path.join(__dirname,'../STARDRIFT.html')).href:'http://127.0.0.1:4317/',{waitUntil:'load'});
 await p.waitForFunction(()=>!document.querySelector('#start').disabled);
 await p.evaluate(async off=>{window.app=await import(off?'stardrift/main.js':'./main.js');await window.app.display.space.ready;},offline);
 const after=async(n=3)=>p.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame);},n);
 const shot=async id=>{await after(4);const file=path.join(dir,mode+'-'+id+'.png');await p.screenshot({path:file,scale:'css',timeout:15000});const stats=await sharp(file).resize(240).stats();assert.ok(stats.channels[0].stdev>8,'blank '+id);};
 const click=sel=>mobile?p.tap(sel):p.click(sel);
 const state=()=>p.evaluate(()=>{const {nav:n,display:d}=app;return {id:n.near.id,target:n.target.id,local:n.local,phase:n.phase,speed:n.speed,q:n.orientation.toArray(),yaw:n.yaw,pitch:n.pitch,roll:n.roll,range:n.range,alt:n.clearance,position:n.position.toArray(),orbits:n.orbits,screen:document.body.dataset.screen,gl:d.renderer.getContext().getError()};});
 const meta=results.meta=await p.evaluate(()=>{const {display:d}=app;const gl=d.renderer.getContext();return {maps:Object.fromEntries(Object.entries(d.space.maps).map(([k,v])=>[k,[v.image.width,v.image.height]])),logDepth:d.renderer.capabilities.logarithmicDepthBuffer,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight]};});
 console.log(mode,JSON.stringify(meta));
 assert(meta.logDepth);
 await shot('title');await click('#start');await after(15);await shot('play');console.log('launch',JSON.stringify(await state()));
 if(!['smoke','fallback'].includes(mode))assert.equal(Object.keys(meta.maps).length,13);
 if(dry)assert.equal(Object.keys(meta.maps).length,0);
 const action=async id=>{await click('#navBtn');await click('#destList [data-id="'+id+'"]');};
 const arrive=async id=>{await p.waitForFunction(id=>app.nav.phase==='hold'&&app.nav.near.id===id,id,{timeout:36000});const s=await state();assert(s.local&&s.gl===0&&s.alt>0&&s.speed===0);return s;};
 if(mode==='tour'){
  await p.evaluate(()=>{app.nav.reset('sun',innerWidth/innerHeight);});
  await after(20);
  const ids=await p.evaluate(()=>app.nav.bodies.slice(1).map(b=>b.id));assert.equal(ids.length,23);
  const legs=results.legs=[];
  for(const id of ids){
   await action(id);
   await p.evaluate(()=>{window.tour=[];let last=0;function timing(t){if(last)tour.push([t-last,app.nav.speed,app.nav.progress]);last=t;if(app.nav.plan)requestAnimationFrame(timing);}requestAnimationFrame(timing);});
   const end=await arrive(id);await after(4);
   const stat=await p.evaluate(()=>{const ms=tour.map(d=>d[0]).sort((a,b)=>a-b);const speeds=tour.map(d=>d[1]);return {frames:ms.length,ms:ms.reduce((a,b)=>a+b,0),p95:ms[Math.round(ms.length*.95)],max:ms.at(-1),over33:ms.filter(d=>d>33.34).length,peak:Math.max(...speeds),finish:speeds.at(-1),slowestAt:tour.find(d=>d[0]===ms.at(-1))?.[2]};});
   assert.equal(stat.finish,0);assert(end.local&&end.id===id);assert(await p.evaluate(id=>app.journal.photos(app.nav.byId[id]).length>=1,id));legs.push({id,...stat});write();console.log('leg',id,stat.frames,stat.max,stat.over33);
  }
  results.avgFPS=legs.reduce((a,l)=>a+l.frames*1000,0)/legs.reduce((a,l)=>a+l.ms,0);await shot('finish');
  await click('#journalBtn');await p.waitForTimeout(300);await shot('album');
  results.visited=await p.locator('#album .visited').count();assert.equal(results.visited,24);
  await p.reload();await p.waitForFunction(()=>!document.querySelector('#start').disabled);
  await p.evaluate(async()=>{window.app=await import('./main.js');await app.display.space.ready;});
  await click('#journalBtn');await p.waitForTimeout(250);
  assert.equal(await p.locator('#album .visited').count(),24);
 }else if(mode==='smoke'||dry||mode==='gallery'){
  for(const id of (mode==='gallery'?await p.evaluate(()=>app.nav.bodies.map(b=>b.id)):['sun','saturn','mars','moon'])){
   await p.evaluate(id=>app.nav.reset(id,innerWidth/innerHeight),id);await p.waitForTimeout(170);await shot(id);
  }
 }else{
  const first=await state();assert.equal(first.id,'earth');
  if(mobile){
   const cdp=await p.context().newCDPSession(p);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
   const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id,radiusX:4,radiusY:4,force:.8}))});
   const center=sel=>p.locator(sel).evaluate(el=>{const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2];});
   const [bx,by]=await center('#boostBtn'),[dx,dy]=await center('#brakeBtn');
   let x=viewport.width*.28,y=viewport.height*.57;
   const sample=async(a,b,extra=[])=>{
    await touch('touchMove',[[x+a,y+b,1],...extra]);await p.waitForTimeout(310);
    const s=await state();measures.push({a,b,yaw:s.yaw,pitch:s.pitch,speed:s.speed,q:s.q});assert.equal(s.screen,'play');return s;
   };
   await touch('touchStart',[[x,y,1]]);
   assert(Math.abs((await sample(2,0)).yaw)<.02);
   const near=await sample(20,0),r=await sample(46,0),u=await sample(0,-46),l=await sample(-46,0),d=await sample(0,46);
   assert(near.yaw>0&&near.yaw<r.yaw&&r.yaw>.5&&u.pitch>.5&&l.yaw<-.45&&d.pitch<-.45);
   assert.notDeepEqual(r.q,l.q);
   await touch('touchStart',[[x,y+46,1],[bx,by,2]]);const boosted=await sample(25,18,[[bx,by,2]]);assert(boosted.speed>0);
   await shot('drag');await touch('touchEnd',[]);await p.waitForTimeout(680);const released=await state();
   assert(Math.abs(released.roll)+Math.abs(released.pitch)+Math.abs(released.yaw)<.06);
   const brakeStart=await state(),timestamp=Date.now();
   await touch('touchStart',[[dx,dy,3]]);await p.waitForTimeout(710);await touch('touchEnd',[]);
   const brakeEnd=await state();
   results.brake={initialKmS:brakeStart.speed,finalKmS:brakeEnd.speed,ms:Date.now()-timestamp};
   assert(brakeEnd.speed<1);
   const vp=await p.evaluate(()=>[scrollX,scrollY,visualViewport.scale]);assert.deepEqual(vp,[0,0,1]);
  }else{
   await p.keyboard.down('ArrowRight');await p.waitForTimeout(340);const right=await state();await p.keyboard.up('ArrowRight');assert(right.yaw>.65&&right.screen==='play');
   await p.mouse.move(720,410);await p.mouse.down();await p.mouse.move(620,335,{steps:6});await p.waitForTimeout(230);assert((await state()).yaw<-.4);await p.mouse.up();
   await p.keyboard.down('Space');await p.waitForTimeout(750);const fast=await state();await p.keyboard.up('Space');assert(fast.speed>50);
   await p.keyboard.down('b');await p.waitForTimeout(810);await p.keyboard.up('b');assert((await state()).speed<.5);
   await p.keyboard.press('c');await after();assert.equal(await p.locator('#viewLabel').textContent(),'1인칭');await p.keyboard.press('c');
   await p.keyboard.press('Escape');await after();assert.equal((await state()).screen,'paused');await p.keyboard.press('Escape');await after();assert.equal((await state()).screen,'play');
  }
  await click('#orbitBtn');await after();assert((await state()).orbits);
  await shot('orbits');await click('#infoBtn');await shot('info');await click('#close');
  await click('#goBtn');await shot('navigation');await click('#destList [data-id="mars"]');await p.waitForTimeout(900);assert((await state()).speed>100);
  await click('#goBtn');await after();assert(['manual','coast'].includes((await state()).phase));
  const id=mobile?'uranus':'saturn';
  await action(id);
  await p.evaluate(()=>{window.timeline=[];let last=0;function timing(t){if(last)timeline.push([t-last,app.nav.speed,app.nav.progress,app.nav.phase]);last=t;if(app.nav.plan)requestAnimationFrame(timing);}requestAnimationFrame(timing);});
  await arrive(id);
  const m=results.warp=await p.evaluate(()=>{const ms=timeline.map(d=>d[0]).sort((a,b)=>a-b);const speed=timeline.map(d=>d[1]);return {frames:ms.length,avgFPS:ms.length*1000/ms.reduce((a,b)=>a+b,0),p95:ms[Math.round(ms.length*.95)],max:ms.at(-1),over33:ms.filter(x=>x>33.34).length,peak:Math.max(...speed),finish:speed.at(-1),approachSpeed:timeline.find(a=>a[2]>.94)?.[1],phases:[...new Set(timeline.map(v=>v[3]))]};});
  console.log('WARP',m);assert(m.peak>299792.458&&m.approachSpeed<m.peak*.1&&m.finish===0);
  await p.waitForTimeout(1400);await shot('arrive');await click('#ringBtn');await p.waitForFunction(()=>app.nav.phase==='cross'&&app.nav.progress>.6);await shot('ring');await arrive(id);
  if(mobile){
   await p.setViewportSize({width:viewport.height,height:viewport.width});await p.waitForTimeout(480);
   assert.equal((await state()).screen,'play');assert.equal(await p.evaluate(()=>document.querySelector('#space').clientWidth),viewport.height);
   await shot('rotate');
  }
  if(mode==='desktop'){
   await action('moon');await arrive('moon');await p.waitForTimeout(1350);await shot('satellite');
   await p.keyboard.press('Escape');await p.getByRole('button',{name:'메인 메뉴'}).click();await click('#arcade');await click('#start');await p.waitForTimeout(600);await shot('arcade');assert.equal(await p.evaluate(()=>app.game.mode),'arcade');
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(http,[]);assert.deepEqual(badRequests,[]);assert.equal((await state()).gl,0);
 results.passed=true;console.log('PASS',mode);
 } finally{write();await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,1000));process.exitCode=1;});

