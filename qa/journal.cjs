const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pkg=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=pkg('playwright'),sharp=pkg('sharp');
const mode=process.argv[2]||'desktop',mobile=mode==='phone',offline=mode==='offline';
const out=path.resolve(__dirname,'sim'),result={passed:false,mode,errors:[],http:[],failed:[],warnings:[]};
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
 const page=await browser.newPage(mobile?{...devices['iPhone 13'],locale:'ko-KR'}:{viewport:{width:1440,height:900}});
 const click=sel=>mobile?page.tap(sel):page.click(sel);
 const shot=async name=>{await page.waitForTimeout(320);await page.screenshot({path:path.join(out,'log-'+mode+'-'+name+'.png'),scale:'css'});};
 page.setDefaultTimeout(18000);
 page.on('pageerror',e=>result.errors.push(String(e).slice(0,500)));
 page.on('console',m=>{if(m.type()==='error')result.errors.push(m.text().slice(0,500));if(m.type()==='warning')result.warnings.push(m.text().slice(0,350));});
 page.on('requestfailed',r=>result.failed.push(r.url().slice(0,140)));page.on('response',r=>{if(r.status()>=400)result.http.push(r.status());});
 const attach=async()=>{await page.waitForFunction(()=>!document.querySelector('#start').disabled);
   await page.evaluate(async off=>{window.app=await import(off?'stardrift/main.js':'./main.js');await app.display.space.ready;},offline);
 };
 try{
   if(offline)await page.context().setOffline(true);
   await page.goto(offline?require('node:url').pathToFileURL(path.resolve(__dirname,'../STARDRIFT.html')).href:'http://127.0.0.1:4317/');
   await attach();await click('#start');await page.waitForFunction(()=>app.journal.count===1);
   const take=async()=>{await click('#journalBtn');await click('#takePhoto');await page.waitForSelector('#photoView img');};
   await take();await shot('photo');await click('#close');
   if(mobile)await click('#cameraBtn');else await page.keyboard.press('c');
   await page.waitForFunction(()=>app.journal.album.size===2);
   if(!mobile)await page.keyboard.press('k');
   await click('#journalBtn');await shot('album');await click('#album [data-id="earth"]');
   await page.waitForSelector('#photoView img');await shot('cockpit');
   const img1=await page.locator('#photoView img').getAttribute('src');
   await click('#photoView [aria-pressed="false"]');
   const img2=await page.locator('#photoView img').getAttribute('src');
   assert.notEqual(img1,img2);
   result.photoStats=[];
   for(const src of [img1,img2]){
     const data=Buffer.from(src.split(',')[1],'base64'),metadata=await sharp(data).metadata(),stats=await sharp(data).stats();
     assert(metadata.width>=300&&metadata.height>=220&&stats.channels[0].stdev>10);
     result.photoStats.push({bytes:data.length,width:metadata.width,height:metadata.height,contrast:stats.channels[0].stdev});
   }
   await click('#close');if(mobile)await click('#cameraBtn');else await page.keyboard.press('c');
   await click('#infoBtn');await page.getByRole('button',{name:'공전 진입',exact:true}).click();
   await page.waitForFunction(()=>app.nav.dynamics.orbit);
   if(mobile){
     await click('#infoBtn');await page.getByRole('button',{name:/시간 배율 변경/}).tap();
     await click('#infoBtn');await page.getByRole('button',{name:/시간 배율 변경/}).tap();
   }else{await page.keyboard.press('t');await page.keyboard.press('t');}
   await page.waitForFunction(()=>app.nav.dynamics.rate===600);
   await page.waitForFunction(()=>app.nav.time>950);
   assert.equal(await page.evaluate(()=>app.nav.phase),'orbit');await shot('orbit');
   if(mobile){
      // A single tap must release the 600x time control even between frames.
      await page.tap('#brakeBtn');
      await page.waitForFunction(()=>app.nav.dynamics.rate===1&&app.nav.phase!=='orbit',null,{timeout:4000});
      result.shortBrake=true;
      const session=await page.context().newCDPSession(page);
      await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
      const {x,y,width,height}=await page.locator('#brakeBtn').boundingBox();
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x+width*.5,y:y+height*.5,id:1}]});
      await page.waitForTimeout(400);
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await page.waitForFunction(()=>app.nav.phase==='hold'&&app.nav.speed===0);
      await page.tap('#boostBtn');
      await page.waitForFunction(()=>app.nav.speed>0&&app.nav.phase==='coast');
      result.shortBoost=true;
    }else{await page.keyboard.down('b');await page.waitForTimeout(360);await page.keyboard.up('b');}
   await page.waitForFunction(()=>app.nav.dynamics.rate===1);
   await click('#goBtn');assert.equal(await page.locator('#destList button').count(),24);
   await click('#destList [data-id="phobos"]');
   await page.waitForFunction(()=>app.nav.phase==='hold'&&app.nav.target.id==='phobos'&&app.journal.count===2,null,{timeout:26000});await shot('phobos');
   await page.reload();await attach();await click('#journalBtn');
   assert.equal(await page.locator('#album .visited').count(),2);assert.equal(await page.locator('#album button').count(),24);
   await click('#album [data-id="earth"]');
   assert.equal(await page.locator('#photoView [aria-pressed]').count(),2);
   result.restored=true;await click('#close');await click('#start');
   if(!mobile&&!offline){
     // Exercise quota and orientation, without waiting hours for manual flight.
     for(let fp=0;fp<2;fp++){
       if(fp)await page.keyboard.press('c');
       for(const id of await page.evaluate(()=>app.nav.bodies.map(b=>b.id))){
         await page.evaluate(async id=>{app.nav.reset(id);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);},id);
       }
     }
     const storage=await page.evaluate(()=>({photos:app.journal.album.size,unsaved:app.journal.unsaved.size,
      entries:Object.keys(localStorage).filter(k=>k.startsWith('stardrift.log.')).length,chars:JSON.stringify(localStorage).length}));
     result.storage=storage;assert(storage.photos===48&&storage.entries===48&&storage.unsaved===0);
     await page.reload();await attach();await click('#journalBtn');await shot('all');
     assert.equal(await page.evaluate(()=>app.journal.album.size),48);assert.equal(await page.locator('#album .visited').count(),24);
   }
   assert.equal(await page.evaluate(()=>app.display.renderer.getContext().getError()),0);
   assert.equal(result.errors.length+result.http.length+result.failed.length,0);
   result.passed=true;
 }finally{console.log(JSON.stringify(result).slice(-1000));fs.writeFileSync(path.join(out,'log-'+mode+'.json'),JSON.stringify(result,null,2));await browser.close();}
})().catch(e=>{console.error(e.stack?.slice(0,900));process.exitCode=1;});
