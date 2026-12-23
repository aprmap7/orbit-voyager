// Local integration, repeated landing, collision and transfer checks.
import assert from 'node:assert/strict';
import {Navigator} from '../dist/navigation.js';
import {canLand,platform,eye,transferDuration} from '../dist/surface.js';
import {writeFileSync} from 'node:fs';
const r={passed:false,journeys:0,blocked:0,cycles:0,queued:0};
const still={x:0,y:0,boost:false,brake:false};
for(const hz of [30,60,120]){
 const n=new Navigator(()=>{});
 const step=(seconds,action={})=>{
   const i={...still,...action};
   for(let k=0;k<Math.round(hz*seconds);k++){
     n.update(1/hz,i);
     assert(Number.isFinite(n.clearance+n.time+n.speed));
     if(n.city){
       assert(n.near.id==='earth'&&n.air.body===n.near);
       assert(n.city.h>=0&&n.city.h<=152);
       assert(Math.abs(n.clearance*1e3-n.city.height)<.001);
     }
   }
 };
 for(const b of n.bodies){
   n.reset(b.id);assert(!n.land());r.blocked++;
   if(b.id==='earth'||!n.toggleAir())continue;
   step(16);assert(!canLand(n)&&!n.land());r.blocked++;
 }
 for(const aspect of [16/9,390/844]){
   n.reset('earth',aspect);assert(n.toggleAir());step(7);assert(!canLand(n)&&!n.land());
   step(7);assert(canLand(n));const flight=n.air;
   for(let j=0;j<2;j++){
     const h=n.air.h;assert(n.land());assert(!n.land()&&!n.toggleAir());step(transferDuration+.15);
     const w=n.city;assert.equal(w.stage,'street');assert(w.grounded&&w.h===0);
     step(.12,{boost:true});step(.1);assert(w.h>.25&&!w.hover);step(1);assert(w.grounded);
     step(2.7,{x:1});assert(w.x<=9.661&&w.x>9,'facade collision');
     step(w.x/6.65,{x:-1});step(.4);assert(Math.abs(w.x)<2);
     step(2,{boost:true});step(.8);assert(w.hover&&w.h>16&&Math.abs(w.vy)<.1);
     step(2.5,{brake:true});assert(w.grounded);
     step(17,{boost:true});assert.equal(w.h,152);step(1,{y:1});step(.7);
     assert(w.hover&&w.z<13);
     assert(n.land());assert(!n.land()&&!n.toggleAir());step(transferDuration+.2);
     assert(!n.city&&n.air===flight&&n.air.stage==='fly'&&Math.abs(n.air.h-h)<.0001);r.cycles++;
   }
   assert(n.land());step(transferDuration+.4);
   const w=n.city;w.x=0;w.z=-56;
   step(3.2,{boost:true});assert(w.h+eye<=platform-1.9);
   assert(n.land());step(1);assert(Math.abs(w.z+56)>4);step(transferDuration-.8);
   assert(n.toggleAir());step(7.3);assert(!n.air&&!n.city&&n.phase==='hold');
   n.warp('mars');step(14);assert(n.near.id==='mars'&&n.phase==='hold');r.journeys++;
   n.reset('earth',aspect);n.toggleAir();step(14);assert(n.land());step(transferDuration+.4);n.warp('saturn');step(35);
   assert(!n.city&&!n.air&&n.phase==='hold'&&n.near.id==='saturn');r.queued++;
 }
}
r.passed=true;
console.log(r);writeFileSync(new URL('./city/surface.json',import.meta.url),JSON.stringify(r,null,2));
