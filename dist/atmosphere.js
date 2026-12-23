import {Vector3 as V,Quaternion,Matrix4,MathUtils as M} from './vendor/three.module.min.js';

// Heights in km. Giant planet zero is the reference cloud surface (1 bar).
// These scale-height profiles are flight cues, not meteorological predictions.
// kind, entry, low deck, high deck, cruise, min altitude, bar at 0, scale height, air speed
const profiles={
 earth:  [0,120,2.18,13.4,1.65,.48,1.01325,8.15,.246],
 mars:   [1,98,2,13,3.4,.7,.0061,10.8,1.35],
 venus:  [2,156,47,70,40,32,92,11.2,1.35],
 jupiter:[3,410,-19,66,0,0,1,27,6.4],
 saturn: [4,600,-43,122,0,0,1,57,8.6],
 uranus: [5,380,-22,64,0,0,1,28,5.4],
 neptune:[6,355,-17,54,0,0,1,21,5.7]
};
const clamp=M.clamp,smooth=M.smoothstep,lerp=M.lerp;
const yAxis=new V(0,1,0),zero=new V(),v=new V(),m=new Matrix4(),q=new Quaternion();
export function hasAir(b){return b&&Object.hasOwn(profiles,b.id);}
export function canEnter(n){
 return !n.plan&&n.local&&hasAir(n.near)&&(n.anchor===n.near||n.clearance<24*n.near.radius);
}
export function pressureText(p){
 return p<.000001?'<0.001 mbar':p<.1?(1000*p).toPrecision(3).replace(/\.0+$/,'')+' mbar':p.toFixed(2)+' bar';
}
export function pressureAt(b,h){
 const p=profiles[b.id];return p?p[6]*Math.exp(-h/p[7]):0;
}
export function boundary(n){
 const p=profiles[n.near?.id];
 if(!p||n.plan||!n.local||n.air||n.dynamics.orbit)return 0;
 const edge=Math.max(p[1],n.near.radius*.018+1);
 return (1-smooth(n.clearance,edge*1.01,edge*1.72))*smooth(n.speed,.05,Math.max(3,edge*.24));
}
export class AirFlight{
 constructor(n){
   const b=this.body=n.near;
   [this.kind,this.top,this.base,this.deck,this.cruise,this.floor,this.p0,this.scale,this.velocity]=profiles[b.id];
   this.giant=this.kind>=3;
   if(this.giant){this.floor=-Math.log(5)*this.scale;this.cruise=this.deck+1.15*this.scale;}
   this.up=n.position.clone().sub(b.position).normalize();
   this.sun=b.position.clone().normalize().negate();
   this.right=new V().crossVectors(this.sun,this.up);
   if(this.right.lengthSq()<.001){
     this.right.set(1,0,0);
     if(Math.abs(this.up.y)<.95)this.right.copy(yAxis);
     this.right.cross(this.up);
   }
   this.right.normalize().applyAxisAngle(this.up,.68);
   this.forward=new V().crossVectors(this.up,this.right).normalize();
   this.orientation=n.orientation.clone();this.startHeight=this.h=n.clearance;
   this.density='경계';this.pressure=pressureAt(b,this.h);this.exiting=false;this.warning=false;
   this.restore=Math.max(this.startHeight,b.radius*2.61);
   this.entry=Math.max(.1,Math.min(this.h,this.top*1.66));
   this.alignTime=this.h<=this.top*1.7?1.5:3.95;
   this.time=this.age=this.heat=this.turn=this.pitch=this.x=this.z=this.surfaceSpeed=this.flash=0;
   this.stage='dive';this.blend=0;this.label='진입 준비';this.entered=false;
   this.returnTo=null;this.firstHeading=this.forward.clone();this.firstRight=this.right.clone();
   n.anchor=null;n.dynamics.clear();n.target=b;n.phase='air';n.speed=n.boost=n.brake=0;n.progress=1;
 }
 exit(n,destination=null){
   this.returnTo=destination;
   if(this.exiting)return;
   this.exiting=true;this.warning=false;this.stage='climb';this.time=0;
   this.exitStart=this.h;this.exitQ=n.orientation.clone();
   this.gate=Math.max(this.top*1.8,this.h);
   this.lift=this.h>=this.top*1.6?0:3.45;
   this.label='대기권 이탈';n.report('lift',this.body);
 }
 steer(n,i,dt){
   const b=this.body;
   this.turn=lerp(this.turn,i.x,1-Math.exp(-6*dt));
   this.pitch=lerp(this.pitch,i.y,1-Math.exp(-6*dt));
   n.yaw=this.turn;n.pitch=this.pitch;n.roll=lerp(n.roll,-.62*this.turn,1-Math.exp(-5*dt));
   this.forward.applyAxisAngle(this.up,-this.turn*dt*1.03);
   this.right.crossVectors(this.forward,this.up).normalize();
   const horizontal=this.velocity*(i.brake?.05:i.boost?3.3:1)*smooth(this.blend,0,1);
   this.surfaceSpeed=lerp(this.surfaceSpeed,horizontal,1-Math.exp(-dt*2.1));
   const drive=this.surfaceSpeed*dt;
   this.x+=drive*this.forward.dot(this.firstRight);this.z+=drive*this.forward.dot(this.firstHeading);
   this.up.applyAxisAngle(this.right,-drive/(b.radius+this.h)).normalize();
   this.forward.crossVectors(this.up,this.right).normalize();
 }
 step(n,dt,i){
   const b=this.body,prev=this.h;
   this.age+=dt;this.time+=dt;
   this.steer(n,i,dt);
   let t=this.time;
   if(this.stage==='dive'){
     if(t<this.alignTime){
       this.h=this.entry*Math.pow(this.startHeight/this.entry,1-smooth(t/this.alignTime,0,1));
     }else{
       const u=clamp((t-this.alignTime)/(this.giant?11.8:9.3),0,1);
       const dest=this.giant?this.floor-.1:this.cruise;
       // Slow the final approach so the hull spends time within the cloud deck.
       const k=u*(2-u);
       this.h=lerp(this.entry,dest,k*k*(1.67-.67*k));
       if(!this.giant&&u>=1)this.stage='fly';
       if(this.entered&&Math.abs(this.pitch)>.26){
         this.stage='fly';this.h=prev;
       }
     }
   }else if(this.stage==='fly'){
     const climb=this.pitch*this.top*.131;
     this.h=clamp(this.h+dt*climb,this.floor,this.top*1.09);
     if(this.h>this.top*1.025)this.exit(n);
   }else if(this.stage==='recover'){
     this.h=lerp(this.floor,this.cruise,smooth(t,.58,4.3));
     if(t>=4.3){this.stage='fly';this.warning=false;n.report('clear',b);}
   }else if(this.exiting){
     if(t<this.lift)this.h=lerp(this.exitStart,this.gate,smooth(t/this.lift,0,1));
     else{
       const k=smooth((t-this.lift)/3.65,0,1);
       this.h=this.gate*Math.pow(this.restore/this.gate,k);
       if(k>=1){
         n.position.copy(b.position).addScaledVector(this.up,b.radius+this.restore);
         n.orientation.setFromRotationMatrix(m.lookAt(this.up,zero,yAxis));
         n.air=null;n.anchor=b;n.anchorPos.copy(b.position);n.phase='hold';n.speed=n.boost=n.brake=n.roll=n.pitch=n.yaw=0;
         n.measure();n.report('space',b);
         if(this.returnTo)n.warp(this.returnTo.id,this.returnTo.cross);
         return;
       }
     }
   }
   if(this.giant&&!this.exiting&&!this.warning&&this.h<=this.floor+.00001){
     this.h=this.floor;this.warning=true;this.stage='recover';this.time=0;n.report('pressure',b);
   }
   if(!this.entered&&!this.exiting&&this.h<=this.top){
     this.entered=true;n.report('entry',b);
   }
   this.blend=(this.kind===0?1-smooth(this.h,303,1520):1-smooth(this.h,this.top*1.24,this.top*3.1))*smooth(this.age,0,.95);
   this.pressure=pressureAt(b,this.h);
   this.heat=smooth(this.h,this.top*.31,this.top*.79)*(1-smooth(this.h,this.top*1.01,this.top*1.57))*(this.exiting?.54:1)*smooth(this.age,0,.9);
   const bolt=(this.age+.99)%4.22;
   this.flash=this.kind===2?(Math.exp(-bolt*10)+.61*Math.exp(-Math.abs(bolt-.25)*23))*smooth(this.blend,.4,.9)*(1-smooth(this.h,70,95)):0;
   if(!this.exiting)this.label=this.warning?'자동 상승':this.h>this.top?'진입 준비':this.h>this.deck?'상층 대기':this.h>=this.base?(this.kind===1?'먼지층':'구름층'):(this.giant?'고압 대기':this.kind===1?'저고도 비행':'구름 아래');

   this.density=this.h>this.top?'경계':this.pressure<.001?'희박':this.pressure<.18?'저밀도':this.pressure<1.1?'중밀도':'고밀도';
   n.position.copy(b.position).addScaledVector(this.up,b.radius+this.h);
   n.speed=Math.hypot(this.surfaceSpeed,(this.h-prev)/dt);
   n.boost=lerp(n.boost,i.boost?.36:0,1-Math.exp(-5*dt));n.brake=lerp(n.brake,+!!i.brake,1-Math.exp(-6*dt));
   n.travel+=dt*this.surfaceSpeed;
   const pitch=this.kind===0?
     -.214-.286*smooth(this.h,1.6,13.6)+.151*smooth(this.h,16,168)+.62*this.pitch:
     lerp(this.giant?-.136:-.072,-.47,smooth(this.h,this.deck*.75,this.top*1.25))+.62*this.pitch;
   v.copy(this.forward).multiplyScalar(Math.cos(pitch)).addScaledVector(this.up,Math.sin(pitch));
   q.setFromRotationMatrix(m.lookAt(zero,v,this.up));
   if(this.exiting){
     n.orientation.copy(this.exitQ).slerp(q,smooth(t,0,1));
     v.copy(this.up).negate();
     n.orientation.slerp(q.setFromRotationMatrix(m.lookAt(zero,v,yAxis)),smooth(t,this.lift*.65,this.lift+2.85));
   }else{
     const u=smooth(this.age,0,this.alignTime+.33);
     n.orientation.copy(this.orientation).slerp(q,u);
   }
   n.measure();
 }
}
