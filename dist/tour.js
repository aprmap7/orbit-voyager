import {tower,garden,harbor,port,crane} from './layout.js';
import {tracks,loop,pointAt,roadsNear} from './skyway.js';

// Photo spots, the street guide and two ring courses. No DOM and no drawing:
// the renderer and the HUD only read this state.
export const spots=[
 {id:'whale',name:'해오름 광장 고래',x:0,z:6,r:27,high:34,look:[.5,13,-9.8]},
 {id:'tower',name:'미르 타워 전망대',x:tower.x,z:tower.z,r:tower.r+2.4,low:tower.deck-1.5,high:148,look:null,view:true,hint:'난간에서 도시를 내려다보세요',marker:[tower.x,tower.deck+3,tower.z]},
 {id:'port',name:'우주항 터미널',x:0,z:-251,r:78,high:70,look:[0,16,port.north+3],marker:[0,40,port.north-14]},
 {id:'tunnel',name:'네온 스카이터널',x:54,z:-112,r:32,low:20,high:34,look:null,tube:true,marker:[53,27,-112]},
 {id:'garden',name:'유리 정원 돔',x:garden.x,z:garden.z,r:44,high:46,look:[garden.x,8.5,garden.z]},
 {id:'harbor',name:'네온 항만 크레인',x:harbor.x,z:254,r:50,high:60,look:[crane.x,25,crane.z]}
];
const by=id=>tracks.find(t=>t.id===id);
function gate(t,s,lat,rise,r,back=false){
 const p=pointAt(t,s,lat),k=back?-1:1;
 return {x:p.x,y:p.y+rise,z:p.z,dx:p.tx*k,dy:0,dz:p.tz*k,r};
}
const drive=[
 ...[4,42,82].map(s=>gate(by('west'),s,0,1.7,3.5)),
 ...[132,166,196,236,272,301.7,336,372,410,446,474].map(s=>gate(loop,s,1.55,1.7,3.8)),
 ...[84,44,5].map(s=>gate(by('east'),s,0,1.7,3.5,true))
];
const flight=[[0,8.5,5],[0,17,-23],[0,29,-50],[0,37,-81],[0,40,-112],[2,46,-141],[15,54,-163],[43,63,-168],[56.5,73,-150],[56,85,-122],[56,98,-93],[52,110,-66],[33,122,-57],[10,132,-68],[1.5,137.4,-95.5]];
const heading=(list,i)=>{
 const a=list[Math.max(0,i-1)],b=list[Math.min(list.length-1,i+1)],d=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
 return {dx:(b[0]-a[0])/d,dy:(b[1]-a[1])/d,dz:(b[2]-a[2])/d};
};
export const courses=[
 {id:'drive',kind:'drive',name:'스카이루프 드라이브',gates:drive,par:[22,27,36]},
 {id:'flight',kind:'fly',name:'타워 클라임 비행',gates:flight.map((p,i)=>({x:p[0],y:p[1],z:p[2],...heading(flight,i),r:i?4.6:4.1})),par:[17,22,30]}
];
export const medal=(course,time)=>['골드','실버','브론즈'][course.par.findIndex(p=>time<=p)]||'완주';
// From afar the guide points at the place, on arrival at the subject to frame.
const target=(s,[x,y,z],subject=null)=>({id:s.id,name:s.name,kind:'spot',x,y,z,subject});
const guideList=[...spots.map(s=>target(s,s.marker||s.look,s.marker&&s.look?target(s,s.look):null)),
 ...courses.map(c=>({id:c.id,name:c.name,kind:c.kind,x:c.gates[0].x,y:c.gates[0].y,z:c.gates[0].z}))];
export const penalty=2;
const near=[];
export class Tour{
 constructor(records={}){
   this.records=records||{};this.spot=null;this.dwell=0;this.run=null;this.last=null;
   this.pick=null;this.aim=null;this.seen=new Set();this.list=guideList;
 }
 // Cycle: nearest unseen place, then every place by hand, then off.
 next(){
   const i=this.pick===null?-1:this.pick;
   this.pick=i+1>guideList.length?null:i+1;
   return this.pick===null?'가까운 명소':this.pick===guideList.length?null:guideList[this.pick].name;
 }
 leave(){this.run=null;this.spot=null;this.aim=null;}
 step(w,px,ph,pz,dt,report){
   const inside=spots.find(s=>Math.hypot(w.x-s.x,w.z-s.z)<s.r&&w.h>=(s.low||0)&&w.h<=s.high&&(!s.tube||roadsNear(w.x,w.z,near).some(o=>o.tube&&Math.abs(w.h-o.y)<5)))||null;
   if(inside!==this.spot){this.spot=inside;this.dwell=0;if(inside)report('spot',inside);}
   this.dwell+=dt;
   this.race(w,px,ph,pz,dt,report);
   const r=this.run;
   if(r){const g=r.course.gates[r.next];this.aim={id:'gate',name:r.course.name,kind:'gate',x:g.x,y:g.y,z:g.z};}
   else if(this.pick===guideList.length)this.aim=null;
   else if(this.pick!==null)this.aim=guideList[this.pick];
   else{
     let best=null,d=Infinity;
     for(const o of guideList){
       if(this.seen.has(o.id))continue;
       const k=Math.hypot(o.x-w.x,(o.y-w.h)*.6,o.z-w.z);if(k<d){d=k;best=o;}
     }
     this.aim=best;
   }
   if(this.aim?.subject&&this.spot?.id===this.aim.id)this.aim=this.aim.subject;
 }
 race(w,px,ph,pz,dt,report){
   const mode=w.driving&&!w.transfer?'drive':!w.driving&&!w.grounded&&!w.ride?'fly':null,lift=w.driving?.9:1.05;
   const through=g=>{
     const a=(px-g.x)*g.dx+(ph+lift-g.y)*g.dy+(pz-g.z)*g.dz,b=(w.x-g.x)*g.dx+(w.h+lift-g.y)*g.dy+(w.z-g.z)*g.dz;
     if(a>0||b<=0||b-a>9)return false;
     const k=a/(a-b),x=px+(w.x-px)*k-g.x,y=ph+(w.h-ph)*k+lift-g.y,z=pz+(w.z-pz)*k-g.z;
     return Math.hypot(x,y,z)<g.r+.55;
   };
   if(!this.run){
     if(!mode)return;
     const c=courses.find(c=>c.kind===mode&&through(c.gates[0]));
     if(!c)return;
     this.run={course:c,next:1,time:0,since:0,missed:0,flash:1};this.last=null;
     report('course',{state:'start',course:c});return;
   }
   const r=this.run,g=r.course.gates;
   r.time+=dt;r.since+=dt;r.flash=Math.max(0,r.flash-dt*2.4);
   if(mode!==r.course.kind)r.idle=(r.idle||0)+dt;else r.idle=0;
   let hit=-1;
   for(let i=r.next;i<Math.min(g.length,r.next+3);i++)if(through(g[i])){hit=i;break;}
   if(hit>=0){
     r.missed+=hit-r.next;r.next=hit+1;r.since=0;r.flash=1;
     if(r.next===g.length){
       const time=r.time+r.missed*penalty,best=this.records[r.course.id],record=!best||time<best;
       if(record)this.records[r.course.id]=time;
       this.last={course:r.course,time,missed:r.missed,record,best:record?time:best,medal:medal(r.course,time),at:w.clock};
       this.run=null;report('course',{state:'finish',...this.last});return;
     }
     report('course',{state:'gate',course:r.course,index:hit,total:g.length});return;
   }
   if(r.since>18||r.idle>(r.course.kind==='fly'?3.5:.05)){
     const c=r.course;this.run=null;report('course',{state:'fail',course:c});
   }
 }
 // The place to photograph, once its subject sits well inside the frame. The
 // observatory counts any view of the city from the rail, and places without a
 // subject only need a moment to arrive.
 framed(camera,vector){
   const s=this.spot;
   if(!s||this.dwell<.55)return null;
   if(s.view){
     camera.getWorldDirection(vector);const x=camera.position.x-s.x,z=camera.position.z-s.z,r=Math.hypot(x,z)||1;
     return r>8&&vector.y<-.09&&(vector.x*x+vector.z*z)/r>.42?s:null;
   }
   if(!s.look)return this.dwell>.9?s:null;
   vector.set(...s.look).project(camera);
   return vector.z<1&&Math.abs(vector.x)<.62&&Math.abs(vector.y)<.66?s:null;
 }
}
