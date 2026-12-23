const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pkg=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=pkg('playwright'),sharp=pkg('sharp');
const dir=path.join(__dirname,'air');fs.mkdirSync(dir,{recursive:true});
const mode=process.argv[2]||'pc',phone=['phone','wide','small'].includes(mode),offline=mode==='offline';
const viewport=mode==='phone'?{width:390,height:844}:mode==='wide'?{width:844,height:390}:mode==='small'?{width:667,height:320}:{width:1440,height:900};
const r={mode,viewport,errors:[],warnings:[],http:[],failed:[],shots:[],passed:false};
const save=()=>fs.writeFileSync(path.join(dir,mode+'.json'),JSON.stringify(r,null,2));
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const p=await b.newPage(phone?{...devices['iPhone 13'],viewport,screen:viewport,hasTouch:true,isMobile:true,locale:'ko-KR'}:{viewport,locale:'ko-KR'});
 p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,1300));if(m.type()==='warning')r.warnings.push(m.text().slice(0,260))});
 p.on('pageerror',e=>r.errors.push(e.stack?.slice(0,560)||e.message));p.on('requestfailed',q=>r.failed.push(q.url().slice(0,180)));
 p.on('response',q=>{if(q.status()>=400)r.http.push(q.url().slice(0,180))});
 p.setDefaultTimeout(20000);
 p.setDefaultNavigationTimeout(60000);
 const wait=ms=>p.waitForTimeout(ms);
 const click=s=>phone?p.tap(s):p.click(s);
 const key=()=>phone?click('#airBtn'):p.keyboard.press('e');
 const after=async(n=5)=>p.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)},n);
 const load=async()=>{await p.waitForFunction(()=>!document.querySelector('#start').disabled);
   await p.evaluate(async off=>{window.app=await import(off?'stardrift/main.js':'./main.js');await app.display.space.ready;window.n=app.nav;},offline)};
 const seek=async t=>{await p.evaluate(t=>{for(let j=0;j<3300&&n.air&&n.air.age<t;j++)n.update(1/120,{x:0,y:0,boost:false,brake:false});},t);await wait(105)};
 const reset=async id=>{await p.evaluate(id=>n.reset(id,innerWidth/innerHeight),id);await wait(150)};
 const state=async()=>p.evaluate(()=>({phase:n.phase,id:n.near.id,h:n.clearance,heat:n.air?.heat,stage:n.air?.stage,air:n.air?.label,bar:n.air?.pressure,speed:n.speed,alt:document.querySelector('#goalAU').textContent,density:document.querySelector('#goalKm').textContent,gl:app.display.renderer.getContext().getError()}));
 const shot=async name=>{await after();const file=path.join(dir,mode+'-'+name+'.png');const s=await state();
   await p.screenshot({path:file,scale:'css'});const stats=await sharp(file).stats();
   const center=await sharp(await sharp(file).extract({left:Math.floor(viewport.width*.3),top:Math.floor(viewport.height*.37),width:Math.floor(viewport.width*.4),height:Math.floor(viewport.height*.32)}).png().toBuffer()).stats();
   s.luminance=center.channels.slice(0,3).map(c=>Number(c.mean.toFixed(2)));s.resolution=await p.evaluate(()=>[app.display.view.width,app.display.view.height]);
   r.shots.push({name,...s});save();
   assert(stats.channels.some(c=>c.stdev>13)&&Math.max(...s.luminance)>1,'blank '+name);assert.equal(s.gl,0);};
 try{
   if(offline)await p.context().setOffline(true);
   await p.goto(offline?require('node:url').pathToFileURL(path.resolve(__dirname,'../STARDRIFT.html')).href:'http://127.0.0.1:4317/');
   await load();await click('#start');await p.waitForFunction(()=>app.journal.count===1);
   if(mode==='probe'){
     await key();
     await p.evaluate(()=>{
       window.timing=[];let prev=0;
       const tick=now=>{if(!n.air)return;
         if(prev&&n.air.blend===1)timing.push({dt:now-prev,h:n.air.h,stage:n.air.stage});
         prev=now;requestAnimationFrame(tick);
       };requestAnimationFrame(tick);
     });
     await p.waitForFunction(()=>n.air?.age>16.2,null,{timeout:38000});
     r.flight=await p.evaluate(()=>{
       const report=arr=>{const t=arr.map(f=>f.dt).sort((a,b)=>a-b);return {samples:t.length,fps:1000*t.length/t.reduce((s,x)=>s+x,0),p95:t[Math.floor(.95*t.length)],max:t.at(-1),over33:t.filter(x=>x>33.4).length};};
       return {all:report(timing),cloud:report(timing.filter(x=>x.h>3&&x.h<26)),sea:report(timing.filter(x=>x.stage==='fly')),wind:app.sound.entryLevel.gain.value};
     });
     assert(r.flight.wind>0);await shot('land');
     await p.keyboard.press('m');await wait(250);assert(await p.evaluate(()=>app.sound.muted));await p.keyboard.press('m');
     await click('#goBtn');await click('#destList [data-id="jupiter"]');
     await p.waitForFunction(()=>n.air?.returnTo?.id==='jupiter');
     await p.waitForFunction(()=>!n.air&&n.plan?.body.id==='jupiter');await shot('warp');
     await p.waitForFunction(()=>n.phase==='hold'&&n.near.id==='jupiter');
     await key();await p.waitForFunction(()=>n.air?.warning,null,{timeout:30000});
     await shot('pressure');assert(await p.isVisible('#warningAir'));
     await p.waitForFunction(()=>n.air?.stage==='fly'&&!n.air.warning);await shot('recovered');
     await key();await p.waitForFunction(()=>!n.air&&n.phase==='hold');
     await p.keyboard.press('r');await p.waitForFunction(()=>n.dynamics.orbit);
     await reset('earth');await p.keyboard.press('r');await p.waitForFunction(()=>n.dynamics.orbit);
     await p.evaluate(()=>{
       for(let j=0;j<5400;j++){
         n.update(4,{x:0,y:0,brake:false,boost:false});
         const b=n.near;
         if(n.position.clone().sub(b.position).normalize().dot(b.position.clone().normalize())>.72)break;
       }
     });
     await key();await seek(14.25);await shot('night');
     assert(await p.evaluate(()=>n.air.sun.dot(n.air.up)<-.62));
     await p.keyboard.press('k');await after();
     const night=await p.evaluate(()=>app.journal.photos(n.near).find(x=>x.air).image);
     const pixels=await sharp(Buffer.from(night.split(',')[1],'base64')).removeAlpha().raw().toBuffer();
     r.lights=0;for(let j=0;j<pixels.length;j+=3)if(pixels[j]>90&&pixels[j]>1.55*pixels[j+2]&&pixels[j+1]>22)r.lights++;
     assert(r.lights>100);
     await p.keyboard.down('ArrowUp');await p.waitForFunction(()=>n.air?.exiting);await p.keyboard.up('ArrowUp');await p.waitForFunction(()=>!n.air);
     r.manualAscent=true;
   }else if(mode==='views'){
    for(const id of ['earth','mars','venus','jupiter','saturn','uranus','neptune']){
      await reset(id);await key();await after();
      assert.equal((await state()).phase,'air');
      if(id==='earth'){await seek(5.85);await shot('heat');await seek(9.2);await shot('earth-high');await seek(10.65);await shot('earth-cloud');}
      if(id==='venus'){await seek(8.5);await shot('venus-upper')}
      if(id==='mars'||id==='venus'){await seek(10.3);await shot(id+'-cloud');}
      if(await p.evaluate(()=>n.air.giant)){
        await seek(10.86);await shot(id+'-storm');
        await seek(13);await shot(id+'-cloud');
        await seek(16);await shot(id+'-warning');
        assert(await p.isVisible('#warningAir'));assert(await p.evaluate(()=>n.air.warning&&n.air.stage==='recover'));
        await seek(20.4);assert(await p.evaluate(()=>n.air.stage==='fly'&&!n.air.warning&&n.air.pressure<1));
      }else await seek(13.6);
      if(id==='venus'){
        await p.waitForFunction(()=>n.air.flash>.17);await shot('venus-flash');
      }
      await shot(id+'-low');await key();await seek(120);
      assert.equal((await state()).phase,'hold');assert.equal((await state()).id,id);
    }
   }else{
    await shot('start');await key();
    const fast=['wide','small','offline'].includes(mode);
    if(fast)await seek(5.9);
    await p.waitForFunction(()=>n.air?.heat>.55);
    await shot('heat');
    if(fast)await seek(10.45);
    await p.waitForFunction(()=>n.air?.entered&&n.air.h<n.air.deck);await shot('cloud');
    if(fast)await seek(13.5);
    await p.waitForFunction(()=>n.air?.stage==='fly');await shot('low');
    assert(await p.evaluate(()=>n.clearance>0&&n.clearance<3&&app.sound.entryLevel.gain.value>0));
    if(phone){await click('#journalBtn');await click('#takePhoto');await p.waitForSelector('#photoView img');await shot('journal');await click('#close');}
    else {await p.keyboard.press('k');await after();await p.keyboard.press('j');await click('#album [data-id="earth"]');await shot('journal');await click('#close');}
    assert(await p.evaluate(()=>app.journal.photos(n.near).some(s=>s.air&&!s.fp&&s.height<3)));
    if(phone)await click('#cameraBtn');else await p.keyboard.press('c');
    await wait(320);await shot('cockpit');
    if(phone){await click('#journalBtn');await click('#takePhoto');await p.waitForSelector('#photoView img');await click('#close');}
    else await p.keyboard.press('k');
    await after();assert(await p.evaluate(()=>app.journal.photos(n.near).some(s=>s.air&&s.fp)));
    if(!phone){
       await p.keyboard.down('ArrowUp');await wait(460);await p.keyboard.up('ArrowUp');
       assert((await state()).h>4);
    }
    await key();await p.waitForFunction(()=>n.air?.exiting);
    if(fast)await seek(27);
    await p.waitForFunction(()=>!n.air&&n.phase==='hold');await shot('back');
    assert(await p.evaluate(()=>n.speed===0&&n.near.id==='earth'&&n.clearance>10000));
    if(phone){
      await reset('saturn');await shot('saturn');
      const bounds=await p.locator('#flightActions button:visible').evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect();return [r.x,r.right,r.y,r.bottom]}));
      assert(bounds.every(v=>v[0]>=0&&v[1]<=viewport.width&&v[2]>0&&v[3]<=viewport.height));
      await click('#airBtn');await seek(16.1);await shot('alarm');assert(await p.isVisible('#warningAir'));
      await seek(20.4);assert(!(await p.isVisible('#warningAir')));await click('#airBtn');await seek(120);
    }
    await p.reload();await load();await click('#journalBtn');await click('#album [data-id="earth"]');
    r.restore=await p.evaluate(()=>app.journal.photos(n.byId.earth).map(({air,fp,height,image})=>({air:!!air,fp,height,chars:image.length})));
    assert.equal(r.restore.filter(a=>a.air).length,2);assert(r.restore.some(a=>!a.air));
    for(const image of await p.evaluate(()=>app.journal.photos(n.byId.earth).map(p=>p.image))){
      const stats=await sharp(Buffer.from(image.split(',')[1],'base64')).stats();assert(stats.channels.some(c=>c.stdev>8),'blank stored photo');
    }
    assert.equal(await p.locator('#photoView [aria-pressed]').count(),r.restore.length);
   }
   assert.equal(r.errors.length+r.failed.length+r.http.length,0);r.passed=true;
 }finally{save();console.log(mode,r.passed,r.shots.length,r.errors.slice(0,2),r.http,r.warnings.slice(0,2));await b.close()}
})().catch(e=>{console.error(e.stack?.slice(0,650));process.exitCode=1});
