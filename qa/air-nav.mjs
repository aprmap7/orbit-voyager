import {Navigator} from '../dist/navigation.js';
import {canEnter} from '../dist/atmosphere.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const r={passed:false,trips:0,recoveries:0,earlyExit:0,skims:0,orbits:0,manual:0,queued:0};
const ids='earth venus mars jupiter saturn uranus neptune'.split(' ');
const none={x:0,y:0,boost:false,brake:false};
for(const hz of [30,60,120]){
 const dt=1/hz;
 let events=[];
 const n=new Navigator(t=>events.push(t));
 const run=(sec,input=none)=>{for(let j=0;j<Math.round(hz*sec);j++){
    n.update(dt,input);
    assert(Number.isFinite(n.speed+n.clearance+n.orientation.w)&&Math.abs(n.orientation.length()-1)<.000001);
    if(n.air)assert(n.clearance>=n.air.floor-.001);
 }};
 for(const b of n.bodies){
   n.reset(b.id);
   assert.equal(canEnter(n),ids.includes(b.id));
   if(!ids.includes(b.id)){assert(!n.toggleAir());continue;}
   for(const aspect of [1.6,.462]){
     n.reset(b.id,aspect);events=[];assert(n.toggleAir());
     const a=n.air;
     run(8.5);assert(a.entered&&events.includes('entry'),b.id+' entry');run(7.6);
     if(a.giant){
       assert(a.warning&&events.includes('pressure'));assert(a.pressure>4.98);
       run(4.6);assert(!a.warning&&a.pressure<1&&events.includes('clear'));r.recoveries++;
     }
     assert.equal(a.stage,'fly');
     const bottom=n.clearance;n.toggleAir();run(7.5);
     assert.equal(n.phase,'hold');assert(!n.air&&n.speed===0&&n.clearance>bottom);
     assert.equal(n.near.id,b.id);assert(n.orbit());r.orbits++;run(.1);assert(n.toggleAir());run(.7);
     n.toggleAir();run(7.5);assert(n.anchor===b&&!n.air);r.earlyExit++;r.trips++;
     n.reset(b.id,aspect);events=[];run(18,{...none,boost:true});
     assert(events.includes('skim'),b.id+' friction');assert(!n.air&&n.phase==='safe');
     assert(n.toggleAir());run(1);n.toggleAir();run(7.6);assert(!n.air);r.skims++;
     n.reset(b.id,aspect);assert(n.toggleAir());run(8.4);
     run(12,{...none,x:.12,y:.96});run(8);
     assert(!n.air&&n.anchor===b,b.id+' ascent');r.manual++;
     n.reset(b.id,aspect);n.toggleAir();run(12);
     n.warp('moon');run(19);assert(n.near.id==='moon'&&!n.air&&!n.plan&&n.speed===0);
     r.queued++;
   }
 }
}
r.passed=true;fs.mkdirSync('qa/air',{recursive:true});fs.writeFileSync('qa/air/navigation.json',JSON.stringify(r,null,2));console.log(r);
