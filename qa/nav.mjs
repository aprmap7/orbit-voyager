// Pure numerical navigation regression suite. Run with node qa/nav.mjs.
import { Vector3 } from '../dist/vendor/three.module.min.js';
import { createSystem, AU, C } from '../dist/ephemeris.js';
import { Navigator, station, stops, zoneOf } from '../dist/navigation.js';

const ready={x:0,y:0,boost:false,brake:false};
const boost={...ready,boost:true}, brake={...ready,brake:true};
const ids=createSystem().bodies.map(b=>b.id);
const rates=[60,30], failures=[], counts={};
const min={warp:Infinity,manual:Infinity,cross:Infinity};
const max={stationError:0,arrivalError:0,rangeError:0,stationRotation:0,lookError:0,drift:0};
let firstFailure;
function check(value, message, context) {
  if(value)return;
  counts[message]=(counts[message]||0)+1;
  if(failures.length<25)failures.push({message,...context});
  firstFailure??=message;
}
const pt=new Vector3(),prev=new Vector3(),unit=new Vector3(),gap=new Vector3();
function expected(b,aspect) {return station(b,new Vector3(),aspect).add(b.position);}
function validate(nav,kind,ctx) {
  const q=nav.orientation;
  check(Number.isFinite(nav.position.lengthSq()+nav.speed+nav.range+nav.solar+nav.travel) &&
    Math.abs(q.length()-1)<1e-8,'nonfinite state or unnormalized rotation',ctx);
  check(nav.speed>=0 && nav.progress>=0 && nav.progress<=1,'invalid speed or progress',ctx);
  check(nav.position.distanceTo(nav.target.position)===nav.range,'stale target distance',ctx);
  // Check the entire swept segment in each body's translating frame. With FTL
  // even a single frame can traverse many planetary diameters.
  let closest=Infinity,near;
  for(const b of nav.bodies){
    const d=nav.position.distanceTo(b.position)-b.radius;
    if(d<closest){closest=d;near=b;}
    if(!b.radius)continue;
    const start=ctx.previous[b.id];
    unit.subVectors(nav.position,b.position).sub(start);
    const t=Math.max(0,Math.min(1,-start.dot(unit)/(unit.lengthSq()||1)));
    const margin=gap.copy(start).addScaledVector(unit,t).length()-b.radius;
    min[kind]=Math.min(min[kind],margin);
    if(margin<-.001 || d<-.001)check(false,'solid body intersection',
      {...ctx.details,kind,body:b.id,phase:nav.phase,t:nav.time,margin,clearance:d});
    start.subVectors(nav.position,b.position);
  }
  check(nav.near===near && Math.abs(nav.clearance-closest)<1e-5,'wrong nearest body',ctx.details);
  check(nav.sector===zoneOf(nav.local?near:nav.target),'wrong zone',ctx.details);
}
function track(nav,details) {
  return {details,previous:Object.fromEntries(nav.solid.map(b=>[b.id,nav.position.clone().sub(b.position)]))};
}
function stationCheck(nav,id,start,details,plannedOffset) {
  const b=nav.byId[id],current=expected(b,nav.aspect);
  // The route locks the viewing direction at departure. During transit
  // the body orbits the Sun, so a newly requested bearing is slightly rotated.
  const endpoint=plannedOffset ? plannedOffset.clone().add(b.position) : current;
  const e=nav.position.distanceTo(endpoint);
  const radial=Math.abs(nav.range-current.distanceTo(b.position));
  max.stationRotation=Math.max(max.stationRotation,current.distanceTo(endpoint));
  max.rangeError=Math.max(max.rangeError,radial);
  check(radial<.002,'station range error',{...details,radial});
  const k=start?'stationError':'arrivalError';
  max[k]=Math.max(max[k],e);
  check(e<.002,k,{...details,km:e});
  const look=pt.subVectors(b.position,nav.position).normalize();
  const error=1-look.dot(nav.forward);max.lookError=Math.max(max.lookError,error);
  check(error<1e-8,'incorrect final bearing',{...details,error});
  check(nav.target===b && nav.near===b && nav.local && nav.anchor===b && nav.phase==='hold' &&
    nav.speed===0 && !nav.plan, 'invalid station state',{...details,near:nav.near?.id,phase:nav.phase});
}
function route(nav,from,to,hz,cross=false) {
  const details={from,to,hz,aspect:nav.aspect,cross},dt=1/hz;
  const ctx=track(nav,details),events=[];
  nav.report=(kind,b)=>events.push([kind,b?.id]);
  const start=nav.position.clone(),t=nav.time;
  const plannedOffset=station(nav.byId[to],new Vector3(),nav.aspect);
  nav.warp(to,cross);
  check(!!nav.plan && start.equals(nav.position),'warp skipped or teleported',details);
  let progress=0,crossedPlane=false,rangeInPlane=Infinity;
  const normal=nav.plan?.normal?.clone(),ring=nav.plan?.ring;
  let elevation=normal && gap.subVectors(nav.position,nav.target.position).dot(normal);
  for(let j=0;j<14*hz && nav.plan;j++) {
    nav.update(dt,ready);
    validate(nav,cross?'cross':'warp',ctx);
    check(nav.progress>=progress,'warp progress moved backwards',details);progress=nav.progress;
    if(normal) {
      const next=gap.subVectors(nav.position,nav.target.position).dot(normal);
      if(next<=0 && elevation>0) {crossedPlane=true;rangeInPlane=gap.length();}
      elevation=next;
    }
  }
  check(!nav.plan && nav.progress===1 && nav.time>t,'warp timeout',details);
  check(events.length===2 && events[0][0]==='warp' && events[1][0]===(cross?'crossed':'arrive') &&
    events[1][1]===to,'wrong warp events',{...details,events});
  if(cross) {
    check(crossedPlane && Math.abs(rangeInPlane-ring)<nav.target.radius*.035,
      'ring crossing missed material',{...details,rangeInPlane,ring});
    check(nav.anchor===nav.target && nav.speed===0 && nav.phase==='hold','ring crossing did not stop',details);
  } else stationCheck(nav,to,false,details,plannedOffset);
  prev.copy(nav.position).sub(nav.target.position);
  for(let j=0;j<5;j++)nav.update(dt,ready);
  const drift=prev.distanceTo(gap.copy(nav.position).sub(nav.target.position));
  max.drift=Math.max(max.drift,drift);
  check(drift<.001,'co-moving station drift',{...details,drift});
}

function orbitalChecks() {
  const system=createSystem(), {bodies,byId,orbitPoint,update}=system;
  check(bodies.length===24 && Math.abs(AU/C-499.004783836)<1e-8,'catalog or constants');
  const first=bodies.map(b=>b.position.clone());
  for(const time of [0,1,3600,-86400,86400*365.25*26,0]) {
    update(time);
    for(const b of bodies) {
      const details={body:b.id,time};
      const out=new Vector3();
      check(orbitPoint(b,b.angle,out)===out && out.distanceTo(b.position)<.0001,'orbit and current position differ',details);
      check(orbitPoint(b,0,out).distanceTo(orbitPoint(b,2*Math.PI,pt))<.0001,'open orbit',details);
      if(!b.parent)continue;
      for(let k=0;k<64;k++) {
        const v=orbitPoint(b,k*Math.PI/32,out).sub(byId[b.parent].position);
        const tolerance=b.id==='earth'?5100:.0001;
        check(v.length()>=b.a*(1-b.e)-tolerance && v.length()<=b.a*(1+b.e)+tolerance,
          'orbit outside apsides',details);
        check(Math.abs(v.dot(b.orbitNormal))<tolerance,'point outside orbital plane',details);
      }
    }
  }
  check(bodies.every((b,i)=>b.position.equals(first[i])),'non-reproducible epoch seek');
  update(1);
  const speed=byId.earth.position.distanceTo(first[ids.indexOf('earth')]);
  check(speed>29 && speed<31,'unexpected Earth velocity',{speed});
}

function manualChecks(hz) {
  const nav=new Navigator(),dt=1/hz;
  for(const id of ids) {
    if(!nav.byId[id].radius)continue;
    nav.reset(id);
    const ctx=track(nav,{id,hz});
    const start=nav.range;
    for(let i=0;i<hz*17;i++) {nav.update(dt,boost);validate(nav,'manual',ctx);}
    check(nav.range<start && nav.near.id===id,'manual approach missed target',{id,hz,start,range:nav.range});
    check(nav.clearance>=0,'manual ship inside planet',{id,hz,clearance:nav.clearance});
    check(nav.phase==='safe' && nav.speed<.002 && nav.local,'surface approach failed to stop',
      {id,hz,phase:nav.phase,speed:nav.speed,clearance:nav.clearance});
  }
  nav.reset('earth');
  const start=nav.orientation.clone();
  for(const [x,y] of [[1,0],[0,1],[-1,0],[0,-1]]) {
    const before=nav.orientation.clone();
    for(let i=0;i<hz*.35;i++) {
      const old=nav.orientation.clone();
      nav.update(dt,{...ready,x,y});
      check(old.angleTo(nav.orientation)<.12,'steering discontinuity',{hz,x,y});
    }
    check(before.angleTo(nav.orientation)>.07 && (x ? nav.yaw*x>.6 && nav.roll*x<-.3 : nav.pitch*y>.6),
      'steering axis or bank mismatch',{hz,x,y});
  }
  check(start.angleTo(nav.orientation)>.01,'no steering response',{hz});
  for(let j=0;j<hz;j++)nav.update(dt,ready);
  check(Math.abs(nav.roll)+Math.abs(nav.pitch)+Math.abs(nav.yaw)<.005,'stick not released',{hz});
  nav.reset('kuiper');
  for(let j=0;j<2*hz;j++)nav.update(dt,boost);
  check(nav.speed>10000,'boost did not accelerate',{hz,speed:nav.speed});
  for(let j=0;j<2*hz;j++) {
    const speed=nav.speed;nav.update(dt,brake);
    check(nav.speed<=speed,'brake increased speed',{hz,speed,after:nav.speed});
  }
  check(nav.speed<.001 && nav.brake>.99,'brakes failed to halt',{hz,speed:nav.speed});
  for(const action of ['stop','steer','brake','boost']) {
    nav.reset('earth');
    const events=[];
    nav.report=e=>events.push(e);
    nav.warp('neptune');
    for(let j=0;j<2*hz;j++)nav.update(dt,ready);
    const before=nav.position.clone();
    if(action==='stop') nav.stop();
    else nav.update(dt,action==='steer'?{...ready,x:.85}:action==='brake'?brake:boost);
    check(!nav.plan && !nav.anchor && events.join(',')==='warp,cancel' &&
      nav.position.distanceTo(before)<1500*dt && nav.speed<=1500,
      'warp cancellation failed',{hz,action,events,speed:nav.speed});
    for(let j=0;j<2*hz;j++)nav.update(dt,brake);
    check(nav.speed===0 && !nav.plan,'cancelled warp resumed',{hz,action});
  }
}

orbitalChecks();
let pairs=0,rings=0,sequential=0;
for(const hz of rates) {
  const nav=new Navigator();
  nav.reset(stops[0]);
  for(let i=1;i<stops.length;i++){route(nav,stops[i-1],stops[i],hz);sequential++;}
  for(const from of ids) for(const to of ids) {
    const aspect=hz===60 ? 16/9 : 390/844;
    nav.reset(from,aspect);
    stationCheck(nav,from,true,{from,to,hz});
    route(nav,from,to,hz);pairs++;
    if(to==='saturn'||to==='uranus') {
      nav.reset(from,aspect);route(nav,from,to,hz,true);rings++;
    }
  }
  manualChecks(hz);
}
console.log(JSON.stringify({passed:!firstFailure,rates,pairs,sequential,rings,minClearanceKm:min,max,counts,failures},null,2));
if(firstFailure)process.exitCode=1;
