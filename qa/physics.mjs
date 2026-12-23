import fs from 'node:fs';
import {Navigator} from '../dist/navigation.js';
import {gravity} from '../dist/gravity.js';
import {createSystem,AU} from '../dist/ephemeris.js';
import {Vector3 as V} from '../dist/vendor/three.module.min.js';
import assert from 'node:assert/strict';
const system=createSystem(),report={reference:{},passed:false};
assert.equal(system.bodies.length,24);
for(const [id,name] of Object.entries({399:'earth',301:'moon',401:'phobos',699:'saturn',606:'titan',801:'triton'})){
 const r=JSON.parse(fs.readFileSync(new URL('../backups/realism-reference/check-'+id+'.json',import.meta.url),'utf8'));
 const a=r.result.split('$$SOE')[1].trim().split('\n')[0].split(',').map(Number);
 const b=system.byId[name],p=system.byId[b.parent];
 const distance=b.position.clone().sub(p.position).distanceTo(new V(a[2],a[4],-a[3]));
 const speed=b.velocity.clone().sub(p.velocity).distanceTo(new V(a[5],a[7],-a[6]));
 report.reference[name]={positionErrorKm:distance,velocityErrorKmS:speed};
 assert(distance<.001&&speed<1e-7,'Horizons reference '+name);
}
for(const b of system.bodies.filter(b=>b.gm&&b.parent==='sun')){
 assert(Math.abs(b.pole.angleTo(b.orbitNormal)*180/Math.PI-b.tilt)<1e-6);
 assert(b.e>0&&b.inc>0);
}
assert(system.byId.triton.orbitNormal.dot(system.byId.neptune.pole)<0);
const still={x:0,y:0,boost:false,brake:false};
// Identical stick strokes must turn the view identically at 1x and 600x.
const turnAt=rate=>{
 const pilot=new Navigator();assert(pilot.orbit());pilot.dynamics.rate=rate;
 const initial=pilot.forward.clone();
 for(let i=0;i<48;i++)pilot.update(1/120,{...still,x:.76,y:.32});
 return pilot.forward.angleTo(initial);
};
report.steering=[turnAt(1),turnAt(600)];
assert(report.steering[0]>.15&&Math.abs(report.steering[0]-report.steering[1])<1e-6);
const nav=new Navigator(),earth=nav.byId.earth;
const a0=gravity(new V(),new V(earth.radius,0,0),earth,[earth]).length()*1000;
report.surfaceG=a0;assert(Math.abs(a0-9.82)<.01);
// Spin the nose of an unpowered craft. The velocity must keep its original direction.
nav.reset('kuiper');
for(let i=0;i<180;i++)nav.update(1/120,{...still,boost:true});
const a=nav.dynamics.velocity.clone(),nose=nav.forward.clone();
for(let i=0;i<130;i++)nav.update(1/120,{...still,x:1});
report.inertia={before:a.length(),after:nav.speed,courseAngle:a.angleTo(nav.dynamics.velocity),noseAngle:nose.angleTo(nav.forward)};
assert(Math.abs(a.length()-nav.speed)<.0001&&report.inertia.courseAngle<1e-5&&report.inertia.noseAngle>1);
nav.reset('earth');const start=nav.range;assert(nav.orbit());
const period=2*Math.PI*Math.sqrt(start**3/earth.gm);
const n=Math.ceil(period/4);nav.timeRate();nav.timeRate();
const point=nav.dynamics.relative.clone();
let min=Infinity,max=0;
for(let i=0;i<n;i++){nav.update(period/n/600,still);min=Math.min(min,nav.range);max=Math.max(max,nav.range);}
report.orbit={start,period,min,max,closureAngle:point.angleTo(nav.dynamics.relative)};
assert((max-min)/start<.002&&report.orbit.closureAngle<.01);
// A hyperbolic Earth flyby with no thrust or tracking. The ship's outbound
// direction changes, and symmetric, far-field speeds nearly match.
nav.reset('earth');const d=nav.dynamics;
nav.anchor=null;nav.position.copy(earth.position).add(new V(-97000,16500,0));d.setFrame(earth,false);
d.velocity.set(12,0,0);nav.speed=12;nav.measure();
let closest=1e9,peak=0;
const initial=d.velocity.clone(),s0=d.relative.length();
for(let i=0;i<42000;i++){
 nav.update(.5,still);closest=Math.min(closest,nav.clearance);peak=Math.max(peak,nav.speed);
 if(d.relative.length()>=s0)break;
}
report.flyby={minAltitudeKm:closest,peakSpeed:peak,outboundSpeed:nav.speed,turnDegrees:d.velocity.angleTo(initial)*180/Math.PI};
assert(closest>0&&closest<12000&&peak>13&&Math.abs(nav.speed-12)<.01&&report.flyby.turnDegrees>10);
assert.equal(nav.phase,'coast');
report.passed=true;console.log(JSON.stringify(report,null,2));
fs.writeFileSync(new URL('./sim/physics.json',import.meta.url),JSON.stringify(report,null,2));
