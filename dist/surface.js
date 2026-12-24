import {MathUtils as M} from './vendor/three.module.min.js';
import {makeGarage,drive,closestCar,clearParked} from './garage.js';
import {block,reach,platform,railLines,makeBarriers,drums,garden,tower,lift,pads} from './layout.js';
import {settle,pylons,openSky} from './skyway.js';
import {makeFlow,flowStep} from './flow.js';
import {Tour} from './tour.js';
export {block,platform,roads,railLines,districts,blocks,district} from './layout.js';

const clamp=M.clamp, ease=(a,b,x)=>M.smoothstep(x,a,b);
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt));
export const transferDuration=7.6;
export const avenue=12, eye=1.73, ceilingLimit=152;
const tall=eye+.23, rail=.55;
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
   // Ground height under the walker, and the elevator or open-sky slide in use.
   this.base=0;this.wet=true;this.ride=null;this.exit=null;this.perch=false;
   this.barriers=makeBarriers(pylons);
   this.flow=makeFlow();this.tour=new Tour(n.records);
   n.speed=n.boost=n.brake=n.yaw=n.roll=n.pitch=0;n.phase='city';
 }
 turn(dx,dy){
   if(this.stage!=='street')return;
   if(this.driving)this.look-=dx;
   this.yaw-=dx;this.pitch=clamp(this.pitch-dy,-1.34,1.41);
 }
 pressLift(){
   if(this.stage!=='street'||this.driving||this.ride)return;
   this.doubleTap=this.clock-this.lastPress<.34;this.lastPress=this.clock;
 }
 toggleView(){
   if(this.stage!=='street'||this.driving)return false;
   this.third=!this.third;
   return true;
 }
 // The shuttle needs a clear column. Under a deck, slide to the nearest gap.
 depart(){
   if(this.stage!=='street'||this.ride)return false;
   const open=openSky(this.x,this.z,this.h);
   if(!open)return false;
   this.exit=open.x!==this.x||open.z!==this.z?open:null;
   // Decks, helipads and the observatory are clear overhead: rise from the spot.
   this.perch=this.base>3&&(this.wet||this.h>=tower.deck-1);
   this.stage='takeoff';this.time=0;this.phase=0;
   this.entryX=this.x;this.entryZ=this.z;this.liftYaw=this.yaw;this.liftPitch=this.pitch;this.takeHeight=this.h;this.liftSpeed=this.speed;this.q=0;
   this.speed=0;this.hover=false;this.tour.leave();
   return true;
 }
 onPad(){
   for(const p of pads)if(Math.abs(this.x-p.x)<p.r&&Math.abs(this.z-p.z)<p.r&&Math.abs(this.h-p.y)<.6)return p.id;
   return 0;
 }
 nearLift(){
   return this.stage==='street'&&!this.driving&&!this.ride&&Math.hypot(this.x-lift.x,this.z-lift.z)<2.6&&(this.h<.6||Math.abs(this.h-lift.top)<.6);
 }
 callLift(){
   if(!this.nearLift())return false;
   const up=this.h<1;
   this.ride={up,t:0,from:up?0:lift.top,to:up?lift.top:0,x:this.x,z:this.z};
   this.vx=this.vz=this.vy=this.speed=this.boostTime=this.surge=0;
   this.hover=false;this.grounded=true;this.wasBoost=false;
   return true;
 }
 rideLift(dt){
   const r=this.ride;r.t=Math.min(1,r.t+dt/7.2);
   const settleIn=ease(0,.07,r.t);
   this.x=M.lerp(r.x,lift.x,settleIn);this.z=M.lerp(r.z,lift.z,settleIn);
   this.h=M.lerp(r.from,r.to,ease(.05,.97,r.t));this.base=this.h;this.wet=false;
   this.bob=damp(this.bob,0,8,dt);this.vy=0;
   if(r.t>=1){this.h=r.to;this.base=r.to;this.ride=null;}
 }
 update(n,dt,i){
   this.time+=dt;this.clock+=dt;
   const t=this.time;
   flowStep(this,dt);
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
     if(this.exit){
       const slide=ease(0,1.2,q);
       this.x=M.lerp(this.entryX,this.exit.x,slide);this.z=M.lerp(this.entryZ,this.exit.z,slide);
     }else if(!this.perch){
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
     const px=this.x,pz=this.z,ph=this.h;
     if(this.ride)this.rideLift(dt);
     else if(this.driving)drive(this,dt,i);
     else {this.move(dt,i);closestCar(this);}
     this.tour.step(this,px,ph,pz,dt,(type,data)=>n.report(type,data));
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
   let x=clamp(this.x+this.vx*dt,-reach,reach),z=clamp(this.z+this.vz*dt,-reach,reach);
   ({x,z}=clearParked(this,x,z));
   // The observatory guard rail holds a walker. A jump or the suit clears it.
   if(onGround&&this.vy<=0&&Math.abs(this.h-tower.deck)<.3)({x,z}=balcony(x,z));
   let ny=Math.min(ceilingLimit,this.h+this.vy*dt),floor=0,ceiling=Infinity;
   for(const [bx,bz,w,d,top,base] of this.barriers){
     const dx=x-bx,dz=z-bz;
     if(Math.abs(dx)>w||Math.abs(dz)>d)continue;
     if(this.h>=top-.001){floor=Math.max(floor,top);continue;}
     if(this.h+tall<=base+.001){ceiling=Math.min(ceiling,base);continue;}
     if(Math.abs(this.x-bx)>=w-.001){x=bx+Math.sign(dx)*w;this.vx=0;}
     else {z=bz+Math.sign(dz)*d;this.vz=0;}
   }
   for(const [cx,cz,r,top,base] of drums){
     const dx=x-cx,dz=z-cz,d=Math.hypot(dx,dz);
     if(d>r)continue;
     if(this.h>=top-.35){floor=Math.max(floor,top);continue;}
     if(this.h+tall<=base+.001){ceiling=Math.min(ceiling,base);continue;}
     x=cx+dx/(d||1)*r;z=cz+dz/(d||1)*r;
   }
   const dome=domeWall(this.x,this.z,x,z,this.h,.4);x=dome.x;z=dome.z;floor=Math.max(floor,dome.floor);
   const way=settle(this.x,this.z,x,z,this.h,{tall,wide:.34,step:.45,held:onGround&&!this.hover&&this.vy<=0});
   if(way.push){
     // Keep only the motion along the wall that was touched.
     const ax=way.x-x,az=way.z-z,l=Math.hypot(ax,az)||1,into=(this.vx*ax+this.vz*az)/l;
     if(into<0){this.vx-=ax/l*into;this.vz-=az/l*into;}
   }
   x=way.x;z=way.z;floor=Math.max(floor,way.floor);ceiling=Math.min(ceiling,way.ceiling);
   if(ny+tall>ceiling){ny=ceiling-tall;this.vy=Math.min(0,this.vy);}
   if(onGround&&this.vy<=0&&!this.hover&&ny>floor&&ny-floor<.42)ny=floor;
   this.grounded=ny<=floor&&this.vy<=0;
   if(this.grounded){
     if(!onGround)this.impact={time:this.clock,x,z,y:floor,force:Math.min(1,.36+Math.abs(this.vy)/18)};
     this.vy=0;this.hover=false;
   }
   this.h=Math.max(floor,ny);if(this.h>=ceilingLimit)this.vy=Math.min(this.vy,0);
   this.base=floor;this.wet=floor<.02||!!way.road&&way.floor===floor||this.onPad()>0||Math.abs(floor-tower.deck)<.02;
   this.x=x;this.z=z;this.speed=Math.hypot(this.vx,this.vz);
   this.foot+=dt*Math.min(16.4,this.speed*1.84);
   this.bob=damp(this.bob,this.grounded?.032*Math.sin(this.foot)*Math.min(1,this.speed/5):Math.sin(this.clock*1.6)*.045,10,dt);
 }
}
// Walkable outline at the top of the tower: the deck, the lift landing beside
// it and the short gangway that joins them.
const spot={x:0,z:0},way=Math.hypot(lift.x-tower.x,lift.z-tower.z),wx=(lift.x-tower.x)/way,wz=(lift.z-tower.z)/way;
function balcony(x,z){
 spot.x=x;spot.z=z;
 const dx=x-tower.x,dz=z-tower.z,d=Math.hypot(dx,dz)||1,ex=x-lift.x,ez=z-lift.z,e=Math.hypot(ex,ez)||1,r=tower.r-rail,l=lift.r-.08;
 if(d<=r||e<=l||d>tower.r+5||(Math.abs(dx*wz-dz*wx)<1.1&&dx*wx+dz*wz>0&&d<way))return spot;
 if(d-r<=e-l){spot.x=tower.x+dx/d*r;spot.z=tower.z+dz/d*r;}
 else{spot.x=lift.x+ex/e*l;spot.z=lift.z+ez/e*l;}
 return spot;
}
// Glass dome: a thin spherical shell with four doorways on the street axes.
const wall={x:0,z:0,floor:0};
export function domeWall(px,pz,x,z,h,thick){
 wall.x=x;wall.z=z;wall.floor=0;
 const dx=x-garden.x,dz=z-garden.z,R=garden.r,flat=Math.hypot(dx,dz);
 if(flat>R+2)return wall;
 const from=Math.hypot(px-garden.x,pz-garden.z),y=h+.9;
 const outside=from*from+y*y>R*R;
 if(!outside){
   if(h<garden.lintel&&Math.min(Math.abs(dx),Math.abs(dz))<garden.door)return wall;
   const r=Math.sqrt(Math.max(.01,(R-thick)**2-y*y));
   if(flat>r){wall.x=garden.x+dx/flat*r;wall.z=garden.z+dz/flat*r;}
   return wall;
 }
 if(h<garden.lintel-1.2&&Math.min(Math.abs(dx),Math.abs(dz))<garden.door)return wall;
 if(h>R*.62){wall.floor=Math.sqrt(Math.max(0,(R+.3)**2-flat*flat));return wall;}
 const r=Math.sqrt(Math.max(.01,(R+thick)**2-y*y));
 if(flat<r){wall.x=garden.x+dx/(flat||1)*r;wall.z=garden.z+dz/(flat||1)*r;}
 return wall;
}
