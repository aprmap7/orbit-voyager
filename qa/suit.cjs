const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pkg=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=pkg('playwright'),sharp=pkg('sharp');
const dir=path.join(__dirname,'voyager');fs.mkdirSync(dir,{recursive:true});
const mode=process.argv[2]||'pc',phone=['phone','wide','small'].includes(mode),offline=mode==='offline';
const viewport=['fullhd','timing'].includes(mode)?{width:1920,height:1080}:mode==='phone'?{width:390,height:844}:mode==='wide'?{width:844,height:390}:mode==='small'?{width:667,height:320}:{width:1440,height:900};
const r={mode,viewport,errors:[],warnings:[],http:[],failed:[],shots:[],passed:false};
const save=()=>fs.writeFileSync(path.join(dir,mode+'.json'),JSON.stringify(r,null,2));
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const p=await b.newPage(phone?{...devices['iPhone 13'],viewport,screen:viewport,hasTouch:true,isMobile:true,locale:'ko-KR'}:{viewport,locale:'ko-KR'});
 p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,2300));if(m.type()==='warning')r.warnings.push(m.text().slice(0,260))});
 p.on('pageerror',e=>r.errors.push(e.stack?.slice(0,560)||e.message));p.on('requestfailed',q=>r.failed.push(q.url().slice(0,180)));
 p.on('response',q=>{if(q.url().endsWith('/Soldier.glb'))r.glb=q.status();if(q.status()>=400)r.http.push(q.url().slice(0,180))});
 p.setDefaultTimeout(20000);
 p.setDefaultNavigationTimeout(60000);
 const wait=ms=>p.waitForTimeout(ms);
 const click=s=>phone?p.tap(s):p.click(s);
 const key=()=>phone?click('#airBtn'):p.keyboard.press('e');
 const after=async(n=5)=>p.evaluate(async n=>{for(let i=0;i<n;i++)await new Promise(requestAnimationFrame)},n);
 const load=async()=>{await p.waitForFunction(()=>!document.querySelector('#start').disabled);
   await p.evaluate(async off=>{window.app=await import(off?'voyager/main.js':'./main.js');await app.display.space.ready;window.n=app.nav;},offline)};
 const seek=async t=>{await p.evaluate(t=>{for(let j=0;j<3300&&n.air&&n.air.age<t;j++)n.update(1/120,{x:0,y:0,boost:false,brake:false});},t);await wait(105)};
 const reset=async id=>{await p.evaluate(id=>n.reset(id,innerWidth/innerHeight),id);await wait(150)};
 const state=async()=>p.evaluate(()=>({model:{...app.display.metro.pilot.state},people:n.city?{...app.display.metro.people.state}:null,view:n.city?.viewMix,lens:n.city?.lens,stageCity:n.city?.stage,eye:n.city?.height,x:n.city?.x,z:n.city?.z,phase:n.phase,id:n.near.id,h:n.clearance,heat:n.air?.heat,stage:n.air?.stage,air:n.air?.label,bar:n.air?.pressure,speed:n.speed,alt:document.querySelector('#goalAU').textContent,density:document.querySelector('#goalKm').textContent,gl:app.display.renderer.getContext().getError()}));
 const shot=async name=>{await after();const file=path.join(dir,mode+'-'+name+'.png');const s=await state();
   const snap=await p.screenshot({path:file,scale:'css'});const stats=await sharp(await sharp(snap).resize(240).png().toBuffer()).stats();
   const center=await sharp(await sharp(snap).extract({left:Math.floor(viewport.width*.3),top:Math.floor(viewport.height*.37),width:Math.floor(viewport.width*.4),height:Math.floor(viewport.height*.32)}).resize(130).png().toBuffer()).stats();
   s.luminance=center.channels.slice(0,3).map(c=>Number(c.mean.toFixed(2)));s.resolution=await p.evaluate(()=>[app.display.view.width,app.display.view.height]);
   r.shots.push({name,...s});save();
   assert(stats.channels.some(c=>c.stdev>13)&&Math.max(...s.luminance)>1,'blank '+name);assert.equal(s.gl,0);};
 try{
   if(offline)await p.context().setOffline(true);
   await p.goto(offline?require('node:url').pathToFileURL(path.resolve(__dirname,'../ORBIT VOYAGER.html')).href:mode==='garage'?'http://127.0.0.1:4317/':'http://127.0.0.1:4318/');
   await load();
   r.brand=await p.evaluate(()=>[document.title,document.querySelector('h1 img').alt,document.querySelector('h1 img').naturalWidth,document.querySelectorAll('#fireBtn,#arcade,#scoreboard,#crosshair,.modes').length]);
   assert(r.brand[0].startsWith('ORBIT VOYAGER')&&r.brand[1]==='ORBIT VOYAGER'&&r.brand[2]>0&&!r.brand[3]);
   await p.keyboard.press('2');await p.keyboard.press('1');
   if(mode!=='timing'&&mode!=='garage')await shot('menu');
   await click('#start');await p.waitForFunction(()=>app.journal.count===1);
   if(mode==='atlas'){
     // Embark at each simulated body with the production renderer and verify a
     // nonempty rendered frame. For atmosphere-bearing bodies, sample the deck too.
     await p.keyboard.press('f');await p.keyboard.press('2');
     assert(await p.evaluate(()=>n.near.id==='earth'&&!n.plan&&!n.air&&!app.game));
     await p.keyboard.press('o');
     const orbitVisible=await p.evaluate(()=>n.orbits);
     await p.keyboard.press('o');assert.notEqual(await p.evaluate(()=>n.orbits),orbitVisible);
     await p.keyboard.press('g');assert.equal(await p.locator('#destList [data-id]').count(),24);await p.keyboard.press('Escape');
     r.bodies=await p.evaluate(()=>n.bodies.map(b=>b.id));
     for(const id of r.bodies){
       await reset(id);await after(4);
       const info=await state();assert.equal(info.id,id);assert.equal(info.gl,0);
       if(id==='saturn'||id==='earth'||id==='titan')await shot('destination-'+id);
     }
     for(const id of ['venus','mars','jupiter','saturn','uranus','neptune','earth']){
       await reset(id);await key();await p.waitForFunction(()=>!!n.air);
       await seek(12.5);await shot('weather-'+id);
       assert.equal((await state()).id,id);
     }
     await seek(17);await p.waitForFunction(()=>n.air?.stage==='fly');
     await p.keyboard.press('c');await after(8);await p.keyboard.press('l');
     await p.waitForFunction(()=>n.city?.stage==='street');await shot('firstperson');
     await p.keyboard.press('l');await p.waitForFunction(()=>!n.city&&n.air?.stage==='fly');
     await shot('cockpit');assert(await p.evaluate(()=>document.querySelector('#cameraBtn').getAttribute('aria-pressed')==='true'));
   }else if(mode==='film'){
     await key();await p.waitForFunction(()=>!!n.air);
     const stage=async(name,alt,transfer)=>{
       await p.evaluate(([alt,transfer])=>{
         // Select a frame through the real navigator, then hold physics while
         // the GPU, bloom pass and screenshot encoder finish at that altitude.
         if(!window.liveStep)window.liveStep=n.update.bind(n);
         n.update=window.liveStep;
         n.reset('earth',innerWidth/innerHeight);n.toggleAir();
         const step={x:0,y:0,boost:false,brake:false};
         for(let i=0;i<2020&&n.air.h>alt;i++)n.update(1/120,step);
         if(transfer!=null){n.land();for(let i=0;i<1000&&n.city.q>transfer;i++)n.update(1/120,step);}
         n.update=()=>{};
       },[alt,transfer]);await shot(name);
     };
     for(const [name,h] of [['approach',240],['hot',107],['relay',54],['above',14],['high',9],['between',5.8],['deck',3.1],['cruise',1.66]])await stage(name,h);
     for(const q of [6.15,5.46,4.92,4.56,4.01,3.53,2,0])await stage('street'+q,1.66,q);
     await p.evaluate(()=>n.update=window.liveStep);
   }else if(mode==='smoke'){
    await p.keyboard.press('f');await after();await shot('orbit');await key();await seek(17);await shot('low');
   }else if(mode==='preview'){
   await key();await seek(17);await p.keyboard.press('l');
   await p.waitForFunction(()=>n.city?.stage==='street');
   await p.keyboard.press('v');await wait(860);await shot('suit');await p.mouse.move(320,409);await p.mouse.down();await p.mouse.move(1256,403,{steps:11});await p.mouse.up();await wait(320);await shot('visor');
   await p.keyboard.down('Space');await wait(1070);await p.keyboard.up('Space');await wait(340);await shot('fly');await p.keyboard.down('w');await p.keyboard.down('Shift');await wait(1020);await shot('jet');
   }else if(mode==='garage'){
   await key();await seek(17);await p.waitForFunction(()=>n.air?.stage==='fly');
   await p.keyboard.press('l');await p.waitForFunction(()=>n.city?.stage==='street');
   await p.keyboard.press('v');await p.waitForFunction(()=>n.city.viewMix===1);
   r.cars=[];
   const on=async k=>p.keyboard.down(k),off=async k=>p.keyboard.up(k);
   const driveTo=async(k,axis,bound,sign)=>{
      await on('Shift');await on(k);
      await p.waitForFunction(([axis,bound,sign])=>n.city[axis]*sign>bound*sign,[axis,bound,sign],{timeout:8500});
      await off(k);await off('Shift');await wait(420);
   };
   const verify=async id=>{
     const start=await p.evaluate(()=>({x:n.city.x,z:n.city.z,d:n.city.distance,id:n.city.nearCar?.id}));
     const a={start};r.cars.push(a);save();assert(start.d<4.12&&start.id===id);
     await p.keyboard.press('f');await p.waitForFunction(()=>n.city.driving&&!n.city.transfer);
     await wait(300);a.name=await p.textContent('#carName');await shot('car-'+id);
     await on('w');await wait(910);await off('w');await on('c');await wait(580);await off('c');
     a.stop=await p.evaluate(()=>({id:n.city.driving.id,x:n.city.x,z:n.city.z,s:n.city.speed}));save();assert.equal(a.stop.id,id);assert(a.stop.s<1);
     await on('s');await wait(540);a.reverse=await p.textContent('#gear');await off('s');assert.equal(a.reverse,'R');
     await p.keyboard.press('f');await p.waitForFunction(()=>!n.city.driving);await wait(170);
     a.exit=await p.evaluate(()=>({x:n.city.x,z:n.city.z,d:n.city.distance}));save();
     assert(a.exit.d<3.8&&a.exit.d>1.6);
   };
   await driveTo('w','z',-2.9,-1);await driveTo('a','x',-1.7,-1);
   await verify(1);
   // Align the third-person camera with the road again after exiting VESPER.
   await p.evaluate(()=>{n.city.yaw=0;n.city.pitch=.07});
   await driveTo('d','x',55.05,1);await driveTo('w','z',-41.45,-1);
   await verify(2);
   r.gl=await p.evaluate(()=>app.display.renderer.getContext().getError());assert.equal(r.gl,0);
   }else if(mode==='timing'){
   await wait(575);
   r.renderer=await p.evaluate(()=>{const gl=app.display.renderer.getContext();return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)});
   await p.evaluate(()=>{
     window.series={};window.tag='';let prev=0,prevTag,lastWall=0,lastDraw=0;
     const graphics=app.display.renderer,gl=graphics.getContext();let queue=[],tick=0;
     window.probe={fences:0,completed:0,depth:0,errors:0};
     window.continuity={inverted:0,entry:0,exit:0,landing:0,takeoff:0,maxFov:0,maxAngle:0,maxRelativeStep:0,wind:0,shear:0,heat:0};
     let last=null;
     function sample(){
       while(queue.length){
         const s=gl.clientWaitSync(queue[0],0,0);
         if(s===gl.TIMEOUT_EXPIRED)break;
         if(s===gl.WAIT_FAILED)probe.errors++;
         gl.deleteSync(queue.shift());probe.completed++;
       }
       if((++tick%18)===0){queue.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0));probe.fences++;probe.depth=Math.max(probe.depth,queue.length);}
     }
     function record(t){
       const wall=performance.now(),draw=graphics.info.render.frame;
       sample();
       if(window.tag==='entry'||window.tag==='plasma'||window.tag==='clouds'){
         if(n.air)window.tag=n.air.h>165?'entry':n.air.h>13.4?'plasma':'clouds';
       }
       if(window.tag&&window.tag===prevTag){
         const w=n.city,m=app.display.metro;
         const a=n.air,c=continuity;
         if(a){
           const tag=w?w.stage:a.exiting?'exit':a.stage==='dive'?'entry':null;
           const camera=w?m.camera:app.display.space.camera;
           if(tag&&Object.hasOwn(c,tag)){
             const alt=w?w.height*.001:a.h;
             c[tag]++;
             if(last?.tag===tag){
               const s=tag==='exit'||tag==='takeoff'?1:-1;
               if((alt-last.alt)*s<-.00001)c.inverted++;
               c.maxRelativeStep=Math.max(c.maxRelativeStep,Math.abs(alt-last.alt)/Math.max(1,alt,last.alt));
               c.maxAngle=Math.max(c.maxAngle,camera.quaternion.angleTo(last.rotation));
               c.maxFov=Math.max(c.maxFov,Math.abs(camera.fov-last.fov));
             }
             last={tag,alt,fov:camera.fov,rotation:camera.quaternion.clone()};
           }
           c.heat=Math.max(c.heat,a.heat);
           c.wind=Math.max(c.wind,app.sound.entryLevel?.gain.value||0);
           c.shear=Math.max(c.shear,app.sound.shearLevel?.gain.value||0);
         }
         (series[window.tag]??=[]).push({d:t-prev,wall:wall-lastWall,rendered:draw!==lastDraw,width:app.display.view.width,height:app.display.view.height,speed:w?.speed||0,h:w?.h||0,people:m.people.state.visible,slip:Math.abs(w?.driving?.slip||0)});
       }
       prev=t;lastWall=wall;lastDraw=draw;prevTag=window.tag;requestAnimationFrame(record);
     }
     requestAnimationFrame(record);
   });
   const mark=async label=>p.evaluate(label=>window.tag=label,label);
   await key();await mark('entry');await p.waitForFunction(()=>n.air?.stage==='fly',null,{timeout:35000});
   await mark('cruise');await wait(2750);
   await p.keyboard.press('l');await mark('landing');await p.waitForFunction(()=>n.city?.stage==='street');
   await mark('view');await p.keyboard.press('v');await p.waitForFunction(()=>n.city.viewMix===1);await wait(730);
   await p.keyboard.down('w');await p.waitForFunction(()=>n.city.z<18.6);await p.keyboard.up('w');await wait(290);
   await mark('seat');await p.keyboard.press('f');await p.waitForFunction(()=>n.city.driving&&!n.city.transfer);
   await mark('driving');await p.keyboard.down('w');await wait(2350);
   await mark('turbo');await p.keyboard.down('Shift');await wait(1260);await p.keyboard.down('a');await wait(347);
   await p.keyboard.up('a');await p.keyboard.up('Shift');await p.keyboard.up('w');
   await mark('seat');await p.keyboard.press('f');await p.waitForFunction(()=>!n.city.driving);await mark('');
   await p.evaluate(()=>{const w=n.city;w.x=0;w.z=23;w.yaw=w.face=0;w.pitch=.112});
   await wait(350);await mark('walk');await p.keyboard.down('w');await wait(2380);await mark('run');await p.keyboard.down('Shift');await wait(2090);
   await p.keyboard.up('Shift');await p.keyboard.up('w');
   await mark('lift');await p.keyboard.down('Space');await wait(2480);await p.keyboard.up('Space');await wait(510);
   await mark('boost');await p.keyboard.down('w');await p.keyboard.down('Shift');await wait(2520);
   await p.keyboard.up('w');await p.keyboard.up('Shift');
   await mark('landingWave');await p.keyboard.down('c');await p.waitForFunction(()=>n.city.grounded);await p.keyboard.up('c');await wait(1030);
   await mark('takeoff');await p.keyboard.press('l');await p.waitForFunction(()=>!n.city&&n.air?.stage==='fly');await mark('');
   await mark('exit');await key();await p.waitForFunction(()=>!n.air&&n.phase==='hold');await mark('');await wait(310);
   r.continuity=await p.evaluate(()=>({...continuity}));r.probe=await p.evaluate(()=>({...probe}));assert(r.probe.errors===0&&r.probe.completed>=r.probe.fences-2);
   r.segments=await p.evaluate(()=>Object.fromEntries(Object.entries(series).map(([name,a])=>{
     const d=a.map(v=>v.d).sort((x,y)=>x-y),time=d.reduce((s,x)=>s+x,0),count=d.length,max=k=>Math.max(...a.map(v=>v[k]));
     return [name,{samples:count,duration:time,fps:count/time*1000,wallFps:a.filter(v=>v.rendered).length*1000/a.reduce((s,v)=>s+v.wall,0),rendered:a.filter(v=>v.rendered).length,p95:d[Math.floor(.95*count)],max:d.at(-1),over33:d.filter(x=>x>33.4).length,maxPeople:max('people'),maxSpeed:max('speed'),height:max('h'),slip:max('slip'),resolutions:[...new Set(a.map(v=>v.width+'x'+v.height))]}];
   })));
   r.gl=await p.evaluate(()=>app.display.renderer.getContext().getError());save();assert.equal(r.gl,0);
   assert(r.continuity.inverted===0&&r.continuity.heat>.98&&r.continuity.wind>0&&r.continuity.shear>0);
   assert(r.segments.boost.maxSpeed>40&&r.segments.turbo.slip>.2);
   for(const s of Object.values(r.segments))assert(s.fps>=60&&s.wallFps>=60&&s.samples>=30);
   }else {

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

   const seat=()=>phone?click('#seatBtn'):p.keyboard.press('f');
   const foot=()=>p.evaluate(()=>{
    const m=app.display.metro,{model,actions,state,fx}=m.pilot,w=n.city,skins=[];
    model.traverse(s=>{if(s.isSkinnedMesh)skins.push(s)});
    return {action:state.active,shadow:state.shadow,bones:skins[0].skeleton.bones.length,meshes:skins.length,
     animation:Object.fromEntries(Object.entries(actions).map(([k,a])=>[k,[a.isRunning(),a.getEffectiveWeight(),a.time]])),
     joints:Array.from(skins[0].skeleton.boneMatrices).slice(40,136),cars:m.garage.models.map(x=>x.shell.name),
     jet:fx.ribbons.visible&&fx.sparks.visible,wave:m.scene.getObjectByName('Rain · impact wave').visible,lines:m.scene.getObjectByName('Velocity · peripheral streaks').visible,
     hover:w.hover,landed:w.grounded,h:w.h,speed:w.speed,near:w.distance,x:w.x,z:w.z,surge:w.surge,gl:app.display.renderer.getContext().getError()}
   });
   const ride=()=>p.evaluate(()=>{const w=n.city,c=w.driving;return {id:c?.id,car:c?.name,speed:c?.speed,x:w.x,z:w.z,yaw:w.yaw,drift:c?.slip,power:c?.power,gear:document.querySelector('#gear').textContent,
    hud:!document.querySelector('#driveHud').hidden,kmh:+document.querySelector('#carSpeed').textContent,seat:w.seat,
    carPos:w.cars.map(c=>[c.x,c.z]),gl:app.display.renderer.getContext().getError()}});
   await land();await p.waitForFunction(()=>n.city?.stage==='street');await wait(360);
   assert.equal(await p.textContent('#landText'),'이륙');
   assert(await visible('#streetPhoto'));assert(await visible('#landBtn'));
   assert(await p.evaluate(()=>app.display.metro.people.state.visible>8));
   await viewSwitch();await p.waitForFunction(()=>n.city.viewMix===1);await wait(320);await shot('suit');
   r.idle=await foot();save();assert.equal(r.idle.action,'Idle');assert.equal(r.idle.meshes,2);assert(r.idle.bones>35&&r.idle.shadow&&r.idle.cars.length===3);assert(!r.idle.gl);
   if(!offline)assert.equal(r.glb,200);
   await capture();await after();await log();await click('#album [data-id="earth"]');await p.waitForSelector('#photoView img');
   assert((await p.textContent('#photoView')).includes('미르시티'));await endlog();
   await p.keyboard.press('f');await wait(220);assert(!(await ride()).car);
   const cdp=await p.context().newCDPSession(p);
   if(phone)await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
   const drag=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
   const center=async(id,selector)=>{assert(await visible(selector),'blocked '+selector);const b=await p.locator(selector).boundingBox();return {id,x:b.x+b.width*.5,y:b.y+b.height*.5}};
   const a={id:1,x:viewport.width*.24,y:viewport.height*.61},fwd={...a,y:a.y-58};
   const move=async()=>{if(phone){await drag('touchStart',a);await drag('touchMove',fwd)}else await p.keyboard.down('w')};
   const stop=async()=>phone?drag('touchEnd'):p.keyboard.up('w');
   await move();await p.waitForFunction(()=>n.city.z<19.3);r.walk=await foot();await stop();save();
   assert(r.walk.action==='Walk'&&r.walk.animation.Walk[1]>.6&&r.walk.animation.Walk[0]);
   assert(r.walk.joints.some((v,i)=>Math.abs(v-r.idle.joints[i])>.022));
   await wait(340);assert(await visible('#seatBtn'));assert((await foot()).near<=4.12);
   await seat();await p.waitForFunction(()=>n.city?.driving&&!n.city.transfer);await wait(270);
   r.seated=await ride();save();assert.equal(r.seated.id,0);assert.equal(r.seated.seat,1);await shot('car');r.dial=await p.locator('#driveHud').boundingBox();save();assert(r.seated.hud&&r.dial&&r.dial.y>0&&r.dial.x>=0&&r.dial.x+r.dial.width<=viewport.width&&r.dial.y+r.dial.height<=viewport.height);
   await p.keyboard.press('l');await wait(150);assert(await p.evaluate(()=>n.city?.stage==='street'));
   if(phone)await drag('touchStart',await center(3,'#boostBtn'),await center(4,'#turboBtn'));
   else{await p.keyboard.down('w');await wait(530);await p.keyboard.down('Shift')}
   await p.waitForFunction(()=>n.city.driving.speed>28);r.fast=await ride();save();
   assert(r.fast.kmh>83&&r.fast.power>.82&&r.fast.z<r.seated.z-12);await shot('turbo');
   if(phone)await drag('touchEnd');
   else{
     await p.keyboard.down('a');await p.waitForFunction(()=>Math.abs(n.city.driving.slip)>.14,null,{timeout:1800});r.drift=await ride();save();
     await p.keyboard.up('a');await p.keyboard.up('w');await p.keyboard.up('Shift');
     assert(Math.abs(r.drift.yaw-r.fast.yaw)>.06&&Math.abs(r.drift.drift)>.14);
   }
   await seat();await p.waitForFunction(()=>!n.city?.driving);await after(8);
   r.out=await ride();r.exitNear=(await foot()).near;save();assert(!r.out.hud&&r.out.seat===0&&r.exitNear<3&&r.exitNear>1.45&&r.out.z<r.seated.z-11);
   if(!phone){
     await p.keyboard.down('Shift');await p.keyboard.down('s');await wait(420);r.run=await foot();
     await p.keyboard.up('s');await p.keyboard.up('Shift');save();
     assert(r.run.action==='Run'&&r.run.animation.Run[1]>.42&&r.run.animation.Run[0]);await wait(350);
     await p.keyboard.press('Space');await wait(110);await p.keyboard.press('Space');await wait(460);
     r.double=await foot();save();assert(r.double.hover&&r.double.h>1&&r.double.jet);
   }
   const up=async()=>phone?drag('touchStart',await center(3,'#boostBtn')):p.keyboard.down('Space');
   const upEnd=async()=>phone?drag('touchEnd'):p.keyboard.up('Space');
   await up();await p.waitForFunction(()=>n.city.h>9);await upEnd();await wait(850);
   r.lift=await foot();save();assert(r.lift.hover&&r.lift.jet&&r.lift.action==='Flight'&&!r.lift.gl);
   await shot('rise');assert(Math.abs((await foot()).h-r.lift.h)<.32);
   if(phone)await drag('touchStart',await center(2,'#turboBtn'));
   else{await p.keyboard.down('w');await p.keyboard.down('Shift')}
   await wait(620);r.jet=await foot();save();
   assert(r.jet.lines&&r.jet.jet&&r.jet.surge>.8&&r.jet.speed>20);await shot('jet');
   if(phone)await drag('touchEnd');else{await p.keyboard.up('w');await p.keyboard.up('Shift')}
   const down=async code=>{
     if(phone)await drag('touchStart',await center(3,'#brakeBtn'));else await p.keyboard.down(code);
     await p.waitForFunction(()=>n.city.grounded);if(phone)await drag('touchEnd');else await p.keyboard.up(code);
   };
   await down('c');await after(6);r.ground=await foot();save();assert(!r.ground.hover&&r.ground.wave&&r.ground.landed);await shot('wave');
   if(!phone){
     await wait(420);await up();await wait(820);await upEnd();r.long=await foot();save();assert(r.long.hover&&r.long.h>3);
     await down('Control');assert((await foot()).landed);await wait(300);
     await p.keyboard.press('m');assert(await p.evaluate(()=>app.sound.muted));await p.keyboard.press('m');
   }
   await viewSwitch();await p.waitForFunction(()=>n.city?.viewMix===0);await land();
   await p.waitForFunction(()=>!n.city&&n.air?.stage==='fly');await shot('returned');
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
