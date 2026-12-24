import * as T from './vendor/three.module.min.js';
import {eye} from './surface.js';
import {roadsNear,solidAt,boxedAt} from './skyway.js';
const {lerp,clamp,smoothstep}=T.MathUtils;
const ease=(a,b,t)=>smoothstep(t,a,b);
const start=new T.Vector3(),offset=new T.Vector3(),axis=new T.Vector3(),end=new T.Vector3();
const sweep=new T.Ray(),bounds=new T.Box3(),hit=new T.Vector3(),ways=[];
// Sweep the camera arm from the pilot's shoulders. Near a wall shorten the
// arm quickly and let it extend gradually once the line of sight clears.
function room(w,focus,delta,dt){
 const length=delta.length();
 if(length<.001)return 1;
 let reach=length;
 sweep.set(focus,axis.copy(delta).normalize());
 for(const [x,z,a,b,top,base] of w.barriers){
   if(Math.abs(x-focus.x)>a+reach+.3||Math.abs(z-focus.z)>b+reach+.3)continue;
   // The walking volumes already include the pilot's radius. Keep the
   // shoulder pivot outside each box, even when sliding flush with the wall.
   bounds.min.set(x-a+.17,base+.07,z-b+.17);bounds.max.set(x+a-.17,top-.06,z+b-.17);
   if(bounds.containsPoint(focus))continue;
   if(sweep.intersectBox(bounds,hit))reach=Math.min(reach,Math.max(.04,focus.distanceTo(hit)-.08));
 }
 // Decks and tunnels are not boxes: march along the arm and stop short.
 if(roadsNear(focus.x,focus.z,ways).length){
   const boxed=boxedAt(focus.x,focus.y,focus.z);
   for(let k=1,n=9;k<=n;k++){
     const u=length*k/n;if(u>reach)break;
     if(solidAt(focus.x+axis.x*u,focus.y+axis.y*u,focus.z+axis.z*u,boxed)){reach=Math.min(reach,Math.max(.04,length*(k-1)/n));break;}
   }
 }
 if(delta.y<0)reach=Math.min(reach,length*Math.max(.05,focus.y-(w.base||0)-.26)/-delta.y);
 w.room=Math.min(reach,(w.room??length)+dt*11);
 return clamp(w.room/length,0,1);
}
export function follow(w,view,cam,t,reduced,fp,flight){
 const mobile=view.aspect<.81,transition=w.stage!=='street',q=transition?w.q:0;
 const dt=clamp(w.clock-(w.cameraClock??0),0,.08);
 w.cameraClock=w.clock;
 const ride=w.riding,air=w.airMix,spin=ease(.1,2.92,q);
 const seat=w.seat||0,drive=w.driving,blast=w.surge||0;
 const wide=mobile?77:69,v=lerp(w.viewMix,1,seat);
 const groundLens=wide+Math.min(1,(transition?w.liftSpeed:w.speed)/10)*3.5-v*4.5+blast*12+seat*3.7;
 const streetPitch=transition?w.liftPitch:w.pitch;
 const pitch=streetPitch-v*.19+.063*seat;
 const yaw=transition?w.liftYaw:w.yaw;
 const h=transition?w.takeHeight:w.h;
 const bank=reduced?0:-.012*Math.sin(w.foot*.5)*Math.min(1,(transition?w.liftSpeed:w.speed)/10);
 const dist=v*(mobile?4.34:3.7)+seat*(mobile?4.45:3.31)+blast*v*.73;
 const dx=Math.sin(yaw),dz=Math.cos(yaw),shoulder=(mobile?.22:.53)*v*(1-seat);
 start.set(w.x,h+eye+w.bob*(1-.78*v)+seat*.23,w.z);
 offset.set(dx*dist*Math.cos(pitch)+dz*shoulder,dist*-Math.sin(pitch)-v*(mobile?.36:.18),dz*dist*Math.cos(pitch)-dx*shoulder);
 const safe=room(w,start,offset,dt);
 cam.position.copy(start).addScaledVector(offset,safe);
 w.reveal=ease(.38,1.07,dist*safe);
 cam.fov=groundLens;cam.rotation.set(pitch,yaw,bank+(drive?drive.slip*.041:0),'YXZ');
 w.shipAlpha=0;w.cabin=0;w.beam=0;w.actorY=h;
 if(transition){
   // An arc past the boarding column opens into a chase shot. Keep the
   // interceptor in the same projection as the street on both sides of the deck.
   const deck=fp?ease(5.69,7.55,q):0;
   const orbit=Math.sin(Math.PI*spin),swoop=ease(2.94,4.63,q)*(1-ease(4.81,6.98,q));
   const turn=yaw-.49*orbit,angle=.923*swoop;
   const near=mobile?8.08:6.12;
   const followDistance=lerp(near,fp?Math.max(11.8,1.98+9.35/view.aspect):flight.z,ease(1.09,3.83,q));
   const followRise=lerp(.77,fp?3.34:flight.rise,ease(1.64,3.83,q));
   const distZ=lerp(followDistance*Math.cos(angle)-followRise*Math.sin(angle),-.8,deck);
   const distY=lerp(followDistance*Math.sin(angle)+followRise*Math.cos(angle),0,deck);
   const anchorY=lerp(h+1.32,w.shipY,ease(1.51,2.95,q));
   const lens=lerp(groundLens,mobile?76:65,spin)+4*swoop;
   const chasePitch=lerp(.034,-.044-flight.narrow*.035,ease(1.67,3.25,q))-angle;
   // Ease out of shoulder tracking without starting the movement inside the suit.
   const open=ease(.02,1.37,q);
   end.set(w.x+Math.sin(turn)*distZ,anchorY+distY,w.z+Math.cos(turn)*distZ);
   cam.position.lerp(end,open);
   if(q<3.62&&open>.001){
     start.set(w.x,Math.max(h+1.46,anchorY),w.z);
     offset.copy(cam.position).sub(start);
     const old=w.room;w.room=undefined;
     const extend=room(w,start,offset,dt);w.room=old;
     cam.position.lerp(start,(1-extend)*(1-ease(2.82,3.62,q)));
   }
   const orbitPitch=lerp(chasePitch,0,deck);
   cam.rotation.set(lerp(pitch,orbitPitch,open),lerp(yaw,turn,open),lerp(bank,.035*orbit,open),'YXZ');
   cam.fov=lerp(lens,flight.fov,ease(4.7,7.55,q));
   w.actorY=h+3.46*w.board;
   const clearance=Math.hypot(cam.position.x-w.x,cam.position.z-w.z);
   w.reveal=ease(.38,1.08,clearance)*(1-ease(.66,.94,w.board));
   w.shipAlpha=ease(.04,.91,q)*(1-ease(.32,.75,deck));
   w.cabin=deck;w.beam=ease(.71,1.28,q)*(1-ease(2.42,3.06,q));
   w.shipYaw=yaw;
   w.shipPitch=-.135*swoop;
   w.shipRoll=.074*orbit;
   w.shipBob=Math.sin(2.3*t)*.032*ease(1.6,3.8,q);
 }
 cam.aspect=view.aspect;cam.updateProjectionMatrix();cam.updateMatrixWorld();
 w.cameraY=cam.position.y;w.lens=cam.fov;
}
