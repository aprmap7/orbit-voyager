import * as T from './vendor/three.module.min.js';
import {InertialFlight,safety} from './gravity.js';
import {AirFlight,canEnter,boundary} from './atmosphere.js';
import {Walk,canLand} from './surface.js';
import {createSystem,AU,C} from './ephemeris.js';

export const stops=['sun','mercury','venus','earth','mars','belt','jupiter','saturn','uranus','neptune','kuiper'];
const V=T.Vector3, D=T.MathUtils, Y=new V(0,1,0), F=new V(0,0,-1);
const v=new V(),dir=new V(),temp=new V(),axis=new V(),desired=new T.Quaternion(),matrix=new T.Matrix4();
const approach=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-dt*k));
const angle=(q,d)=>q.setFromRotationMatrix(matrix.lookAt(new V(),d,Y));
const easing=u=>u*u*(3-2*u);
const isRing=b=>b.id==='saturn'||b.id==='uranus';
export function zoneOf(b){return Math.max(0,stops.indexOf(b.parent&&b.parent!=='sun'?b.parent:b.id));}
// A sunward viewing station. The stand-off changes with the viewport, never
// the planet's size. Arriving at a belt brings the craft to a sample cluster.
export function station(b,out,aspect=1.6,menu=false){
  if(!b.radius)return out.set(0,0,menu?355:290);
  out.copy(b.position).negate().normalize();
  if(b.id==='sun')out.set(.36,.09,.92).normalize();
  const tangent=new V().crossVectors(Y,out).normalize();
  const phase=b.id==='earth'?1.25:isRing(b)?.63:b.id==='sun'?.55:.97;
  out.addScaledVector(tangent,phase).addScaledVector(Y,.18).normalize();
  if(isRing(b)){
    const n=b.pole;
    const side=Math.sign(out.dot(n))||1;
    out.addScaledVector(n,-out.dot(n)).normalize().addScaledVector(n,side*(b.id==='saturn'?.46:.77)).normalize();
  }
  let d=menu?(b.id==='saturn'?8.4:b.id==='uranus'?8.5:4.12):(b.id==='saturn'?5.35:b.id==='uranus'?6.55:3.61);
  d*=Math.max(1,(menu?.87:b.id==='saturn'?.98:b.id==='uranus'?.82:.74)/Math.max(aspect,.24));
  if(!menu&&aspect>1.88)d*=1.105;
  return out.multiplyScalar(b.radius*d);
}
export class Navigator {
  constructor(report=()=>{}){
    this.report=report;this.system=createSystem();this.bodies=this.system.bodies;
    this.byId=this.system.byId;this.solid=this.bodies.filter(b=>b.radius>0);
    this.position=new V();this.orientation=new T.Quaternion();this.anchorPos=new V();
    this.dynamics=new InertialFlight(this);this.forward=new V();this.time=0;this.system.update(0);this.aspect=1.6;this.orbits=false;
    this.reset('earth');
  }
  reset(id,aspect=this.aspect){
    this.air=null;this.city=null;this.contactHeat=0;this.contactSound=false;
    const b=this.byId[id];
    this.dynamics.clear();this.aspect=aspect;this.target=this.near=b;
    this.position.copy(b.position).add(station(b,v,aspect));
    angle(this.orientation,dir.subVectors(b.position,this.position).normalize());
    this.roll=this.yaw=this.pitch=this.speed=this.boost=this.brake=this.travel=this.thrust=0;
    this.plan=null;this.progress=1;this.phase='hold';this.anchor=b;this.frameBody=null;
    this.anchorPos.copy(b.position);this.measure();
  }
  measure(){
    this.forward.copy(F).applyQuaternion(this.orientation);
    this.solar=this.position.length();this.range=this.position.distanceTo(this.target.position);
    let closest=null,dist=Infinity;
    for(const b of this.bodies){
      const d=this.position.distanceTo(b.position)-b.radius;
      if(d<dist){dist=d;closest=b;}
    }
    // A passing moon can be closer to the ship than its host's surface.
    // Keep the selected host and the correct photo stamp while stationed.
    const locked=this.air?.body||this.anchor||(this.dynamics.orbit&&this.dynamics.ref);
    if(locked&&locked!==closest){
      closest=locked;dist=this.position.distanceTo(locked.position)-locked.radius;
    }
    this.near=closest;this.clearance=dist;
    this.local=dist<Math.max(closest.radius*120,closest.radius?200000:3000);
    this.sector=zoneOf(this.local?closest:this.target);
  }
  stop(){
    if(this.plan){this.plan=null;this.report('cancel',this.target);}
    this.phase='manual';this.thrust=0;
    this.speed=Math.min(this.speed,Math.max(1,this.clearance*.12),.003*C);
    this.progress=0;this.anchor=null;this.dynamics.clear();
    this.dynamics.setFrame(this.local?this.near:this.byId.sun,false);
    this.dynamics.velocity.copy(this.forward).multiplyScalar(this.speed);
  }
  warp(id,cross=false){
    const b=this.byId[id]; if(!b||cross&&!isRing(b))return;
    if(this.city){this.city.goal=id;this.city.depart();return;}
    if(this.air){this.air.exit(this,{id,cross});return;}
    const from=this.position.clone().sub(b.position);
    const start=this.position.clone();
    const end=station(b,new V(),this.aspect);
    const s=from.length(),r=end.length();
    const p={body:b,from,start,s,r,end,elapsed:0,q0:this.orientation.clone(),cross,
      duration:D.clamp(4.9+Math.log2(1+s/AU)*.47+Math.log10(Math.max(1,s/r))*.33,4.9,10.5)};
    if(cross){
      const normal=b.pole.clone();
      if(normal.dot(from)<0)normal.negate();
      const radial=from.clone().addScaledVector(normal,-from.dot(normal)).normalize();
      if(radial.lengthSq()<.1)radial.set(0,0,-1);
      p.normal=normal;p.radial=radial;p.ring=b.id==='saturn'?104500:51140;
      p.height=b.radius*.74;p.duration=7.8;
    }else{
      // Enter at the incoming longitude, then sweep around to the lit side.
      p.unit=from.clone().normalize();if(!s)p.unit.set(0,0,1);
      p.rot=new T.Quaternion().setFromUnitVectors(p.unit,end.clone().normalize());
      p.rangeFactor=Math.log(Math.max(1,s/r));
      if(s<r*3)p.duration=3.6;
    }
    this.dynamics.clear();this.plan=p;this.target=b;this.anchor=null;this.phase='align';this.frameBody=null;
    this.speed=this.thrust=this.progress=0;this.report('warp',b);
  }
  autoStep(dt){
    const p=this.plan,b=p.body;
    const u=Math.min(1,(p.elapsed+=dt)/p.duration), k=easing(D.clamp((u-.07)/.93,0,1));
    this.progress=u;
    const previous=this.position.clone();
    if(p.cross){
      // Two approach legs meet on the ring midplane inside its dense band.
      const first=p.radial.clone().multiplyScalar(p.ring+b.radius*.46).addScaledVector(p.normal,p.height);
      if(u<.42) v.lerpVectors(p.from,first,easing(D.clamp((u-.05)/.37,0,1)));
      else {
        // Linger at the actual plane for a moment, where the ice becomes
        // individually visible. This is a speed change, not a scale change.
        const z=easing((u-.42)/.58)*2-1;
        const j=.5+.5*(.001*z+.999*z*z*z);
        v.copy(p.radial).multiplyScalar(p.ring+b.radius*.46*(1-j*2)).addScaledVector(p.normal,p.height*(1-j*2));
      }
      this.position.copy(b.position).add(v);
      this.phase=u<.42?'approach':'cross';
    }else{
      // Smooth, finite speed at either endpoint. Logarithmic distance
      // interpolation reserves time for the final few planetary radii.
      const ratio=p.s/p.r;
      const rad=ratio>1?p.r*Math.exp((1-k)*p.rangeFactor):p.s+(p.r-p.s)*k;
      const turn=easing(D.clamp((k-.61)/.39,0,1));
      v.copy(p.unit).applyQuaternion(desired.identity().slerp(p.rot,turn)).multiplyScalar(rad);
      this.position.copy(b.position).add(v);
      this.phase=u<.08?'align':u<.37?'warp':'approach';
    }
    this.avoid(previous,false);
    this.speed=previous.distanceTo(this.position)/dt;
    dir.subVectors(b.position,this.position).normalize();
    if(p.cross){
      const toward=temp.copy(p.radial).multiplyScalar(-.75).addScaledVector(p.normal,-.65).normalize();
      dir.lerp(toward,Math.sin(Math.PI*D.clamp((u-.17)/.83,0,1))*.94).normalize();
    }
    angle(desired,dir);
    this.orientation.copy(p.q0).slerp(desired,easing(D.clamp(u/.165,0,1)));
    this.thrust=0;
    if(u>=1){
      this.anchor=b;this.anchorPos.copy(b.position);this.speed=0;this.phase='hold';
      this.plan=null;this.report(p.cross?'crossed':'arrive',b);
    }
  }
  avoid(start,manual){
    // Segment tests, including the interior of a long FTL step. A manual
    // approach stops short of the terrain even at the lowest refresh rate.
    const delta=temp.subVectors(this.position,start);
    const length=delta.length();if(length<1e-9)return;
    delta.divideScalar(length);
    for(const b of this.solid){
      const safe=safety(b);
      const d=axis.subVectors(b.position,start),along=d.dot(delta);
      if(along<0||along>length+safe)continue;
      const closest2=d.lengthSq()-along*along;
      if(closest2>safe*safe)continue;
      const entry=along-Math.sqrt(Math.max(0,safe*safe-closest2));
      if(entry>length)continue;
      if(manual){
        this.position.copy(start).addScaledVector(delta,Math.max(0,entry-.001));
        this.speed=this.thrust=0;this.phase='safe';return;
      }
      const normal=dir.copy(start).sub(b.position).normalize();
      const tangent=axis.crossVectors(normal,Y).normalize();
      if(!tangent.lengthSq())tangent.set(0,0,1);
      this.position.copy(b.position).addScaledVector(normal,safe+.001).addScaledVector(tangent,Math.min(safe*.07,length));
      return;
    }
  }
  manualStep(dt,i,simDt=dt){
    const steering=Math.hypot(i.x,i.y)>.008;
    const dynamics=this.dynamics;
    if(this.anchor){
      this.position.add(temp.subVectors(this.anchor.position,this.anchorPos));
      this.anchorPos.copy(this.anchor.position);
      if(i.boost){
        dynamics.clear();dynamics.setFrame(this.anchor,false);
        this.anchor=null;this.phase='manual';
      }
    }
    if(steering)dynamics.tracking=false;
    if(steering||Math.abs(this.yaw)+Math.abs(this.pitch)>.00001){
      this.orientation.multiply(desired.setFromEuler(new T.Euler(this.pitch*dt*1.32,-this.yaw*dt*1.48,0,'YXZ'))).normalize();
    }
    // Remove accumulated roll without snapping pitch or constraining heading.
    dir.copy(F).applyQuaternion(this.orientation);
    if(Math.abs(dir.y)<.998)this.orientation.slerp(angle(desired,dir),1-Math.exp(-dt*1.9));
    if(this.anchor)return;
    // Orbital time acceleration must not multiply stick or camera sensitivity.
    dynamics.fly(simDt,i,dir);
    if(dynamics.tracking){
      const inward=v.copy(dynamics.relative).negate().normalize();
      this.orientation.slerp(angle(desired,inward),1-Math.exp(-dt*4));
    }
  }
  orbit(){
    if(this.air||!this.dynamics.insert())return false;
    this.measure();return true;
  }
  timeRate(){
    const d=this.dynamics;if(!d.orbit)return;
    d.rate=d.rate===1?60:d.rate===60?600:1;
  }
  toggleAir(){
    if(this.city)return false;
    if(this.air){if(!this.air.exiting)this.air.exit(this);return true;}
    if(!canEnter(this))return false;
    this.air=new AirFlight(this);this.contactHeat=0;
    return true;
  }
  land(){
    if(this.city){
      if(this.city.stage!=='street'||this.city.driving)return false;
      if(!this.city.depart()){this.report('blocked',this.near);return false;}
      this.report('depart',this.near);return true;
    }
    if(!canLand(this))return false;
    this.city=new Walk(this);this.report('land',this.near);return true;
  }
  update(dt,input){
    if(dt<=0)return;
    const step=dt*(input.brake||input.boost?1:this.dynamics.rate);
    this.time+=step;this.system.update(this.time);
    if(this.city){this.city.update(this,dt,input);return;}
    if(this.air){this.air.step(this,dt,input);return;}
    if(this.plan&&(input.brake||input.boost||Math.hypot(input.x,input.y)>.12))this.stop();
    this.yaw=approach(this.yaw,input.x,8.4,dt);this.pitch=approach(this.pitch,input.y,8.4,dt);
    this.roll=approach(this.roll,-input.x*.54,7.2,dt);
    if(this.plan)this.autoStep(dt);else this.manualStep(dt,input,step);
    this.measure();
    const heat=boundary(this);
    this.contactHeat=approach(this.contactHeat,heat,heat>this.contactHeat?6:2.2,dt);
    if(!this.contactSound&&heat>.42){this.report('skim',this.near);this.contactSound=true;}
    if(heat<.02)this.contactSound=false;
    this.brake=approach(this.brake,+!!input.brake,9,dt);
    const power=Math.min(1,Math.log10(1+this.speed/1200)/3.4);
    this.boost=approach(this.boost,power,5.6,dt);this.travel+=dt*(1+this.boost*116);
  }
}

