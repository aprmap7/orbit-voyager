// Browser check of the Mir City upgrade: citizens, landmarks, lift, helipad,
// ring courses, journal. Start `node server.cjs 4318` first, then run
//   node qa/mir.cjs pc      or      node qa/mir.cjs phone
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const pkg=name=>require(require.resolve(name,{paths:[__dirname,path.resolve(process.execPath,'../..')]}));
const {chromium,devices}=pkg('playwright'),sharp=pkg('sharp');
const dir=path.join(__dirname,'mir');fs.mkdirSync(dir,{recursive:true});
const mode=process.argv[2]||'pc',phone=mode==='phone',viewport=phone?{width:390,height:844}:{width:1920,height:1080};
const r={mode,viewport,passed:false,errors:[],failed:[],http:[],spots:{},courses:{},fps:{}};
const save=()=>fs.writeFileSync(path.join(dir,mode+'.json'),JSON.stringify(r,null,2));
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const p=await b.newPage(phone?{...devices['iPhone 13'],viewport,screen:viewport,hasTouch:true,isMobile:true,locale:'ko-KR'}:{viewport,locale:'ko-KR'});
 p.on('console',m=>{if(m.type()==='error')r.errors.push(m.text().slice(0,2300));});
 p.on('pageerror',e=>r.errors.push(e.stack?.slice(0,560)||e.message));p.on('requestfailed',q=>r.failed.push(q.url().slice(0,180)));
 p.on('response',q=>{if(q.status()>=400)r.http.push(q.url().slice(0,180));});
 p.setDefaultTimeout(20000);
 const wait=ms=>p.waitForTimeout(ms),press=k=>p.keyboard.press(k);
 const load=async()=>{await p.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:60000});await p.evaluate(async()=>{window.app=await import('./main.js');window.n=app.nav;});};
 const shot=async name=>{const snap=await p.screenshot({path:path.join(dir,mode+'-'+name+'.png'),scale:'css'});const s=await sharp(await sharp(snap).resize(240).png().toBuffer()).stats();assert(s.channels.some(c=>c.stdev>13),'blank '+name);};
 // Saving a picture stalls the page, so frame timing pauses for it.
 const moving=async name=>{const t=await p.evaluate(()=>{const t=tag;tag='';return t;});await shot(name);await p.evaluate(t=>{tag=t;},t);};
 // Put the pilot somewhere, on foot or in the suit, looking a given way.
 const stand=(x,z,h=0,yaw=0,pitch=0,fly=false)=>p.evaluate(a=>{const [x,z,h,yaw,pitch,fly]=a;Object.assign(n.city,{x,z,h,yaw,face:yaw,pitch,hover:fly,grounded:!fly,vx:0,vy:0,vz:0,room:undefined});},[x,z,h,yaw,pitch,fly]);
 try{
   await p.goto('http://127.0.0.1:4318/');await load();
   await p.evaluate(async()=>{
     window.S=await import('./skyway.js');window.C=await import('./tour.js');window.L=await import('./layout.js');
     // Steering for the two courses goes through the game's own update loop.
     const base=n.update.bind(n),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
     window.auto=null;n.update=(dt,s)=>base(dt,window.auto&&n.city?{...s,...window.auto()}:s);
     const along=(id,a,b,lat=0)=>{const t=S.tracks.find(t=>t.id===id),list=[],k=Math.sign(b-a);for(let s=a;(b-s)*k>0;s+=6*k)list.push(S.pointAt(t,s,lat));list.push(S.pointAt(t,b,lat));return list;};
     window.driveCourse=()=>{const pts=[...along('west',0,111),...along('loop',118,480,1.5),...along('east',106,0),{x:10,z:3.7},{x:-6,z:3.7}];let i=0;
       window.auto=()=>{const c=n.city.driving;if(!c)return {};while(i<pts.length-1&&Math.hypot(pts[i].x-c.x,pts[i].z-c.z)<7)i++;const p=pts[i],q=pts[Math.min(pts.length-1,i+2)],want=Math.atan2(c.x-p.x,c.z-p.z),err=wrap(want-c.yaw),bend=Math.abs(wrap(Math.atan2(p.x-q.x||1e-6,p.z-q.z)-want)),fast=Math.max(12,46-bend*46-Math.abs(err)*40);
         return {x:clamp(-err*3.2,-1,1),y:c.speed<fast?1:-.25,run:i>30&&c.speed<fast&&Math.abs(err)<.1};};};
     window.flyCourse=()=>{const g=C.courses[1].gates;let i=0;window.auto=()=>{const w=n.city;while(i<g.length&&(w.x-g[i].x)*g[i].dx+(w.h+1.05-g[i].y)*g[i].dy+(w.z-g[i].z)*g[i].dz>.05)i++;if(i>=g.length)return {y:0};
       const p=g[i],dx=p.x-w.x,dz=p.z-w.z,dy=p.y-1.05-w.h,flat=Math.hypot(dx,dz);w.yaw=Math.atan2(-dx,-dz);return {y:1,x:0,run:dy/Math.max(1,flat)<.42&&flat>9,boost:dy>.5,brake:dy<-1.4};};};
     // Frame times, and on the street the closest any citizen comes to the car.
     window.tag='';window.series={};window.gap=9;let last=0;
     const tick=t=>{if(tag&&last)(series[tag]??=[]).push(t-last);last=t;
       const c=n.city?.driving;if(tag==='street'&&c&&c.speed>2)for(const a of app.display.metro.people.walkers){if(Math.abs(a.y-c.y)>2)continue;const dx=a.x-c.x,dz=a.z-c.z,s=Math.sin(c.yaw),k=Math.cos(c.yaw),u=Math.abs(dx*k-dz*s)-1.02,v=Math.abs(dx*s+dz*k)-2.35;gap=Math.min(gap,u>0&&v>0?Math.hypot(u,v):Math.max(u,v));}
       requestAnimationFrame(tick);};requestAnimationFrame(tick);
   });
   await p.click('#start');await p.keyboard.press('e');await p.waitForFunction(()=>!!n.air);
   await p.evaluate(()=>{for(let i=0;i<3300&&n.air.age<17;i++)n.update(1/120,{x:0,y:0,boost:false,brake:false});});
   await p.waitForFunction(()=>n.air?.stage==='fly');await press('l');await p.waitForFunction(()=>n.city?.stage==='street');await wait(700);
   r.people=await p.evaluate(()=>({...app.display.metro.people.state}));save();
   assert.equal(r.people.source,'Citizens.glb');assert(r.people.total>400&&r.people.visible>8&&r.people.updates<200);

   // Guide: every press names another target.
   const names=new Set();for(let i=0;i<4;i++){await press('g');await wait(120);names.add(await p.textContent('#guideName'));}assert(names.size>=4,'guide '+[...names]);
   // The tower: up by lift, then a look over the rail.
   const taken=async id=>{await p.waitForFunction(id=>app.journal.hasSpot(id),id,{timeout:9000});r.spots[id]=await p.evaluate(id=>localStorage.getItem('stardrift.log.1.earth.spot.'+id)?.length||0,id);save();assert(r.spots[id]>4000,'photo '+id);};
   await taken('whale');
   await p.evaluate(()=>{const {x,z}=L.lift;Object.assign(n.city,{x:x-1,z:z+.8,h:0,hover:false,grounded:true,vx:0,vy:0,vz:0});});await wait(150);await press('f');
   await p.waitForFunction(()=>n.city.h>133.9&&!n.city.ride);await stand(-12,-98.5,134,2.45,-.3);await taken('tower');await shot('deck');
   await stand(0,-238,0,0,.18);await taken('port');await stand(54,-112,25,-Math.PI/2);await taken('tunnel');
   await stand(222,-84,0,-Math.PI/2,.05);await taken('garden');await stand(56,222,0,Math.PI,.35);await taken('harbor');await shot('harbor');
   // K at a landmark takes the picture again.
   const at=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('stardrift.log.1.earth.spot.harbor')).at),before=await at();await press('k');await wait(300);assert(await at()>before,'retake');

   // Street traffic against the crowd, at turbo.
   const board=async(x,z,yaw)=>{await p.evaluate(a=>{const [x,z,yaw]=a,w=n.city;Object.assign(w.cars[0],{x,z,y:0,yaw,vx:0,vz:0,speed:0,steer:0});Object.assign(w,{x:x+Math.cos(yaw)*1.9,z:z-Math.sin(yaw)*1.9,h:0,yaw,pitch:0,hover:false,grounded:true,vx:0,vy:0,vz:0});},[x,z,yaw]);await wait(120);await press('f');await p.waitForFunction(()=>n.city.driving&&!n.city.transfer);};
   const leave=async()=>{await p.evaluate(()=>{window.auto=()=>({x:0,y:0,brake:true});});await p.waitForFunction(()=>n.city.speed<.4);await p.evaluate(()=>{window.auto=null;});await press('f');await p.waitForFunction(()=>!n.city.driving);};
   await board(3.4,72,0);await p.evaluate(()=>{tag='street';window.auto=()=>({x:0,y:1,run:true});});await wait(2600);await moving('street');await p.evaluate(()=>{tag='';});await leave();
   // Both ring courses.
   await board(-9,3.7,Math.PI/2);await p.evaluate(()=>{tag='drive';driveCourse();});await p.waitForFunction(()=>n.city.tour.run?.next>6,null,{timeout:30000});await moving('drive');
   await p.waitForFunction(()=>n.city.tour.last?.course.id==='drive',null,{timeout:45000});await p.evaluate(()=>{tag='';});r.courses.drive=await p.evaluate(()=>{const o=n.city.tour.last;return {time:o.time,missed:o.missed,medal:o.medal};});await leave();
   await stand(0,18,8.3,0,0,true);await p.evaluate(()=>{tag='flight';flyCourse();});await p.waitForFunction(()=>n.city.tour.last?.course.id==='flight',null,{timeout:45000});await p.evaluate(()=>{tag='';window.auto=null;});
   r.courses.flight=await p.evaluate(()=>{const o=n.city.tour.last;return {time:o.time,missed:o.missed,medal:o.medal};});r.gap=await p.evaluate(()=>gap);save();
   assert(r.courses.drive.missed<=1&&r.courses.flight.missed<=1,'rings missed');assert(r.gap>0,'a citizen was hit '+r.gap);
   // Helipad: descend, touch down, call the shuttle, come back.
   await stand(87,-86,72,0,-.2,true);await p.keyboard.down('c');await p.waitForFunction(()=>n.city.grounded);await p.keyboard.up('c');assert(await p.evaluate(()=>n.city.onPad()===2));await shot('pad');
   await press('l');await p.waitForFunction(()=>!n.city&&n.air?.stage==='fly');await press('l');await p.waitForFunction(()=>n.city?.stage==='street');
   r.fps=await p.evaluate(()=>Object.fromEntries(Object.entries(series).map(([k,a])=>{const d=[...a].sort((x,y)=>x-y);return [k,{frames:d.length,fps:+(d.length/d.reduce((s,x)=>s+x,0)*1000).toFixed(1),p95:+d[Math.floor(d.length*.95)].toFixed(1),max:+d.at(-1).toFixed(1)}];})));
   r.gl=await p.evaluate(()=>app.display.renderer.getContext().getError());assert.equal(r.gl,0);
   // Photographs and records survive a reload.
   await p.reload();await load();r.restored=await p.evaluate(()=>[app.journal.spotCount,Object.keys(n.records).length]);assert.deepEqual(r.restored,[6,2]);
   assert.equal(r.errors.length+r.failed.length+r.http.length,0);r.passed=true;
 }finally{save();console.log(mode,r.passed,JSON.stringify({fps:r.fps,courses:r.courses,gap:r.gap}),r.errors.slice(0,2),r.http);await b.close();}
})().catch(e=>{console.error(e.stack?.slice(0,650));process.exitCode=1;});
