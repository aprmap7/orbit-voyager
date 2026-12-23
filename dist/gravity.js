import {Vector3} from './vendor/three.module.min.js';
import {C} from './ephemeris.js';
const v=new Vector3(),dv=new Vector3(),delta=new Vector3(),start=new Vector3();
const maxSpeed=7500*C;
export const safety=b=>Math.max(b.radius*1.018+1,b.id==='phobos'?14:b.id==='deimos'?8.5:0);
// Local translating frame, with no rotation of the axes. Subtract the
// external acceleration of the reference body to obtain the tidal field.
export function gravity(out,r,ref,bodies){
  out.set(0,0,0);
  for(const b of bodies){
    if(b===ref){
      const d=Math.max(r.length(),b.radius);
      out.addScaledVector(r,-b.gm/(d*d*d));continue;
    }
    const dx=b.position.x-ref.position.x,dy=b.position.y-ref.position.y,dz=b.position.z-ref.position.z;
    const x=dx-r.x,y=dy-r.y,z=dz-r.z;
    const d2=Math.max(b.radius**2,x*x+y*y+z*z),p2=dx*dx+dy*dy+dz*dz;
    const g=b.gm/(d2*Math.sqrt(d2)),t=ref.gm?b.gm/(p2*Math.sqrt(p2)):0;
    out.x+=g*x-t*dx;out.y+=g*y-t*dy;out.z+=g*z-t*dz;
  }
  return out;
}
export class InertialFlight{
  constructor(nav){
    this.nav=nav;this.velocity=new Vector3();this.relative=new Vector3();this.ref=null;
    this.tracking=false;this.orbit=false;this.rate=1;
  }
  clear(){
    this.velocity.set(0,0,0);this.ref=null;this.orbit=this.tracking=false;this.rate=1;
  }
  setFrame(body,preserve=true){
    if(preserve&&this.ref)this.velocity.add(this.ref.velocity).sub(body.velocity);
    this.ref=body;
    this.relative.subVectors(this.nav.position,body.position);
  }
  canOrbit(){
    const n=this.nav,b=n.near;
    if(!n.local||n.plan||!b.gm||n.clearance<.001)return false;
    const r=n.clearance+b.radius;
    if(!b.parent)return true;
    const parent=n.byId[b.parent];
    const hill=b.position.distanceTo(parent.position)*Math.cbrt(b.gm/(3*parent.gm));
    return r<.65*hill;
  }
  insert(){
    if(!this.canOrbit())return false;
    const n=this.nav;this.setFrame(n.near,false);const r=this.relative.length();
    this.velocity.crossVectors(this.ref.pole,this.relative);
    if(this.velocity.length()<.001)this.velocity.crossVectors(this.ref.orbitNormal,this.relative);
    if(this.velocity.length()<.001)this.velocity.set(1,0,0).cross(this.relative);
    n.speed=Math.sqrt(this.ref.gm/r);
    this.velocity.setLength(n.speed);n.anchor=null;n.phase='orbit';n.target=this.ref;
    this.tracking=this.orbit=true;this.rate=1;return true;
  }
  // The pilot turns the ship, not the velocity vector. Without thrust or
  // braking only gravity acts. Integrate with kick–drift–kick (Verlet).
  fly(dt,input,forward){
    const n=this.nav,b=this.ref;
    const rel=this.relative,vel=this.velocity;
    start.copy(rel);
    if(input.brake||input.boost){this.rate=1;this.tracking=this.orbit=false;}
    if(input.brake){
      vel.setLength(Math.max(0,vel.length()*Math.exp(-10*dt)-95*dt));
      n.phase='brake';
    }else if(input.boost){
      const u=Math.max(0,vel.dot(forward));
      const deltaV=(u+12.3)*Math.expm1(3.94*dt);
      vel.addScaledVector(forward,deltaV).clampLength(0,maxSpeed);n.phase='manual';
    }else n.phase=this.orbit?'orbit':'coast';
    gravity(dv,rel,b,n.solid);
    vel.addScaledVector(dv,.5*dt);
    const speed=vel.length(),unit=v.copy(vel).normalize();
    // A flyby whose predicted path misses the terrain never loses speed.
    let cap=speed,obstacle=null;
    for(const body of n.solid){
      const gap=delta.subVectors(body.position,b.position).sub(rel);
      const s=gap.dot(unit),safe=safety(body);
      if(s<=0)continue;
      const perp=Math.max(0,gap.lengthSq()-s*s);
      if(perp>=safe*safe)continue;
      const left=s-Math.sqrt(safe*safe-perp);
      const safeSpeed=left<.012?0:Math.min(1.46,.85/dt)*left;
      if(safeSpeed<cap){cap=safeSpeed;obstacle=body;}
    }
    if(obstacle){
      n.phase='safe';this.orbit=this.tracking=false;this.rate=1;
      vel.setLength(cap<.002?0:cap);
    }
    rel.addScaledVector(vel,dt);
    gravity(dv,rel,b,n.solid);vel.addScaledVector(dv,.5*dt);
    if((obstacle&&cap<.002)||(input.brake&&vel.length()<.01))vel.set(0,0,0);
    n.position.copy(b.position).add(rel);
    // Catch a crossing due to a moving moon or a last-step turn.
    start.add(b.position);
    const before=n.position.clone();
    n.avoid(start,true);
    if(!n.position.equals(before)){
      rel.subVectors(n.position,b.position);vel.set(0,0,0);
      this.orbit=this.tracking=false;this.rate=1;
    }
    n.speed=vel.length();
    if(n.speed===0&&(obstacle||input.brake)){
      n.anchor=obstacle||b;n.anchorPos.copy(n.anchor.position);
      if(!obstacle)n.phase='hold';
    }
    if(!this.orbit&&!n.anchor){
      const next=n.local&&n.near.gm?n.near:n.byId.sun;
      if(next!==b&&(!n.local||n.clearance<b.position.distanceTo(n.position)*.8))this.setFrame(next);
    }
  }
}

