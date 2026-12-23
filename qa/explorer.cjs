const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pkg=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=pkg('playwright'),sharp=pkg('sharp');
const dir=path.join(__dirname,'explorer');fs.mkdirSync(dir,{recursive:true});
const mode=process.argv[2]||'pc',phone=['phone','wide','small'].includes(mode),offline=mode==='offline';
const viewport=['fullhd','timing'].includes(mode)?{width:1920,height:1080}:mode==='phone'?{width:390,height:844}:mode==='wide'?{width:844,height:390}:mode==='small'?{width:667,height:320}:{width:1440,height:900};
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
 const state=async()=>p.evaluate(()=>({people:n.city?{...app.display.metro.people.state}:null,view:n.city?.viewMix,lens:n.city?.lens,stageCity:n.city?.stage,eye:n.city?.height,x:n.city?.x,z:n.city?.z,phase:n.phase,id:n.near.id,h:n.clearance,heat:n.air?.heat,stage:n.air?.stage,air:n.air?.label,bar:n.air?.pressure,speed:n.speed,alt:document.querySelector('#goalAU').textContent,density:document.querySelector('#goalKm').textContent,gl:app.display.renderer.getContext().getError()}));
 const shot=async name=>{await after();const file=path.join(dir,mode+'-'+name+'.png');const s=await state();
   const snap=await p.screenshot({path:file,scale:'css'});
   const stats=await sharp(await sharp(snap).resize(216).png().toBuffer()).stats();
   const center=await sharp(await sharp(snap).extract({left:Math.floor(viewport.width*.3),top:Math.floor(viewport.height*.37),width:Math.floor(viewport.width*.4),height:Math.floor(viewport.height*.32)}).resize(144).png().toBuffer()).stats();
   s.luminance=center.channels.slice(0,3).map(c=>Number(c.mean.toFixed(2)));s.resolution=await p.evaluate(()=>[app.display.view.width,app.display.view.height]);
   r.shots.push({name,...s});save();
   assert(stats.channels.some(c=>c.stdev>13)&&Math.max(...s.luminance)>1,'blank '+name);assert.equal(s.gl,0);};
 try{
   if(offline)r.sha256=require('node:crypto').createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../STARDRIFT.html'))).digest('hex');
   if(offline)await p.context().setOffline(true);
   await p.goto(offline?require('node:url').pathToFileURL(path.resolve(__dirname,'../STARDRIFT.html')).href:'http://127.0.0.1:4317/');
   await load();await click('#start');await p.waitForFunction(()=>app.journal.count===1);
   if(mode==='timing'){
    await key();await seek(17);await p.waitForFunction(()=>n.air?.stage==='fly');await wait(900);
    r.renderer=await p.evaluate(()=>{const gl=app.display.renderer.getContext();return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)});
    await p.evaluate(()=>{
      const m=app.display.metro;
      window.samples={landing:[],takeoff:[],view:[],walk:[],hover:[]};let last=0,base;
      function tick(t){
        const w=n.city;
        if(w&&last){
           const tag=w.stage!=='street'?w.stage:w.hover?'hover':w.speed>1?'walk':'view';
           const a={t,q:w.q,d:t-last,altitude:w.height,fov:m.camera.fov,x:m.camera.position.x,y:m.camera.position.y,z:m.camera.position.z,people:m.people.state.visible};
           if(base){a.move=Math.hypot(a.x-base.x,a.y-base.y,a.z-base.z);a.df=Math.abs(a.fov-base.fov);}
           samples[tag].push(a);base=a;
        }
        last=t;requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await p.keyboard.press('l');await p.waitForFunction(()=>n.city?.stage==='street');
    await p.keyboard.press('v');await p.waitForFunction(()=>n.city?.viewMix===1);await wait(350);
    await p.keyboard.down('w');await wait(5060);await p.keyboard.up('w');
    await p.keyboard.down('Space');await wait(1710);await p.keyboard.up('Space');await wait(940);
    await p.keyboard.press('l');await p.waitForFunction(()=>!n.city&&n.air?.stage==='fly');
    r.segments=await p.evaluate(()=>Object.fromEntries(Object.entries(samples).map(([name,series])=>{
      const times=series.map(a=>a.d).sort((x,y)=>x-y),time=times.reduce((s,x)=>s+x,0),count=times.length;
      const peak=series.find(a=>a.d===times.at(-1));
      return [name,{samples:count,duration:time,fps:count/time*1000,p95:times[Math.floor(.95*count)],max:times.at(-1),over33:times.filter(x=>x>33.4).length,peakAt:peak?.q,maxLensChange:Math.max(...series.map(a=>a.df||0)),maxPeople:Math.max(...series.map(a=>a.people))}];
    })));
    r.gl=await p.evaluate(()=>app.display.renderer.getContext().getError());save();assert.equal(r.gl,0);
    for(const s of Object.values(r.segments))assert(s.fps>=60&&s.samples>=30);
   }else    if(mode==='preview'||mode==='deck'){
    if(mode==='deck')await p.keyboard.press('c');
    await key();await seek(17);await p.keyboard.press('l');
    for(const [q,name] of [[5.9,'sky'],[4.45,'rise'],[2.2,'column'],[1.41,'transfer']]){
      await p.waitForFunction(q=>n.city?.q<=q,q);await shot(name);
    }
    await p.waitForFunction(()=>n.city?.stage==='street');await shot('first');
    await p.keyboard.press('v');await wait(910);await shot('rear');await p.keyboard.down('w');await wait(1470);await shot('walk');await p.keyboard.up('w');await wait(610);
    await p.mouse.move(350,420);await p.mouse.down();await p.mouse.move(1270,402,{steps:11});await p.mouse.up();await wait(290);await shot('front');
    await p.keyboard.press('l');for(const [q,name] of [[1.48,'board'],[2.74,'loaded'],[5.34,'climb'],[6.65,'zoom']]){await p.waitForFunction(q=>n.city?.q>=q,q);await shot(name);}
    await p.waitForFunction(()=>n.city===null);await shot('air');
   }else{

   const viewSwitch=()=>phone?click('#cameraBtn'):p.keyboard.press('v');
   const land=()=>phone?click('#landBtn'):p.keyboard.press('l');
   const capture=()=>phone?click('#streetPhoto'):p.keyboard.press('k');
   const log=()=>phone?click('#journalBtn'):p.keyboard.press('j');
   const endlog=()=>phone?click('#close'):p.keyboard.press('j');
   const neutral=async()=>{await after(8);return p.evaluate(()=>({x:n.city?.x,z:n.city?.z,y:n.city?.h,yaw:n.city?.yaw,pitch:n.city?.pitch,speed:n.city?.speed,vy:n.city?.vy,hover:n.city?.hover,grounded:n.city?.grounded}))};
   const visible=async s=>p.locator(s).evaluate(el=>{const a=el.getBoundingClientRect();return a.left>=0&&a.top>=0&&a.right<=innerWidth&&a.bottom<=innerHeight&&a.width>0&&a.height>0&&el.contains(document.elementFromPoint((a.left+a.right)/2,(a.top+a.bottom)/2));});
   const fast=!['pc','fullhd'].includes(mode);
   r.renderer=await p.evaluate(()=>{const gl=app.display.renderer.getContext();return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)});
   assert.equal(await p.evaluate(()=>n.bodies.length),24);
   await p.keyboard.press('l');assert(await p.evaluate(()=>!n.city));
   await key();await p.waitForFunction(()=>!!n.air);
   await p.keyboard.press('l');assert(await p.evaluate(()=>!n.city));
   if(fast)await seek(17);
   await p.waitForFunction(()=>n.air?.stage==='fly',null,{timeout:35000});await shot('low');
   assert(await visible('#landBtn'));assert(await visible('#airBtn'));assert(await visible('#goBtn'));
   await p.keyboard.press('k');await after();
   assert(await p.evaluate(()=>app.journal.photos(n.near).some(s=>s.air)));
   if(mode==='offline')await p.keyboard.press('c');
   await p.evaluate(()=>{
      window.motion={landing:[],takeoff:[],view:[]};
      let last;
      function frame(t){
        const w=n.city,m=app.display.metro;
        if(w&&m){
          const stage=w.stage==='street'?'view':w.stage;
          const {x,y,z}=m.camera.position;
          const a={stage,t,x,y,z,tilt:m.camera.rotation.x,f:m.camera.fov,q:w.q,v:w.viewMix,blend:w.airMix,alpha:w.shipAlpha,person:m.people.state.player,boarding:w.beam,cabin:w.cabin};
          if(last&&last.stage===stage){
            a.delta=t-last.t;a.df=Math.abs(last.f-a.f);
            a.dp=Math.hypot(x-last.x,y-last.y,z-last.z);
            a.angle=Math.abs(last.tilt-a.tilt);
          }
          motion[stage].push(a);last=a;
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
   });
   await land();await p.waitForFunction(()=>n.city?.stage==='landing');
   if(mode==='fullhd'){await p.waitForFunction(()=>n.city?.q<4.55);await shot('landing');await p.waitForFunction(()=>n.city?.q<1.73);await shot('transfer');}
   await p.waitForFunction(()=>n.city?.stage==='street');await shot('street');
   assert(await visible('#streetPhoto'));assert(await visible('#landBtn'));assert.equal(await p.textContent('#landText'),'이륙');
   r.initial=await neutral();assert(r.initial.grounded&&r.initial.y===0);
   const npc=()=>p.evaluate(()=>{const metro=app.display.metro,mesh=metro.scene.getObjectByName('Commuters · tailoring'),hats=metro.scene.getObjectByName('Umbrellas');return {...metro.people.state,bodies:mesh.count,canopies:hats.count,transforms:Array.from(mesh.instanceMatrix.array.slice(0,16))}});
   r.pedestrians=await npc();assert(r.pedestrians.visible>8&&r.pedestrians.umbrellas>1&&r.pedestrians.canopies>1&&!r.pedestrians.player);
   await viewSwitch();await p.waitForFunction(()=>n.city?.viewMix===1);await wait(420);await shot('explorer');
   const moved=await npc();assert(moved.player&&moved.transforms.some((v,i)=>Math.abs(v-r.pedestrians.transforms[i])>.015));
   await viewSwitch();await p.waitForFunction(()=>n.city.viewMix===0);await after(4);
   assert(!(await npc()).player);
   await viewSwitch();await p.waitForFunction(()=>n.city.viewMix===1);await wait(250);
   assert((await npc()).player);
   await capture();await after();await log();await click('#album [data-id="earth"]');
   await p.waitForSelector('#photoView img');await shot('journal');assert((await p.textContent('#photoView')).includes('미르시티'));
   assert(await p.evaluate(()=>app.journal.photos(n.near).some(s=>s.city&&!s.fp&&s.image.length>2000)));
   await endlog();
   if(phone){
     const cdp=await p.context().newCDPSession(p);
     await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
     const drag=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
     const center=async(id,selector)=>{const b=await p.locator(selector).boundingBox();return {id,x:b.x+b.width*.5,y:b.y+b.height*.5}};
     const a={id:1,x:viewport.width*.24,y:viewport.height*.61},c={id:2,x:viewport.width*.69,y:viewport.height*.41};
     const fwd={...a,y:a.y-60},side={...a,x:a.x+65},look={...c,x:c.x+55,y:c.y-26};
     const jump=await center(3,'#boostBtn'),drop=await center(4,'#brakeBtn');
     await drag('touchStart',a);await drag('touchMove',fwd);await wait(510);
     r.walk=await neutral();assert(r.walk.z<r.initial.z-2);
     await drag('touchStart',fwd,c);await drag('touchMove',side,look);await wait(540);
     r.look=await neutral();assert(r.look.x>2&&r.look.pitch>r.initial.pitch+.05&&r.look.yaw<-.12);
     await drag('touchStart',side,look,jump);await wait(1010);await drag('touchEnd');await wait(610);
     r.hover=await neutral();assert(r.hover.hover&&r.hover.y>5);assert.equal((await npc()).pose,'hover');await shot('high');
     await drag('touchStart',drop);await p.waitForFunction(()=>n.city.grounded);await drag('touchEnd');await wait(180);
     r.down=await neutral();assert(r.down.grounded);
     assert(await p.evaluate(()=>scrollX===0&&scrollY===0&&visualViewport.scale===1));
     await drag('touchStart',jump);await wait(50);await drag('touchEnd');await after(6);assert((await neutral()).y>.1);
     await p.waitForFunction(()=>n.city.grounded);
   }else{
     await p.keyboard.press('Space');await wait(155);r.jump=await neutral();assert(r.jump.y>.2&&!r.jump.hover);assert.equal((await npc()).pose,'jump');await p.waitForFunction(()=>n.city.grounded);
     await p.keyboard.down('w');await wait(410);assert.equal((await npc()).pose,'walk');
     r.perf=await p.evaluate(async()=>{
       const intervals=[];let last=await new Promise(requestAnimationFrame),start=last;
       while(last-start<5000){let t=await new Promise(requestAnimationFrame);intervals.push(t-last);last=t;}
       intervals.sort((a,b)=>a-b);const count=intervals.length;
       return {count,fps:count*1000/(last-start),p95:intervals[Math.floor(count*.95)],max:intervals.at(-1),over33:intervals.filter(a=>a>33.4).length,view:[app.display.view.width,app.display.view.height],rain:app.sound.rainLevel.gain.value};
     });
     await p.keyboard.down('Shift');await wait(340);assert.equal((await npc()).pose,'run');await shot('run');
     await p.keyboard.up('Shift');await p.keyboard.up('w');await wait(260);r.walk=await neutral();assert(r.walk.z<r.initial.z-16);await shot('walk');
     await p.mouse.move(600,380);await p.mouse.down();await p.mouse.move(770,301,{steps:12});await p.mouse.up();
     r.look=await neutral();assert(r.look.pitch>.25&&r.look.yaw<-.28);
     await p.keyboard.down('d');await wait(430);await p.keyboard.up('d');await wait(270);assert((await neutral()).x>1);
     await p.keyboard.down('Space');await wait(1960);await p.keyboard.up('Space');await wait(730);
     r.hover=await neutral();assert(r.hover.hover&&r.hover.y>9&&Math.abs(r.hover.vy)<.3);assert.equal((await npc()).pose,'hover');await shot('high');
     await p.keyboard.down('b');await p.waitForFunction(()=>n.city.grounded);await p.keyboard.up('b');r.down=await neutral();assert(r.down.grounded);
     await p.keyboard.press('m');assert(await p.evaluate(()=>app.sound.muted));await p.keyboard.press('m');
   }
   await land();await p.waitForFunction(()=>n.city?.stage==='takeoff');
   if(mode==='fullhd'||offline){
     await p.waitForFunction(()=>n.city?.q>1.31);await shot('board');
     await p.waitForFunction(()=>n.city?.q>3.77);await shot('takeoff');
     await p.waitForFunction(()=>n.city?.q>5.45);await shot('clouds');
   }
   await p.waitForFunction(()=>!n.city&&n.air?.stage==='fly');await shot('returned');
   r.path=await p.evaluate(()=>Object.fromEntries(Object.entries(motion).map(([stage,samples])=>{
     const dt=samples.slice(1).map(a=>a.delta).filter(x=>x>0).sort((a,b)=>a-b);
     return [stage,{count:samples.length,fps:1000*dt.length/dt.reduce((s,v)=>s+v,0),p95:dt[Math.floor(dt.length*.95)],longest:dt.at(-1),views:samples.filter(a=>a.v>.01&&a.v<.99).length,
       startFOV:samples[0].f,endFOV:samples.at(-1).f,maxFovStep:Math.max(...samples.map(a=>a.df||0)),maxAngle:Math.max(...samples.map(a=>a.angle||0)),maxMove:Math.max(...samples.map(a=>a.dp||0)),
       dual:samples.filter(a=>a.blend>.03&&a.blend<.97&&a.alpha>.2).length,board:samples.filter(a=>a.boarding>.33&&a.person&&a.alpha>.85).length,deck:samples.filter(a=>a.cabin>.78).length}];
   })));
   for(const v of [r.path.landing,r.path.takeoff]){assert(v.count>100&&v.dual>5&&v.board>3);assert(v.maxFovStep<3.5&&v.maxAngle<.19);}
   assert(r.path.view.views>18);if(offline)assert(r.path.takeoff.deck>4);
   assert(await p.evaluate(()=>n.air.h<=2&&n.air.h>0&&n.near.id==='earth'));assert.equal(await p.textContent('#landText'),'착륙');
   await key();await p.waitForFunction(()=>n.air?.exiting);
   await p.waitForFunction(()=>!n.air&&n.phase==='hold');await shot('orbit');
   assert(await p.evaluate(()=>n.clearance>10000&&n.near.id==='earth'));
   if(phone)await click('#goBtn');else await p.keyboard.press('g');
   assert.equal(await p.locator('#destList [data-id]').count(),24);
   await click('#destList [data-id="mars"]');await p.waitForFunction(()=>n.plan?.body.id==='mars');
   await p.waitForFunction(()=>n.phase==='hold'&&n.near.id==='mars');await shot('mars');
   await p.reload();await load();await click('#journalBtn');await click('#album [data-id="earth"]');
   r.restore=await p.evaluate(()=>app.journal.photos(n.byId.earth).map(({air,city,fp,height,image})=>({air:!!air,city:!!city,fp,height,chars:image.length})));
   assert(r.restore.some(a=>a.air)&&r.restore.some(a=>!a.air&&!a.city)&&r.restore.some(a=>a.city&&!a.fp));
   await p.getByRole('button',{name:'도시',exact:true}).click();
   await p.waitForFunction(()=>document.querySelector('#photoView img').naturalWidth>0);
   assert((await p.textContent('#photoView')).includes('미르시티'));assert(await p.evaluate(()=>document.querySelector('#photoView a').download.includes('city-')));
   const bytes=await p.evaluate(()=>document.querySelector('#photoView img').src.split(',')[1]);
   const stat=await sharp(Buffer.from(bytes,'base64')).stats();assert(stat.channels.every(c=>c.stdev>12));
   await shot('restored');
   }
   assert.equal(r.errors.length+r.failed.length+r.http.length,0);r.passed=true;
 }finally{save();console.log(mode,r.passed,r.shots.length,r.errors.slice(0,2),r.http,r.warnings.slice(0,2));await b.close()}
})().catch(e=>{console.error(e.stack?.slice(0,650));process.exitCode=1});
