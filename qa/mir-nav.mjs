// Upgraded Mir City: roads, ramps, rails, tunnels, helipads, lift, dome and courses.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {Navigator} from '../dist/navigation.js';
import {eye,transferDuration} from '../dist/surface.js';
import {tower,lift,pads,garden,reach,quay,blocks,containers} from '../dist/layout.js';
import {tracks,loop,pointAt,covered,slab,tube,arcades} from '../dist/skyway.js';
import {courses,spots} from '../dist/tour.js';
import {interact} from '../dist/garage.js';

const r={passed:false,ramps:0,laps:{},rails:0,pads:0,lift:0,dome:0,tunnel:0,under:0,boulevard:0,edges:0,exits:0,takeoffs:0,flow:0,wander:0,maxStep:0};
const still={x:0,y:0,boost:false,brake:false,run:false},wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const events=[];
function city(){
 const n=new Navigator((type,data)=>events.push([type,data]));n.records={};
 n.reset('earth',16/9);assert(n.toggleAir());
 for(let i=0;i<120*15;i++)n.update(1/120,still);
 assert(n.land());for(let i=0;i<120*(transferDuration+.1);i++)n.update(1/120,still);
 assert.equal(n.city.stage,'street');return n;
}
function sane(w){
 assert(Number.isFinite(w.x+w.z+w.h+w.vx+w.vz+w.vy),'finite');
 assert(Math.abs(w.x)<=reach+.01&&Math.abs(w.z)<=reach+.01&&w.h>=0&&w.h<=152);
 for(const [x,z,a,b,top,base] of w.barriers)
   assert(!(Math.abs(w.x-x)<a-.36&&Math.abs(w.z-z)<b-.36&&w.h<top-.45&&w.h>base-.2),'inside a wall '+[x,z,top,base,w.x,w.z,w.h]);
}
// Pure pursuit along a list of points. Speed eases for the corner ahead.
function pilotCar(n,hz,points,{boost=()=>false,onStep=()=>{},limit=90,reachDist=7}={}){
 const w=n.city,c=w.driving;let i=0,t=0,py=c.y;
 while(i<points.length&&t<limit){
   const p=points[i],dx=p.x-c.x,dz=p.z-c.z,d=Math.hypot(dx,dz);
   if(d<reachDist){i++;continue;}
   const q=points[Math.min(points.length-1,i+2)],want=Math.atan2(-dx,-dz),err=wrap(want-c.yaw);
   const bend=Math.abs(wrap(Math.atan2(-(q.x-p.x)||1e-6,-(q.z-p.z))-want)),fast=Math.max(12,46-bend*46-Math.abs(err)*40);
   n.update(1/hz,{...still,x:clamp(-err*3.2,-1,1),y:c.speed<fast?1:-.25,run:boost(i)&&c.speed<fast&&Math.abs(err)<.1});t+=1/hz;
   r.maxStep=Math.max(r.maxStep,Math.abs(c.y-py));assert(Math.abs(c.y-py)<.62,'height jump '+[c.y,py,c.x,c.z]);py=c.y;
   sane(w);onStep(c,t);
 }
 assert(i>=points.length,'route finished '+i+'/'+points.length+' at '+[c.x.toFixed(1),c.y.toFixed(1),c.z.toFixed(1)]);
 return t;
}
const seat=(n,x,z,yaw,y=0)=>{
 const w=n.city,c=w.cars[0];Object.assign(c,{x,z,y,yaw,vx:0,vz:0,speed:0});
 w.x=x+Math.cos(yaw)*1.9;w.z=z-Math.sin(yaw)*1.9;w.h=y;w.grounded=true;w.hover=false;w.yaw=yaw;
 n.update(1/120,still);assert(interact(w),'board');for(let i=0;i<120;i++)n.update(1/120,still);assert(w.driving&&!w.transfer);return c;
};
const along=(t,a,b,lat=0,step=6)=>{const list=[],k=Math.sign(b-a);for(let s=a;(b-s)*k>0;s+=step*k)list.push(pointAt(t,s,lat));list.push(pointAt(t,b,lat));return list;};

for(const hz of [30,60,120]){
 const n=city(),w=n.city;
 // Every ramp, up and down, from the street to the loop.
 for(const t of tracks){
   if(t===loop||t.ground)continue;
   const street=t.nodes[0].y<1?0:t.length,top=street?0:t.length;
   for(const up of [true,false]){
     const from=up?street:top,to=up?top:street,p=pointAt(t,from),q=pointAt(t,from+(to>from?4:-4));
     const c=seat(n,p.x,p.z,Math.atan2(-(q.x-p.x),-(q.z-p.z)),p.y);
     pilotCar(n,hz,along(t,from,to).slice(1),{reachDist:6});
     assert(Math.abs(c.y-pointAt(t,to).y)<1.4,t.id+' end height '+c.y);
     interact(w);for(let i=0;i<hz;i++)n.update(1/hz,still);assert(!w.driving);
     assert(Math.abs(w.h-c.y)<1.1,'pilot left the deck '+[w.h,c.y]);r.ramps++;r.exits++;
   }
 }
 // The timed drive, through every gate in order.
 {
   seat(n,-9,3.7,Math.PI/2);events.length=0;
   const path=[...along(tracks.find(t=>t.id==='west'),0,111),...along(loop,118,480,1.5),...along(tracks.find(t=>t.id==='east'),106,0),{x:10,z:3.7}];
   pilotCar(n,hz,path,{boost:i=>i>30,limit:80});
   const end=events.find(e=>e[0]==='course'&&e[1].state==='finish')?.[1];
   assert(end,'drive course finish '+JSON.stringify(events.filter(e=>e[0]==='course').map(e=>e[1].state+(e[1].index??''))));
   assert.equal(end.missed,0);assert(end.record&&n.records.drive===end.time);r.laps['drive'+hz]=+end.time.toFixed(2);
   assert(events.some(e=>e[0]==='spot'&&e[1].id==='tunnel'),'tunnel photo spot');
   interact(w);for(let i=0;i<hz;i++)n.update(1/hz,still);
 }
 // Full throttle into the rails: the car must stay on the deck.
 for(const s of [20,150,195,260,350,409,470,640,700]){
   const p=pointAt(loop,s,1),c=seat(n,p.x,p.z,p.yaw+.6,p.y);
   for(let i=0;i<hz*2.2;i++){n.update(1/hz,{...still,y:1,run:true,x:i%hz<hz*.5?-1:.4});sane(w);assert(c.y>17.5,'fell off the loop '+[s,c.x,c.y,c.z]);}
   interact(w);for(let i=0;i<hz;i++)n.update(1/hz,still);assert(w.h>17.5);r.rails++;
   // On foot, a sprint into the same rail also holds.
   for(let i=0;i<hz*1.5;i++){n.update(1/hz,{...still,y:1,run:true,x:.5});assert(w.h>17.5&&w.grounded,'walker rail '+[w.x,w.h,w.z]);}
 }
 // Street traffic under the ramps: no teleport, no lift, no wedge.
 for(const [x,z,yaw] of [[-60,3.7,-Math.PI/2],[60,3.7,Math.PI/2],[-112,-190,0],[-112,-150,Math.PI],[112,150,0],[150,-112,-Math.PI/2],[-150,112,-Math.PI/2],[-30,-6,Math.PI],[30,-6,Math.PI]]){
   const c=seat(n,x,z,yaw,0);let ox=c.x,oz=c.z;
   for(let i=0;i<hz*2.4;i++){n.update(1/hz,{...still,y:1});sane(w);assert(Math.hypot(c.x-ox,c.z-oz)<33/hz*1.4+.5,'teleport '+[x,z,c.x,c.z,ox,oz]);ox=c.x;oz=c.z;}
   interact(w);for(let i=0;i<hz;i++)n.update(1/hz,still);r.under++;
 }
}
// The outer boulevard is a real road on all four sides. Its far kerb, the quay
// and the terminal front hold walkers, cars and the flying suit alike.
for(const hz of [30,60,120]){
 const n=city(),w=n.city,line=(x,z,u,v)=>{const l=Math.hypot(u-x,v-z);return Array.from({length:Math.ceil(l/8)},(_,i)=>{const k=Math.min(1,(i+1)*8/l);return {x:x+(u-x)*k,z:z+(v-z)*k};});};
 for(const [x,z,u,v] of [[283.7,262,283.7,-262],[276.3,-262,276.3,262],[-283.7,-262,-283.7,262],[-276.3,262,-276.3,-262],[262,276.3,-262,276.3],[-262,283.7,-24,283.7],[134,283.7,262,283.7],[-262,-283.7,-112,-283.7],[262,-283.7,112,-283.7]]){
   seat(n,x,z,Math.atan2(-(u-x),-(v-z)));pilotCar(n,hz,line(x,z,u,v),{boost:i=>i>4&&i<24});
   interact(w);for(let i=0;i<hz;i++)n.update(1/hz,still);assert(!w.driving);r.boulevard++;
 }
 const push=(x,z,h,yaw,check,name)=>{
   Object.assign(w,{x,z,h,vx:0,vy:0,vz:0,hover:h>3,grounded:h<=3});w.yaw=yaw;
   for(let i=0;i<hz*2.5;i++){n.update(1/hz,{...still,y:1,run:true});sane(w);}
   assert(check(),name+' '+[w.x,w.h,w.z]);r.edges++;
 };
 for(const h of [0,40,130]){
   push(284,0,h,-Math.PI/2,()=>w.x>290&&w.x<=reach,'east gap');push(0,-284.5,Math.max(h,40),0,()=>w.z<-290&&w.z>=-reach,'over the terminal');
   push(56,277,h,Math.PI,()=>w.z>281&&w.z<=quay.z+.01,'quay');push(-284,56,h,Math.PI/2,()=>w.x<-288.9&&w.x>=-reach,'west pier');
 }
 push(284,28,0,-Math.PI/2,()=>w.x>289&&w.x<289.7,'east facade');push(20,-271,0,0,()=>w.z>-276.8&&w.z<-276,'terminal glass');push(88,-270,0,0,()=>w.z>-276.8&&w.z<-276,'terminal wing');
}
for(const hz of [30,60,120]){
 const n=city(),w=n.city,go=(sec,i={},check=()=>{})=>{for(let k=0;k<Math.round(sec*hz);k++){n.update(1/hz,{...still,...i});sane(w);check();}};
 const drop=(x,z,h)=>{Object.assign(w,{x,z,h,vx:0,vy:0,vz:0,hover:true,grounded:false});go(.05);};
 // Helipads: touch down, stand, call the shuttle from the pad, come back.
 for(const p of pads){
   drop(p.x+3,p.z-2,p.y+9);go(3,{brake:true});
   assert(w.grounded&&Math.abs(w.h-p.y)<.01&&w.onPad()===p.id,p.name+' '+w.h);r.pads++;
 }
 // Under the loop the suit bumps the deck instead of passing through it.
 drop(-112,-60,2);go(4,{boost:true});assert(w.h+eye<=pointAt(loop,loop.nodes.find(q=>q.x<-111&&q.z<-59).s).y-slab+.05&&w.h>18,'under deck '+w.h);
 // From above it lands on the deck and walks down the ramp to the street.
 drop(-112,-70,34);go(2.6,{brake:true});assert(w.grounded&&Math.abs(w.h-25)<.4,'on deck '+w.h);
 w.yaw=w.face=0;drop(-112,-110,29);go(2,{brake:true});assert(w.grounded&&w.h>20);
 let air=0;go(13.4,{y:1,run:true},()=>{if(!w.grounded)air++;});assert(air===0&&w.h<.5&&w.z<-255,'walk the ramp '+[air,w.h,w.z]);
 // Tunnel walls hold in flight, from the inside and the outside.
 const mid=(loop.tunnels[0][0]+loop.tunnels[0][1])/2,c=pointAt(loop,mid);
 drop(c.x,c.z,c.y+2.5);w.yaw=0;go(1.4,{y:1,run:true});assert(Math.abs(w.z-c.z)<loop.half&&w.h>=c.y-.01&&w.h<c.y+tube,'inside tube '+[w.z,w.h]);
 go(1.5,{boost:true});assert(w.h+eye<c.y+tube,'tube roof');
 drop(c.x,c.z+13,c.y+2.5);w.yaw=0;go(1.6,{y:1,run:true});assert(w.z>c.z+loop.half,'outside tube '+w.z);
 drop(c.x,c.z,c.y+16);go(2,{brake:true});assert(w.grounded&&Math.abs(w.h-c.y-tube-.7)<.05,'tube roof landing '+w.h);
 const a=arcades[0].nodes[8];drop(a.x,a.z,1);w.yaw=Math.PI/2;go(1.5,{y:1,run:true});assert(Math.abs(w.x)<arcades[0].half,'arcade wall');r.tunnel++;
 // Observatory lift, guard rail, leap, and a take-off straight from the deck.
 Object.assign(w,{x:lift.x-1,z:lift.z+.8,h:0,hover:false,grounded:true,vx:0,vy:0,vz:0});go(.1);assert(w.nearLift());assert(interact(w));go(7.5);
 assert(!w.ride&&Math.abs(w.h-tower.deck)<.01&&w.grounded,'lift top '+w.h);
 w.yaw=w.face=0;go(.7,{y:1});assert(Math.hypot(w.x-tower.x,w.z-tower.z)<tower.r&&w.grounded&&w.h===tower.deck,'walk onto the deck');
 for(let k=0;k<8;k++){w.yaw=k*Math.PI/4;go(2.6,{y:1,run:true});assert(w.h===tower.deck,'deck rail '+[k,w.x,w.z,w.h]);}
 assert(events.some(e=>e[0]==='spot'&&e[1].id==='tower'));
 Object.assign(w,{x:lift.x,z:lift.z,vx:0,vz:0});go(.1);assert(interact(w));go(7.5);assert(w.h===0&&w.grounded);r.lift++;
 // Dome: in through a doorway, held by the glass, over the top on foot.
 Object.assign(w,{x:garden.x,z:garden.z+22,h:0,vx:0,vy:0,vz:0});w.yaw=0;go(1.6,{y:1});assert(Math.hypot(w.x-garden.x,w.z-garden.z)<garden.r-1,'dome door '+w.z);
 w.yaw=Math.PI*.25;go(3,{y:1,run:true});assert(Math.hypot(w.x-garden.x,w.z-garden.z)<garden.r,'dome wall');
 const o=garden.r*.95;Object.assign(w,{x:garden.x+o,z:garden.z+o,h:0,vx:0,vz:0});w.yaw=Math.PI*.25;go(2,{y:1,run:true});assert(Math.hypot(w.x-garden.x,w.z-garden.z)>garden.r,'dome outside');
 drop(garden.x,garden.z,40);go(3,{brake:true});assert(w.grounded&&w.h>garden.r-.5,'dome roof');r.dome++;
 // The flight course, flown gate to gate.
 {
   const g=courses[1].gates;drop(0,18,8.3);events.length=0;let i=0,t=0;
   while(i<g.length&&t<70){
     const p=g[i],dx=p.x-w.x,dz=p.z-w.z,dy=p.y-1.05-w.h,k=(w.x-p.x)*p.dx+(w.h+1.05-p.y)*p.dy+(w.z-p.z)*p.dz;
     if(k>.05){i++;continue;}
     w.yaw=Math.atan2(-dx,-dz);const flat=Math.hypot(dx,dz),need=dy/Math.max(1,flat);
     n.update(1/hz,{...still,y:1,run:need<.42&&flat>9,boost:dy>.5,brake:dy<-1.4});t+=1/hz;sane(w);
   }
   const end=events.find(e=>e[0]==='course'&&e[1].state==='finish')?.[1];
   assert(end,'flight course '+i+' '+JSON.stringify(events.filter(e=>e[0]==='course').map(e=>e[1].state+(e[1].index??''))));
   assert(end.missed<=1);r.laps['flight'+hz]=+end.time.toFixed(2);
 }
 // The shuttle finds open sky from every awkward spot.
 const spotsUnder=[[-112,-60,0],[-60,3.7,0],[3,-104,0],[-5.1,-93.7,0],[0,140,0],[garden.x,garden.z,0],[0,-270,0],[c.x,c.z,c.y]];
 for(const [x,z,h] of [...spotsUnder,...pads.map(p=>[p.x,p.z,p.y]),[8,-104,tower.deck],[-112,-70,25]]){
   const m=city(),q=m.city;Object.assign(q,{x,z,h,vx:0,vy:0,vz:0,grounded:true,hover:false});m.update(1/hz,still);
   const y=q.h;assert(m.land(),'take-off '+[x,z,h]);
   for(let i=0;i<hz*2.6;i++)m.update(1/hz,still);
   assert(!covered(q.x,q.z,y),'open column '+[x,z,h,q.x,q.z]);
   if(h>40)assert(Math.hypot(q.x-x,q.z-z)<.6,'left the pad');
   for(let i=0;i<hz*(transferDuration-2.4);i++)m.update(1/hz,still);assert(!m.city&&m.air.stage==='fly');r.takeoffs++;
 }
 // Loop traffic brakes for a pilot standing in its lane, then moves on.
 const f=w.flow[0];Object.assign(w,{hover:false,grounded:true,vx:0,vy:0,vz:0});
 const ahead=pointAt(loop,f.s-30,-3.15);Object.assign(w,{x:ahead.x,z:ahead.z,h:ahead.y});
 let close=Infinity;go(7,{},()=>{close=Math.min(close,...w.flow.map(q=>Math.hypot(q.x-w.x,q.z-w.z)));});
 assert(close>3.2&&Math.min(...w.flow.map(q=>q.v))<1,'traffic stops '+close);
 for(const q of w.flow)for(const p of w.flow)if(p!==q)assert(Math.hypot(p.x-q.x,p.z-q.z)>4.2,'traffic spacing');
 Object.assign(w,{x:0,z:23,h:0});go(6);assert(w.flow.every(q=>q.v>6),'traffic resumes');r.flow++;
}
// Random walks and flights over the whole map.
{
 const n=city(),w=n.city;let seed=77;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
 for(let k=0;k<420;k++){
   if(k%30===0){const b=[rnd()*540-270,rnd()*540-270];Object.assign(w,{x:Math.round(b[0]/56)*56+rnd()*8-4,z:b[1],h:140,vx:0,vy:0,vz:0,hover:true,grounded:false});w.x=clamp(w.x,-286,286);}
   w.yaw=rnd()*6.28;const i={x:rnd()*2-1,y:rnd()*2-.6,boost:rnd()>.72,brake:rnd()>.6,run:rnd()>.5};
   for(let j=0;j<60;j++){n.update(1/120,{...still,...i});sane(w);}r.wander++;
 }
}
r.maxStep=+r.maxStep.toFixed(3);r.spots=spots.length;r.blocks=blocks.length;r.containers=containers.length;r.passed=true;
console.log(r);writeFileSync(new URL('./mir/navigation.json',import.meta.url),JSON.stringify(r,null,2));
