import {MathUtils as M} from './vendor/three.module.min.js';
import {makeGarage,drive,closestCar,clearParked} from './garage.js';
import {rng} from './random.js';

const clamp=M.clamp, ease=(a,b,x)=>M.smoothstep(x,a,b);
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
export const transferDuration=7.6;
export const block=56, avenue=12, eye=1.73, platform=18.5;
export const roads=[-168,-112,-56,0,56,112,168];
export const railLines=[-56,56];
export const districts=['해오름 광장','은하 시장','미르 중앙역','단우 항구','파동 거리','유리 정원'];
export const blocks=[];
const roll=rng(513810);
for(let x=-4;x<4;x++)for(let z=-4;z<4;z++){
 const cx=(x+.5)*block,cz=(z+.5)*block;
 const height=42+Math.floor(roll()*28)*3;
 blocks.push({x:cx,z:cz,h:height,style:Math.floor(roll()*5),split:roll(),r:roll()});
}
export const district=(x,z)=>districts[Math.abs(Math.floor((x+28)/56)*3+Math.floor((28-z)/56))%districts.length];
export function canLand(n){
 const a=n.air;
 return !!a&&!n.city&&a.body.id==='earth'&&a.entered&&!a.exiting&&a.h>0&&a.h<=2.00001&&!n.plan;
}
export class Walk{
 constructor(n){
   this.stage='landing';this.time=0;this.clock=0;this.h=0;this.yaw=0;this.pitch=.112;
   this.x=0;this.z=23;this.vx=this.vz=this.vy=0;this.speed=0;this.foot=0;this.bob=0;
   this.boostTime=0;this.wasBoost=false;this.hover=false;this.grounded=true;
   this.cars=makeGarage();this.nearCar=null;this.distance=Infinity;this.driving=null;this.seat=0;this.look=0;this.transfer=null;
   this.surge=0;this.lastPress=-10;this.doubleTap=false;this.impact=null;this.flightBlend=0;
   this.eye=eye;this.third=false;this.viewMix=0;this.viewPhase=0;this.run=0;this.face=0;
   this.airMix=1;this.board=1;this.riding=1;this.q=transferDuration;
   this.liftYaw=0;this.liftPitch=this.pitch;this.takeHeight=0;this.liftSpeed=0;
   this.departure=n.air.h;this.height=this.departure*1000;this.goal=null;
   this.entryX=0;this.entryZ=this.z;this.phase=0;
   this.barriers=[];
   for(const b of blocks){
     this.barriers.push([b.x,b.z,18.34,18.34,b.h+.72,0]);
     const roof=b.h+5+b.split*12;
     this.barriers.push([b.x,b.z,11.03,10.53,roof+.38,0]);
     this.barriers.push([b.x-4,b.z-3,3.88,3.38,roof+8,0]);
   }
   for(const z of railLines){
     this.barriers.push([0,z,235,2.35,platform+.3,platform-1.9]);
     for(const x of [-178,-122,-66,-10,10,66,122,178])this.barriers.push([x,z,.81,.9,platform-1.7,0]);
   }
   n.speed=n.boost=n.brake=n.yaw=n.roll=n.pitch=0;n.phase='city';
 }
 turn(dx,dy){
   if(this.stage!=='street')return;
   if(this.driving)this.look-=dx;
   this.yaw-=dx;this.pitch=clamp(this.pitch-dy,-1.34,1.41);
 }
 pressLift(){
   if(this.stage!=='street'||this.driving)return;
   this.doubleTap=this.clock-this.lastPress<.34;this.lastPress=this.clock;
 }
 toggleView(){
   if(this.stage!=='street'||this.driving)return false;
   this.third=!this.third;
   return true;
 }
 depart(){
   if(this.stage!=='street')return;
   this.stage='takeoff';this.time=0;this.phase=0;
   this.entryX=this.x;this.entryZ=this.z;this.liftYaw=this.yaw;this.liftPitch=this.pitch;this.takeHeight=this.h;this.liftSpeed=this.speed;this.q=0;
   this.speed=0;this.hover=false;
 }
 update(n,dt,i){
   this.time+=dt;this.clock+=dt;
   const t=this.time;
   if(this.stage!=='street'){
     // One path in metres, sampled in either direction. The ship and road
     // cameras use the same eye and lens until the sky fully replaces the city.
     const outgoing=this.stage==='takeoff';
     this.phase=clamp(t/transferDuration,0,1);
     const q=this.q=outgoing?Math.min(t,transferDuration):Math.max(0,transferDuration-t);
     this.board=ease(1.32,2.81,q);
     this.riding=ease(.02,3.16,q);
     this.airMix=ease(4.06,5.65,q);
     this.height=this.takeHeight+eye;
     const clear=ease(0,.99,q);
     this.x=this.entryX;this.z=this.entryZ;
     for(const rail of railLines)if(Math.abs(this.entryZ-rail)<4.3&&this.takeHeight<platform){
       const side=this.entryZ>=rail?1:-1;
       this.z=M.lerp(this.entryZ,rail+side*6,clear);
     }
     // Move into the avenue before lifting off next to a facade.
     const x0=Math.round(this.x/block)*block,z0=Math.round(this.z/block)*block;
     const dx=Math.abs(this.x-x0),dz=Math.abs(this.z-z0);
     const sidestep=ease(0,1.36,q);
     if(this.takeHeight<120){
       if(dx<dz&&dx>6.4)this.x=M.lerp(this.x,x0+Math.sign(this.x-x0)*5.4,sidestep);
       if(dz<=dx&&dz>6.4)this.z=M.lerp(this.z,z0+Math.sign(this.z-z0)*5.4,sidestep);
     }
     const rise=ease(2.68,5.95,q);
     const base=this.takeHeight+3.82;
     const climb=base+217*rise*rise;
     this.shipY=M.lerp(climb,this.departure*1000,ease(5.12,transferDuration,q))+12*(1-ease(0,1.44,q));
     this.height=M.lerp(this.height,this.shipY,this.board);
     if(t>=transferDuration){
       if(!outgoing){
         this.stage='street';this.time=0;this.height=eye;this.pitch=.112;this.z=23;
         n.report('landed',n.near);
       }else{
         n.city=null;
         n.air.stage='fly';n.air.h=this.departure;n.air.surfaceSpeed=n.air.velocity;n.air.turn=n.air.pitch=0;
         n.phase='air';n.air.step(n,dt,{x:0,y:0,boost:false,brake:false});
         n.report('liftoff',n.near);
         if(this.goal)n.warp(this.goal);
         return;
       }
     }
   }else{
     if(this.driving)drive(this,dt,i);
     else {this.move(dt,i);closestCar(this);}
     this.flightBlend=damp(this.flightBlend,this.hover?1:0,9,dt);
     this.height=this.h+eye+this.bob;
     this.viewPhase=clamp(this.viewPhase+(this.third?1:-1)*dt/ .59,0,1);
     this.viewMix=ease(0,1,this.viewPhase);
     this.run=damp(this.run,!this.driving&&i.run&&this.speed>3?1:0,8,dt);
     const heading=this.speed>.46?Math.atan2(-this.vx,-this.vz):this.third?this.face:this.yaw;
     this.face+=Math.atan2(Math.sin(heading-this.face),Math.cos(heading-this.face))*(1-Math.exp(-dt*11));
   }
   n.position.copy(n.air.body.position).addScaledVector(n.air.up,n.air.body.radius+this.height*.001);
   n.measure();
 }
 move(dt,i){
   const onGround=this.grounded;
   const tap=this.doubleTap;this.doubleTap=false;
   if(i.boost&&!this.wasBoost&&this.grounded){this.vy=6.8;this.grounded=false;}
   this.wasBoost=i.boost;this.boostTime=i.boost?this.boostTime+dt:0;
   if(tap||this.boostTime>.223){
     if(!this.hover)this.vy=Math.max(tap?11:6,this.vy);
     this.hover=true;this.grounded=false;
   }
   this.surge=damp(this.surge,this.hover&&i.run&&!i.brake?1:0,6,dt);
   const speed=this.hover?16.6+this.surge*30.8:i.run?12.6:6.65,s=Math.sin(this.yaw),c=Math.cos(this.yaw);
   const accel=this.grounded?15:this.hover?6.8:7;
   const forward=this.hover&&i.run&&!i.brake&&Math.abs(i.x)+Math.abs(i.y)<.03?1:i.y;
   this.vx=damp(this.vx,(i.x*c-forward*s)*speed,accel,dt);
   this.vz=damp(this.vz,(-i.x*s-forward*c)*speed,accel,dt);
   if(i.brake)this.vy=damp(this.vy,-13.2-(i.run?11:0),9,dt);
   else if(this.hover&&i.boost)this.vy=damp(this.vy,11.2+this.surge*11,8.7,dt);
   else if(this.hover)this.vy=damp(this.vy,0,6.2,dt);
   else this.vy-=16.5*dt;
   let x=clamp(this.x+this.vx*dt,-163,163),z=clamp(this.z+this.vz*dt,-163,163);
   ({x,z}=clearParked(this,x,z));
   let ny=Math.min(152,this.h+this.vy*dt),floor=0;
   for(const [bx,bz,w,d,top,base] of this.barriers){
     const dx=x-bx,dz=z-bz;
     if(Math.abs(dx)>w||Math.abs(dz)>d)continue;
     if(this.h>=top-.001){floor=Math.max(floor,top);continue;}
     if(this.h+eye+.23<=base+.001){
       if(ny+eye+.23>base){ny=base-eye-.23;this.vy=Math.min(0,this.vy);}
       continue;
     }
     if(Math.abs(this.x-bx)>=w-.001){x=bx+Math.sign(dx)*w;this.vx=0;}
     else {z=bz+Math.sign(dz)*d;this.vz=0;}
   }
   this.grounded=ny<=floor&&this.vy<=0;
   if(this.grounded){
     if(!onGround)this.impact={time:this.clock,x,z,y:floor,force:Math.min(1,.36+Math.abs(this.vy)/18)};
     this.vy=0;this.hover=false;
   }
   this.h=Math.max(floor,ny);if(this.h>=152)this.vy=Math.min(this.vy,0);
   this.x=x;this.z=z;this.speed=Math.hypot(this.vx,this.vz);
   this.foot+=dt*Math.min(16.4,this.speed*1.84);
   this.bob=damp(this.bob,this.grounded?.032*Math.sin(this.foot)*Math.min(1,this.speed/5):Math.sin(this.clock*1.6)*.045,10,dt);
 }
}
