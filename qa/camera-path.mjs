import {PerspectiveCamera} from '../dist/vendor/three.module.min.js';
import {follow} from '../dist/city-camera.js';
import {Navigator} from '../dist/navigation.js';
import {transferDuration} from '../dist/surface.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const result={passed:false,flights:0,wallPans:0,frames:0,maxFov:0,fastestAngle:0,midpoint:0};
for(const aspect of [16/9,390/844])for(const first of [true,false])for(const hz of [30,60,120]){
 const n=new Navigator(()=>{}),cam=new PerspectiveCamera(),view={aspect},dt=1/hz;
 const flight={narrow:aspect<1?1:0,z:first?-.8:Math.max(11.8,1.98+9.35/aspect),fov:first?68:57};
 flight.rise=first?0:flight.z*(aspect<1?.219:3.34/11.8);
 const zero={x:0,y:0,boost:false,brake:false};
 let prev=null;
 function tick(input=zero,monitor=false){
   n.update(dt,input);
   if(!n.city)return;
   follow(n.city,view,cam,n.time,false,first,flight);result.frames++;
   const p=cam.position;
   assert(Number.isFinite(p.x+p.y+p.z+cam.fov));
   if(n.city.airMix>.1&&n.city.airMix<.9)result.midpoint++;
   if(monitor&&prev){
     const df=Math.abs(cam.fov-prev.f),angle=cam.quaternion.angleTo(prev.q);
     result.maxFov=Math.max(result.maxFov,df);result.fastestAngle=Math.max(result.fastestAngle,angle);
     assert(df<1.5&&angle<.09,'lens discontinuity');
   }
   prev={f:cam.fov,q:cam.quaternion.clone()};
 }
 n.reset('earth',aspect);n.toggleAir();
 for(let i=0;i<15*hz;i++)tick();
 assert(n.land());for(let i=0;i<(transferDuration+.12)*hz;i++)tick(zero,true);
 const w=n.city;assert.equal(w.stage,'street');
 const firstLook=cam.position.clone();w.toggleView();
 for(let i=0;i<hz;i++)tick(zero,true);assert(cam.position.distanceTo(firstLook)>3.3);
 for(let i=0;i<2*hz;i++)tick({...zero,x:1});
 for(let i=0;i<hz*.8;i++)tick();
 w.turn(.3465,-.1638);
 for(let i=0;i<hz*1.35;i++)tick({...zero,boost:true});
 for(let i=0;i<hz*.68;i++)tick();
 assert(w.hover&&w.reveal>.95&&cam.position.x<w.x-.5,'shoulder arm obstructed near facade');
 result.wallPans++;
 w.toggleView();for(let i=0;i<hz;i++)tick();assert(w.reveal<.01&&w.viewMix===0);
 w.toggleView();for(let i=0;i<hz;i++)tick();
 assert(n.land());for(let i=0;i<(transferDuration+.12)*hz;i++)tick(zero,true);
 assert(!n.city&&n.air?.stage==='fly');assert(Math.abs(cam.fov-flight.fov)<.05);
 result.flights++;
}
result.passed=true;console.log(result);writeFileSync('qa/explorer/camera.json',JSON.stringify(result,null,2));
