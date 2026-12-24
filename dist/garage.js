import {reach,drums,garden} from './layout.js';
import {settle,roadsNear} from './skyway.js';

// Road physics in metres, +Y up, forward along -Z.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const follow=(a,b,s,dt)=>a+(b-a)*(1-Math.exp(-dt*s));
export function makeGarage(){
 return [['NOVA GT',3.38,17.55,-.043],['VESPER',-5.85,-3.72,Math.PI*.48],['PULSE R',52.3,-42.8,Math.PI]].map(([name,x,z,yaw],i)=>({
  name,id:i,x,y:0,z,yaw,vx:0,vy:0,vz:0,speed:0,steer:0,slip:0,power:0,stop:0,slope:0
 }));
}
export function closestCar(w){
 let best=null,d=Infinity;
 for(const c of w.cars){
   const dist=Math.hypot(c.x-w.x,c.z-w.z,Math.max(0,Math.abs(c.y-w.h)-1.2)*4);
   if(dist<d){d=dist;best=c;}
 }
 w.distance=d;w.nearCar=best;
 return w.stage==='street'&&!w.driving&&!w.ride&&Math.abs(w.h-(best?.y||0))<1.2&&d<=4.12;
}
const beside=[];
function allowed(w,x,z,h){
 if(Math.max(Math.abs(x),Math.abs(z))>reach-.2)return false;
 for(const [cx,cz,a,b,top,base] of w.barriers)if(top>h+.4&&base<h+1.9&&Math.abs(x-cx)<a+.22&&Math.abs(z-cz)<b+.22)return false;
 // Up on a road the door must open over the deck, inside the guard rail.
 if(h>.7&&!roadsNear(x,z,beside).some(o=>Math.abs(o.y-h)<.6&&Math.abs(o.lat)<o.t.half-.5))return false;
 return w.cars.every(c=>Math.abs(c.y-h)>1.5||Math.hypot(x-c.x,z-c.z)>1.63);
}
function door(w,c){
 for(const side of [-1,1])for(const rear of [0,-1.36,1.36,2.91,-2.91]){
   const x=c.x+side*1.91*Math.cos(c.yaw)+Math.sin(c.yaw)*rear;
   const z=c.z-side*1.91*Math.sin(c.yaw)+Math.cos(c.yaw)*rear;
   if(allowed(w,x,z,c.y))return {x,z};
 }
 return {x:c.x+3.45*Math.sin(c.yaw),z:c.z+3.45*Math.cos(c.yaw)};
}
function deck(x,z,h){
 let y=0;for(const o of roadsNear(x,z,beside))if(Math.abs(o.lat)<=o.t.half&&Math.abs(o.y-h)<.9)y=Math.max(y,o.y);
 return y;
}
export function interact(w){
 if(w.stage!=='street'||w.transfer)return false;
 if(w.driving){
   const c=w.driving;
   const out=door(w,c);
   w.transfer={enter:false,t:0,...out,h:deck(out.x,out.z,c.y),yaw:c.yaw,pitch:.025};
   c.vx=c.vy=c.vz=c.speed=c.power=c.slip=0;c.stop=1;
 }else{
   if(!closestCar(w))return w.callLift();
   w.driving=w.nearCar;
   w.transfer={enter:true,t:0,x:w.x,z:w.z,h:w.h,yaw:w.yaw,pitch:w.pitch};
   w.driving.yaw=w.yaw+Math.atan2(Math.sin(w.driving.yaw-w.yaw),Math.cos(w.driving.yaw-w.yaw));
 }
 w.vx=w.vz=w.vy=w.speed=w.boostTime=w.surge=0;
 w.hover=false;w.grounded=true;w.wasBoost=false;w.look=0;
 return true;
}
export function drive(w,dt,i){
 const c=w.driving;
 if(w.transfer){
   const v=w.transfer;v.t=clamp(v.t+dt/.72,0,1);
   w.seat=v.t*v.t*(3-2*v.t);if(!v.enter)w.seat=1-w.seat;
   const k=w.seat;
   w.x=v.x+(c.x-v.x)*k;w.z=v.z+(c.z-v.z)*k;w.h=w.base=v.h+(c.y-v.h)*k;
   w.yaw=v.yaw+(c.yaw-v.yaw)*k;w.pitch=v.pitch+(-.043-v.pitch)*k;
   w.face=w.yaw;w.foot+=8*dt;w.bob=0;
   if(v.t===1){w.transfer=null;if(!v.enter){w.driving=null;w.room=undefined;closestCar(w);}}
   return;
 }
 const throttle=clamp(i.y+(i.boost?1:0),-1,1);
 const steer=clamp(i.x,-1,1);
 const boost=i.run&&!i.brake&&throttle>=0;
 const sin=Math.sin(c.yaw),cos=Math.cos(c.yaw);
 const speed=-(sin*c.vx+cos*c.vz),side=cos*c.vx-sin*c.vz;
 const direction=speed<-.5?-1:1;
 c.steer=follow(c.steer,steer,8,dt);
 const drift=boost&&Math.abs(c.steer)>.13&&c.speed>7;
 c.yaw-=c.steer*direction*(.46+Math.min(c.speed/8,1)*1.43)*(drift?1.19:1)*dt;
 const s=Math.sin(c.yaw),z=Math.cos(c.yaw);
 const target=i.brake?0:throttle<0?throttle*14:boost?55:throttle*33;
 const braking=i.brake||speed*throttle<0;
 const accel=braking?40:boost?26:throttle?18:9;
 const next=speed+clamp(target-speed,-dt*accel,dt*accel);
 const lateral=follow(side,drift?-c.steer*speed*.38:0,drift?3.1:8.2,dt);
 c.slip=follow(c.slip,clamp(-lateral/15,-1,1),9,dt);
 c.power=follow(c.power,boost?1:0,6,dt);c.stop=follow(c.stop,braking?1:0,9,dt);
 c.vx=-s*next+z*lateral;c.vz=-z*next-s*lateral;
 const edge=reach-2;
 let x=clamp(c.x+c.vx*dt,-edge,edge),p=clamp(c.z+c.vz*dt,-edge,edge);
 const hw=.57+Math.abs(s)*1.38,hd=.57+Math.abs(z)*1.38;
 // Sliding contacts with walls at bonnet height: plinths, pillars, containers.
 for(const [bx,bz,a,b,top,base] of w.barriers){
   if(top<c.y+.35||base>c.y+1.5)continue;
   const dx=x-bx,dz=p-bz,ox=a+hw-Math.abs(dx),oz=b+hd-Math.abs(dz);
   if(ox<=0||oz<=0)continue;
   if(ox<oz){x+=Math.sign(dx)*ox;c.vx=0;}else{p+=Math.sign(dz)*oz;c.vz=0;}
 }
 for(const [bx,bz,r,top,base] of drums){
   if(top<c.y+.35||base>c.y+1.5)continue;
   const dx=x-bx,dz=p-bz,d=Math.hypot(dx,dz)||1,push=r+1.2-d;
   if(push>0){x+=dx/d*push;p+=dz/d*push;c.vx*=.7;c.vz*=.7;}
 }
 // The dome's doorways are for people. Cars meet the kerb around it.
 {const dx=x-garden.x,dz=p-garden.z,d=Math.hypot(dx,dz)||1,push=garden.r+1.5-d;if(push>0&&c.y<garden.r){x+=dx/d*push;p+=dz/d*push;c.vx*=.6;c.vz*=.6;}}
 for(const other of [...w.cars,...w.flow])if(other!==c&&Math.abs(other.y-c.y)<1.9){
   const dx=x-other.x,dz=p-other.z,dist=Math.hypot(dx,dz);
   if(dist<3.65){x=other.x+3.65*dx/(dist||1);p=other.z+3.65*dz/(dist||1);c.vx*=.54;c.vz*=.54;}
 }
 // Guard rails, ramps and tunnels. The magnetic lock keeps the car on the deck.
 const way=settle(c.x,c.z,x,p,c.y,{tall:1.62,wide:1.16,step:.62,held:c.y>.7});
 if(way.push){
   const ax=way.x-x,az=way.z-p,l=Math.hypot(ax,az)||1,into=(c.vx*ax+c.vz*az)/l;
   if(into<0){c.vx-=ax/l*into*1.04;c.vz-=az/l*into*1.04;c.vx*=.995;c.vz*=.995;}
 }
 x=way.x;p=way.z;
 if(c.y-way.floor<.95){c.y=way.floor;c.vy=0;}
 else{c.vy-=22*dt;c.y=Math.max(way.floor,c.y+c.vy*dt);if(c.y===way.floor)c.vy=0;}
 const grade=way.road?way.slope*(-Math.sin(c.yaw)*way.road.tx-Math.cos(c.yaw)*way.road.tz):0;
 c.slope=follow(c.slope,grade,8,dt);
 if(Math.abs(x)>=edge)c.vx=0;if(Math.abs(p)>=edge)c.vz=0;
 w.x=c.x=x;w.z=c.z=p;w.h=w.base=c.y;w.wet=true;w.vx=c.vx;w.vz=c.vz;
 w.speed=c.speed=Math.hypot(c.vx,c.vz);w.surge=c.power;
 w.look=follow(w.look,0,c.speed>2?3:.17,dt);w.yaw=c.yaw+w.look;
 w.pitch=follow(w.pitch,-.043+.9*Math.atan(c.slope),c.speed>2?2.6:.2,dt);
}
export function clearParked(w,x,z){
 for(const c of w.cars){
   if(w.h>c.y+1.55||w.h<c.y-1.9)continue;
   const s=Math.sin(c.yaw),cos=Math.cos(c.yaw);
   const dx=x-c.x,dz=z-c.z;
   const u=dx*cos-dz*s,v=dx*s+dz*cos;
   if(Math.abs(u)<1.44&&Math.abs(v)<2.78){
     if(1.44-Math.abs(u)<2.78-Math.abs(v)){
       const d=(u<0?-1.44:1.44)-u;x+=d*cos;z-=d*s;
     }else{const d=(v<0?-2.78:2.78)-v;x+=d*s;z+=d*cos;}
   }
 }
 return {x,z};
}
