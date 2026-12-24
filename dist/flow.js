import {loop,pointAt} from './skyway.js';
import {rng} from './random.js';

// Automated cars keep to the outer lane of the loop. They are part of the
// physics state, so they brake for the pilot and can be bumped.
export const lane=-3.15;
export function makeFlow(){
 const roll=rng(5519),list=[],count=11;
 for(let i=0;i<count;i++){
   const cruise=15.5+roll()*5;
   list.push({s:(i+roll()*.55)/count*loop.length,v:cruise,cruise,ink:i%4,x:0,y:0,z:0,yaw:0,slope:0});
 }
 for(const c of list)place(c);
 return list;
}
function place(c){
 const p=pointAt(loop,c.s,lane);
 c.x=p.x;c.y=p.y;c.z=p.z;c.yaw=p.yaw+Math.PI;c.slope=-p.slope;
}
export function flowStep(w,dt){
 const L=loop.length;
 for(const c of w.flow){
   let gap=60;
   for(const o of w.flow)if(o!==c){const d=((c.s-o.s)%L+L)%L;if(d<gap)gap=d;}
   // The pilot, on foot or in a car, counts when standing in this lane ahead.
   const dx=w.x-c.x,dz=w.z-c.z,fx=-Math.sin(c.yaw),fz=-Math.cos(c.yaw);
   const ahead=dx*fx+dz*fz,side=Math.abs(dx*fz-dz*fx);
   if(Math.abs(w.h-c.y)<2.2&&ahead>0&&ahead<34&&side<2.3)gap=Math.min(gap,ahead);
   const target=c.cruise*Math.min(1,Math.max(0,(gap-6.4)/15));
   c.v+=Math.max(-26*dt,Math.min(7*dt,target-c.v));
   c.s=((c.s-c.v*dt)%L+L)%L;place(c);
 }
}
