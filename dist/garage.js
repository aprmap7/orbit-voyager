// Road physics in metres, +Y up, forward along -Z.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const follow=(a,b,s,dt)=>a+(b-a)*(1-Math.exp(-dt*s));
export function makeGarage(){
 return [['NOVA GT',3.38,17.55,-.043],['VESPER',-5.85,-3.72,Math.PI*.48],['PULSE R',52.3,-42.8,Math.PI]].map(([name,x,z,yaw],i)=>({
  name,id:i,x,z,yaw,vx:0,vz:0,speed:0,steer:0,slip:0,power:0,stop:0
 }));
}
export function closestCar(w){
 let best=null,d=Infinity;
 for(const c of w.cars){
   const dist=Math.hypot(c.x-w.x,c.z-w.z);
   if(dist<d){d=dist;best=c;}
 }
 w.distance=d;w.nearCar=best;
 return w.stage==='street'&&!w.driving&&w.h<1.2&&d<=4.12;
}
function allowed(w,x,z){
 if(Math.max(Math.abs(x),Math.abs(z))>162.8)return false;
 for(const [cx,cz,a,b,,base] of w.barriers)if(!base&&Math.abs(x-cx)<a+.22&&Math.abs(z-cz)<b+.22)return false;
 return w.cars.every(c=>Math.hypot(x-c.x,z-c.z)>1.63);
}
function door(w,c){
 for(const side of [-1,1])for(const rear of [0,-1.36,1.36,2.91,-2.91]){
   const x=c.x+side*1.91*Math.cos(c.yaw)+Math.sin(c.yaw)*rear;
   const z=c.z-side*1.91*Math.sin(c.yaw)+Math.cos(c.yaw)*rear;
   if(allowed(w,x,z))return {x,z};
 }
 return {x:c.x+3.45*Math.sin(c.yaw),z:c.z+3.45*Math.cos(c.yaw)};
}
export function interact(w){
 if(w.stage!=='street'||w.transfer)return false;
 if(w.driving){
   const c=w.driving;
   w.transfer={enter:false,t:0,...door(w,c),yaw:c.yaw,pitch:.025};
   c.vx=c.vz=c.speed=c.power=c.slip=0;c.stop=1;
 }else{
   if(!closestCar(w))return false;
   w.driving=w.nearCar;
   w.transfer={enter:true,t:0,x:w.x,z:w.z,yaw:w.yaw,pitch:w.pitch};
   w.driving.yaw=w.yaw+Math.atan2(Math.sin(w.driving.yaw-w.yaw),Math.cos(w.driving.yaw-w.yaw));
 }
 w.vx=w.vz=w.vy=w.speed=w.boostTime=w.surge=0;
 w.hover=false;w.grounded=true;w.h=0;w.wasBoost=false;w.look=0;
 return true;
}
export function drive(w,dt,i){
 const c=w.driving;
 if(w.transfer){
   const v=w.transfer;v.t=clamp(v.t+dt/.72,0,1);
   w.seat=v.t*v.t*(3-2*v.t);if(!v.enter)w.seat=1-w.seat;
   const k=w.seat;
   w.x=v.x+(c.x-v.x)*k;w.z=v.z+(c.z-v.z)*k;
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
 let x=clamp(c.x+c.vx*dt,-161,161),p=clamp(c.z+c.vz*dt,-161,161);
 const hw=.57+Math.abs(s)*1.38,hd=.57+Math.abs(z)*1.38;
 // Sliding contacts with building plinths and the monorail pillars.
 for(const [bx,bz,a,b,,base] of w.barriers){
   if(base)continue;
   const dx=x-bx,dz=p-bz,ox=a+hw-Math.abs(dx),oz=b+hd-Math.abs(dz);
   if(ox<=0||oz<=0)continue;
   if(ox<oz){x+=Math.sign(dx)*ox;c.vx=0;}else{p+=Math.sign(dz)*oz;c.vz=0;}
 }
 for(const other of w.cars)if(other!==c){
   const dx=x-other.x,dz=p-other.z,dist=Math.hypot(dx,dz);
   if(dist<3.65){x=other.x+3.65*dx/(dist||1);p=other.z+3.65*dz/(dist||1);c.vx*=.54;c.vz*=.54;}
 }
 if(Math.abs(x)>=161)c.vx=0;if(Math.abs(p)>=161)c.vz=0;
 w.x=c.x=x;w.z=c.z=p;w.vx=c.vx;w.vz=c.vz;
 w.speed=c.speed=Math.hypot(c.vx,c.vz);w.surge=c.power;
 w.look=follow(w.look,0,c.speed>2?3:.17,dt);w.yaw=c.yaw+w.look;
 w.pitch=follow(w.pitch,-.043,c.speed>2?2:.2,dt);
}
export function clearParked(w,x,z){
 if(w.h>1.55)return {x,z};
 for(const c of w.cars){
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
